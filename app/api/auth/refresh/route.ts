import { NextRequest, NextResponse } from "next/server";
import { backendJson, logBackendFailure } from "@/lib/api/backend-http";
import { isApiBindingEnabled } from "@/lib/api/binding";
import { REFRESH_FAILED_PARAM } from "@/lib/auth/edge-session";
import { AUTH_NO_STORE_HEADERS } from "@/lib/auth/response";
import {
  clearAuthCookies,
  mayClearSessionAfter,
  refreshSession,
} from "@/lib/auth/server";

/**
 * Page-navigation token renewal.
 *
 * Middleware runs on the Edge runtime and cannot share the Node process's
 * refresh single-flight (lib/auth/refresh-coordinator.ts), so when a page
 * navigation arrives with an expired access token it redirects here instead
 * of rotating the refresh token itself. This handler renews through the same
 * coordinated path as the BFF, confirms the new token still grants admin
 * access (so a non-admin can never bounce between here and middleware), and
 * redirects back.
 *
 * Failure lands on the login page marked with REFRESH_FAILED_PARAM, which
 * middleware honours by not sending the login page back here — no loop.
 * Cookies are destroyed only on Django's 400/401 for the refresh token, or a
 * 403 "not an admin" verdict for the renewed access token.
 */

const NEXT_PATH_RE = /^\/(ar|en)(?:[/?#]|$)/u;

function safeNext(raw: string | null): { path: string; locale: "ar" | "en" } {
  const fallback = { path: "/ar", locale: "ar" as const };
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/u.test(raw)) return fallback;
  let parsed: URL;
  try {
    parsed = new URL(raw, "http://dashboard.invalid");
  } catch {
    return fallback;
  }
  if (parsed.origin !== "http://dashboard.invalid") return fallback;
  const path = `${parsed.pathname}${parsed.search}`;
  const match = NEXT_PATH_RE.exec(path);
  if (!match) return fallback;
  // Never bounce back into this handler or any other API route.
  if (path.startsWith("/api")) return fallback;
  return { path, locale: match[1] as "ar" | "en" };
}

/**
 * A same-origin redirect with a relative Location (RFC 9110 §10.2.2).
 *
 * Never built from request.nextUrl: behind the gateway the standalone server
 * sees its own bind address there (https://0.0.0.0:3000 in production), not
 * the public host, and an absolute redirect would send the browser to it.
 * The browser resolves a relative Location against the URL it requested.
 */
function redirectTo(pathWithSearch: string): NextResponse {
  const target = new URL(pathWithSearch, "http://dashboard.invalid");
  return new NextResponse(null, {
    status: 303,
    headers: { ...AUTH_NO_STORE_HEADERS, Location: `${target.pathname}${target.search}` },
  });
}

function toLogin(next: { path: string; locale: "ar" | "en" }): NextResponse {
  const params = new URLSearchParams({ next: next.path, [REFRESH_FAILED_PARAM]: "1" });
  return redirectTo(`/${next.locale}/login?${params.toString()}`);
}

export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  if (!isApiBindingEnabled()) return toLogin(next);

  const startedAt = Date.now();
  const requestId = request.headers.get("x-request-id");
  const refreshed = await refreshSession();
  if (!refreshed.ok) {
    if (refreshed.reason === "unavailable" && refreshed.error !== undefined) {
      logBackendFailure("auth/refresh", refreshed.error, startedAt, requestId);
    }
    if (mayClearSessionAfter(refreshed)) await clearAuthCookies();
    return toLogin(next);
  }

  try {
    const adminCheck = await backendJson("admin/me/", {
      headers: {
        Authorization: `Bearer ${refreshed.access}`,
        ...(requestId ? { "X-Request-ID": requestId } : {}),
      },
    });
    if (adminCheck.status >= 200 && adminCheck.status < 300) {
      return redirectTo(next.path);
    }
    if (adminCheck.status === 403) await clearAuthCookies();
  } catch (error) {
    logBackendFailure("auth/refresh-admin-check", error, startedAt, requestId);
  }
  return toLogin(next);
}
