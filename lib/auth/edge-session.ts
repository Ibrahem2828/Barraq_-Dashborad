import { NextRequest, NextResponse } from "next/server";
import { isApiBindingEnabled } from "@/lib/api/binding";
import { applyClientIpHeader, clientIpFromHeaders } from "@/lib/api/client-ip";
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from "@/lib/auth/cookies";

function backendBase(): string {
  return (
    process.env.BACKEND_API_URL ??
    "https://api.baraqapp.com/api/v1"
  ).replace(/\/+$/, "");
}

function backendTimeoutMs(): number {
  const configured = Number(process.env.BACKEND_API_TIMEOUT_MS ?? 15_000);
  return Number.isFinite(configured) && configured > 0 ? configured : 15_000;
}

function cookieSecure(): boolean {
  return (process.env.AUTH_COOKIE_SECURE ?? "true").toLowerCase() === "true";
}

function cookieDomain(): string | undefined {
  return process.env.AUTH_COOKIE_DOMAIN || undefined;
}

function authCookieOptions(httpOnly: boolean) {
  return {
    httpOnly,
    secure: cookieSecure(),
    sameSite: "lax" as const,
    path: "/",
    domain: cookieDomain(),
  };
}

export function clearAuthCookiesOn(response: NextResponse): void {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE]) {
    response.cookies.set(name, "", {
      ...authCookieOptions(name !== CSRF_COOKIE),
      maxAge: 0,
    });
  }
}

type VerifyResult = "valid" | "expired" | "forbidden" | "unreachable";

async function verifyAdminAccess(
  token: string,
  request: NextRequest,
): Promise<VerifyResult> {
  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      // See lib/api/backend-http.ts: this bypasses the Caddy gateway, so
      // Django's SECURE_SSL_REDIRECT needs this header set explicitly or it
      // 301s this internal plain-HTTP call to a dead HTTPS port.
      "X-Forwarded-Proto": "https",
    };
    const requestId = request.headers.get("x-request-id");
    if (requestId) headers["X-Request-ID"] = requestId;
    applyClientIpHeader(headers, clientIpFromHeaders(request.headers));
    const response = await fetch(`${backendBase()}/admin/me/`, {
      method: "GET",
      headers,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(backendTimeoutMs()),
    });
    if (response.ok) return "valid";
    if (response.status === 401) return "expired";
    if (response.status === 403) return "forbidden";
    return "unreachable";
  } catch {
    return "unreachable";
  }
}

/**
 * Why a request has no usable session.
 *
 * - `anonymous`   — no auth cookies were presented at all.
 * - `rejected`    — Django answered and refused the credentials (403 for a
 *                   non-admin, or a 401 access token with no refresh cookie).
 * - `unreachable` — Django could not answer (DNS, connect, TLS, timeout, 5xx).
 *                   The credentials may well still be valid, so callers must
 *                   fail closed on *access* without destroying the session.
 * - `refresh_required` — the access token is missing or expired but a refresh
 *                   cookie is present. Middleware does NOT refresh: it runs on
 *                   the Edge runtime, whose isolate cannot share the Node
 *                   process's refresh single-flight (lib/auth/
 *                   refresh-coordinator.ts), and an uncoordinated rotation here
 *                   would race the BFF's and blacklist the token under it.
 *                   Callers hand the request to /api/auth/refresh instead.
 */
export type EdgeSessionDenialReason =
  | "anonymous"
  | "rejected"
  | "unreachable"
  | "refresh_required";

export type EdgeSessionResult =
  | { authenticated: true }
  | { authenticated: false; reason: EdgeSessionDenialReason };

/**
 * Edge-safe session gate for middleware: verifies the access token with the
 * backend and rejects forged/empty cookie values. It never rotates the
 * refresh token (see `refresh_required`).
 *
 * A denial always carries *why*. Collapsing "Django said no" and "Django did
 * not answer" into one boolean is what previously made a brief backend
 * restart sign every admin out: middleware cleared the refresh cookie on a
 * transport error, so a still-valid 14-day session was destroyed by a blip.
 */
export async function resolveEdgeSession(
  request: NextRequest,
): Promise<EdgeSessionResult> {
  if (!isApiBindingEnabled()) {
    return { authenticated: false, reason: "anonymous" };
  }

  const access = request.cookies.get(ACCESS_COOKIE)?.value ?? null;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value ?? null;
  if (!access && !refresh) {
    return { authenticated: false, reason: "anonymous" };
  }
  if (!access) {
    return { authenticated: false, reason: "refresh_required" };
  }

  const verified = await verifyAdminAccess(access, request);
  switch (verified) {
    case "valid":
      return { authenticated: true };
    case "forbidden":
      return { authenticated: false, reason: "rejected" };
    case "unreachable":
      return { authenticated: false, reason: "unreachable" };
    case "expired":
      return {
        authenticated: false,
        reason: refresh ? "refresh_required" : "rejected",
      };
  }
}

/** Where middleware sends a navigation whose access token needs renewing. */
export const REFRESH_ROUTE = "/api/auth/refresh";
/** Set on the login URL by /api/auth/refresh when renewal failed: stops a loop. */
export const REFRESH_FAILED_PARAM = "refresh_failed";
