import { cookies } from "next/headers";
import { backendJson, logBackendFailure } from "@/lib/api/backend-http";
import { isApiBindingEnabled } from "@/lib/api/binding";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/auth/cookies";
import {
  clearAuthCookies,
  mayClearSessionAfter,
  refreshSession,
  type SessionRefreshResult,
} from "@/lib/auth/server";
import { authJson } from "@/lib/auth/response";

/**
 * A refresh that yielded no token: unauthenticated when Django refused it (and
 * only then are cookies destroyed), still unauthenticated but with cookies
 * kept for a stale rotation loser, and a classified outage otherwise.
 */
async function refreshFailure(
  result: Extract<SessionRefreshResult, { ok: false }>,
  startedAt: number,
  requestId: string | null,
) {
  if (result.reason === "unavailable") {
    const { status, code } =
      result.error !== undefined
        ? logBackendFailure("auth/session", result.error, startedAt, requestId)
        : { status: 503, code: result.status === 429 ? "refresh_throttled" : "refresh_unavailable" };
    return authJson(
      {
        success: false,
        message: "Authentication service is temporarily unavailable",
        code,
      },
      { status },
    );
  }
  if (mayClearSessionAfter(result)) await clearAuthCookies();
  return authJson({
    success: true,
    data: { authenticated: false, verified: false },
  });
}

export async function GET(request: Request) {
  const store = await cookies();
  let access = store.get(ACCESS_COOKIE)?.value ?? null;
  const hasRefresh = Boolean(store.get(REFRESH_COOKIE)?.value);
  const startedAt = Date.now();
  const requestId = request.headers.get("x-request-id");

  if (!access && !hasRefresh) {
    return authJson({
      success: true,
      data: { authenticated: false, verified: false },
    });
  }

  // Binding disabled: never treat cookie presence as a verified session.
  if (!isApiBindingEnabled()) {
    await clearAuthCookies();
    return authJson({
      success: true,
      data: { authenticated: false, verified: false, binding_disabled: true },
    });
  }

  try {
    // Refresh is an upstream network call too. Keep it inside the same
    // classified error boundary as the admin verification so a DNS/timeout/
    // TLS failure cannot escape as an unhandled 500 when only a refresh
    // cookie remains.
    let renewedThisRequest = false;
    if (!access) {
      const refreshed = await refreshSession();
      if (!refreshed.ok) return refreshFailure(refreshed, startedAt, requestId);
      access = refreshed.access;
      renewedThisRequest = true;
    }

    const correlationHeaders = requestId ? { "X-Request-ID": requestId } : {};
    let upstream = await backendJson("admin/me/", {
      headers: { Authorization: `Bearer ${access}`, ...correlationHeaders },
    });

    if (upstream.status === 401 && !renewedThisRequest) {
      const refreshed = await refreshSession();
      if (!refreshed.ok) return refreshFailure(refreshed, startedAt, requestId);
      upstream = await backendJson("admin/me/", {
        headers: {
          Authorization: `Bearer ${refreshed.access}`,
          ...correlationHeaders,
        },
      });
    }

    if (upstream.status === 401 || upstream.status === 403) {
      // 403 is Django's definitive "not an admin" verdict. A 401 on a token
      // that was just minted is not proof the refresh token is dead, so it
      // never destroys the session (only the refresh endpoint's 400/401 may).
      if (upstream.status === 403) await clearAuthCookies();
      return authJson({
        success: true,
        data: { authenticated: false, verified: false },
      });
    }
    if (upstream.status < 200 || upstream.status >= 300) {
      console.error("[backend:auth/session] upstream response failed", {
        status: upstream.status,
        requestId: requestId || undefined,
      });
      return authJson(
        {
          success: false,
          message: "Authentication service is temporarily unavailable",
          code: "upstream_error",
        },
        { status: 502 },
      );
    }

    return authJson({
      success: true,
      data: { authenticated: true, verified: true },
    });
  } catch (error) {
    const { status, code } = logBackendFailure(
      "auth/session",
      error,
      startedAt,
      requestId,
    );
    return authJson(
      {
        success: false,
        message: "Authentication service is temporarily unavailable",
        code,
      },
      { status },
    );
  }
}
