import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  backendRequest,
  getBackendUrl,
  logBackendFailure,
  logBackendResponseFailure,
} from "@/lib/api/backend-http";
import { bindingDisabledPayload, isApiBindingEnabled } from "@/lib/api/binding";
import { ACCESS_COOKIE } from "@/lib/auth/cookies";
import {
  clearAuthCookies,
  mayClearSessionAfter,
  refreshSession,
  type SessionRefreshResult,
  validateMutationCsrf,
} from "@/lib/auth/server";

const allowedMethods = new Set(["GET", "POST", "PATCH", "PUT", "DELETE"]);
// 55 MB: room for the backend's 50 MB file ceiling plus multipart framing
// (class library uploads). Production also sets BFF_MAX_BODY_BYTES.
const configuredMaxBodyBytes = Number(
  process.env.BFF_MAX_BODY_BYTES ?? 55 * 1024 * 1024,
);
const maxBodyBytes =
  Number.isFinite(configuredMaxBodyBytes) && configuredMaxBodyBytes > 0
    ? configuredMaxBodyBytes
    : 55 * 1024 * 1024;

/**
 * The response for a refresh that produced no access token. Cookies are
 * destroyed only when Django refused the token this request carried; a stale
 * loser of a rotation race or an outage (429/5xx/transport) keeps them, so a
 * burst of parallel requests can never sign the admin out.
 */
async function refreshFailureResponse(
  result: Extract<SessionRefreshResult, { ok: false }>,
  operation: string,
  startedAt: number,
  requestId: string | null,
): Promise<NextResponse> {
  if (mayClearSessionAfter(result)) {
    await clearAuthCookies();
    return NextResponse.json(
      {
        success: false,
        message: "Authentication required",
        code: "UNAUTHENTICATED",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (result.reason === "superseded") {
    return NextResponse.json(
      {
        success: false,
        message: "Session was renewed by another request",
        code: "SESSION_ROTATED",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  let status = 503;
  let code = "refresh_unavailable";
  if (result.error !== undefined) {
    ({ status, code } = logBackendFailure(
      operation,
      result.error,
      startedAt,
      requestId,
    ));
  } else {
    logBackendResponseFailure(
      operation,
      result.status ?? 503,
      startedAt,
      requestId,
    );
    if (result.status === 429) code = "refresh_throttled";
  }
  return NextResponse.json(
    {
      success: false,
      message: "Upstream service is temporarily unavailable",
      code,
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  if (!allowedMethods.has(request.method))
    return NextResponse.json(
      { success: false, message: "Method not allowed" },
      { status: 405 },
    );

  const { path } = await context.params;
  const safePath = path.filter(Boolean).join("/");
  if (safePath.includes(".."))
    return NextResponse.json(
      { success: false, message: "Invalid path" },
      { status: 400 },
    );

  // Binding disabled: refuse proxy entirely (no unauthenticated stubs).
  if (!isApiBindingEnabled()) {
    return NextResponse.json(bindingDisabledPayload(), {
      status: 503,
      headers: { "Cache-Control": "no-store", "X-API-Binding": "disabled" },
    });
  }

  if (!(await validateMutationCsrf(request)))
    return NextResponse.json(
      { success: false, message: "CSRF validation failed" },
      { status: 403 },
    );

  const search = request.nextUrl.searchParams.toString();
  const targetPath = `${safePath}/${search ? `?${search}` : ""}`;
  try {
    // Validate before cookie refresh or any upstream work. The absolute URL
    // is intentionally discarded; backendRequest rebuilds it from the same
    // trusted base when forwarding.
    getBackendUrl(targetPath);
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid path", code: "INVALID_PATH" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > maxBodyBytes) {
    return NextResponse.json(
      {
        success: false,
        message: "Request body too large",
        code: "PAYLOAD_TOO_LARGE",
      },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }
  const rawBody = ["GET", "HEAD"].includes(request.method)
    ? undefined
    : await request.arrayBuffer();
  if (rawBody && rawBody.byteLength > maxBodyBytes) {
    return NextResponse.json(
      {
        success: false,
        message: "Request body too large",
        code: "PAYLOAD_TOO_LARGE",
      },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  const startedAt = Date.now();
  const requestId = request.headers.get("x-request-id");
  const store = await cookies();
  let access = store.get(ACCESS_COOKIE)?.value ?? null;
  let renewedThisRequest = false;
  if (!access) {
    // refreshSession() never throws: transport failures come back classified
    // as `unavailable` instead of escaping as an unhandled Next.js 500.
    const refreshed = await refreshSession();
    if (!refreshed.ok) {
      return refreshFailureResponse(
        refreshed,
        `bff/${safePath}/refresh`,
        startedAt,
        requestId,
      );
    }
    access = refreshed.access;
    renewedThisRequest = true;
  }

  const forward = async (token: string) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    const contentType = request.headers.get("content-type");
    if (contentType) headers["Content-Type"] = contentType;
    const idempotency = request.headers.get("idempotency-key");
    if (idempotency) headers["Idempotency-Key"] = idempotency;
    const acceptLanguage = request.headers.get("accept-language");
    if (acceptLanguage) headers["Accept-Language"] = acceptLanguage;
    const requestId = request.headers.get("x-request-id");
    if (requestId) headers["X-Request-ID"] = requestId;

    // The buffered bytes go out exactly as they arrived — no re-serialization,
    // so a browser-generated multipart boundary is preserved and the retry
    // below replays an identical body.
    return backendRequest<ArrayBuffer>(targetPath, {
      method: request.method,
      headers,
      body: rawBody && rawBody.byteLength > 0 ? rawBody : undefined,
      responseType: "arraybuffer",
    });
  };

  const forwardFailure = (error: unknown) => {
    const { status, code } = logBackendFailure(
      `bff/${safePath}`,
      error,
      startedAt,
      requestId,
    );
    return NextResponse.json(
      {
        success: false,
        message: "Upstream service is temporarily unavailable",
        code,
      },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  };

  let response: Awaited<ReturnType<typeof forward>>;
  try {
    response = await forward(access);
  } catch (error) {
    return forwardFailure(error);
  }
  if (response.status === 401 && !renewedThisRequest) {
    // The access cookie was stale (expired early, or rotated elsewhere).
    const refreshed = await refreshSession();
    if (!refreshed.ok) {
      return refreshFailureResponse(
        refreshed,
        `bff/${safePath}/refresh`,
        startedAt,
        requestId,
      );
    }
    try {
      response = await forward(refreshed.access);
    } catch (error) {
      return forwardFailure(error);
    }
  }
  // A 401 on a freshly minted access token is passed through as-is, without
  // destroying cookies: only the refresh endpoint's 400/401 proves the
  // session itself is dead (see refreshFailureResponse).

  const responseBody =
    response.data instanceof ArrayBuffer ? response.data : new Uint8Array();

  const next = new NextResponse(responseBody, { status: response.status });
  const contentType = response.headers["content-type"];
  next.headers.set(
    "Content-Type",
    typeof contentType === "string"
      ? contentType
      : "application/json; charset=utf-8",
  );
  next.headers.set("Cache-Control", "no-store");
  const upstreamRequestId = response.headers["x-request-id"];
  if (typeof upstreamRequestId === "string")
    next.headers.set("X-Request-ID", upstreamRequestId);
  return next;
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
