import "server-only";

import { cookies, headers } from "next/headers";
import { backendJson } from "@/lib/api/backend-http";
import { isApiBindingEnabled } from "@/lib/api/binding";
import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_MAX_AGE_SECONDS,
  CSRF_COOKIE,
  REFRESH_COOKIE,
  REFRESH_COOKIE_MAX_AGE_SECONDS,
} from "@/lib/auth/cookies";
import {
  coordinateRefresh,
  type RefreshPair,
  type UpstreamRefreshOutcome,
} from "@/lib/auth/refresh-coordinator";

export { getBackendUrl } from "@/lib/api/backend-http";

const cookieSecure =
  (process.env.AUTH_COOKIE_SECURE ?? "true").toLowerCase() === "true";
const cookieDomain = process.env.AUTH_COOKIE_DOMAIN || undefined;

export function cookieOptions(httpOnly = true) {
  return {
    httpOnly,
    secure: cookieSecure,
    sameSite: "lax" as const,
    path: "/",
    domain: cookieDomain,
  };
}

/** The subset of a Next cookie store (or NextResponse.cookies) that writes session cookies. */
export type AuthCookieJar = {
  set(
    name: string,
    value: string,
    options: ReturnType<typeof cookieOptions> & { maxAge: number },
  ): unknown;
};

/** Anything carrying a Next cookie jar: a NextResponse, typically. */
export type AuthCookieTarget = { cookies: AuthCookieJar };

function writeAuthCookies(jar: AuthCookieJar, access: string, refresh: string): string {
  const csrf = crypto.randomUUID();
  jar.set(ACCESS_COOKIE, access, {
    ...cookieOptions(true),
    maxAge: ACCESS_COOKIE_MAX_AGE_SECONDS,
  });
  jar.set(REFRESH_COOKIE, refresh, {
    ...cookieOptions(true),
    maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
  });
  jar.set(CSRF_COOKIE, csrf, {
    ...cookieOptions(false),
    maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
  });
  return csrf;
}

/**
 * Mint the dashboard session cookies: access + refresh (HttpOnly) and the
 * double-submit CSRF token (readable by the browser). Returns the CSRF token.
 *
 * Pass `response` to write the cookies straight onto a NextResponse the route
 * handler already built (login); omit it to write through Next's
 * request-scoped cookie store.
 */
export async function setAuthCookies(
  access: string,
  refresh: string,
  response?: AuthCookieTarget,
): Promise<string> {
  if (response) return writeAuthCookies(response.cookies, access, refresh);
  const store = await cookies();
  return writeAuthCookies(store, access, refresh);
}

export async function clearAuthCookies(): Promise<void> {
  const store = await cookies();
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE]) {
    store.set(name, "", { ...cookieOptions(name !== CSRF_COOKIE), maxAge: 0 });
  }
}

function parseRefreshPair(
  body: unknown,
  sentRefresh: string,
): RefreshPair | null {
  const payload = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  const data = (
    payload.data && typeof payload.data === "object" ? payload.data : payload
  ) as Record<string, unknown>;
  const access =
    typeof data.access === "string"
      ? data.access
      : typeof data.access_token === "string"
        ? data.access_token
        : null;
  if (!access) return null;
  const refresh =
    typeof data.refresh === "string"
      ? data.refresh
      : typeof data.refresh_token === "string"
        ? data.refresh_token
        : sentRefresh;
  return { access, refresh };
}

/**
 * The single upstream refresh call. Only Django refusing the token (400/401)
 * counts as a rejection; 429, any other 4xx, 5xx, a transport error or a
 * malformed success body says nothing about the token and is `unavailable`.
 */
async function performUpstreamRefresh(
  refresh: string,
): Promise<UpstreamRefreshOutcome> {
  try {
    const response = await backendJson<Record<string, unknown>>(
      "auth/refresh/",
      { method: "POST", data: { refresh } },
    );
    if (response.status === 400 || response.status === 401) {
      return { kind: "rejected", status: response.status };
    }
    if (response.status < 200 || response.status >= 300) {
      return { kind: "unavailable", status: response.status };
    }
    const pair = parseRefreshPair(response.data, refresh);
    return pair
      ? { kind: "ok", pair }
      : { kind: "unavailable", status: response.status };
  } catch (error) {
    return { kind: "unavailable", status: null, error };
  }
}

export type SessionRefreshResult =
  | { ok: true; access: string }
  | {
      ok: false;
      /**
       * - `missing`     no refresh cookie (or binding paused): nothing to renew.
       * - `rejected`    Django refused the refresh token (400/401).
       * - `superseded`  this token was already rotated; the request is a stale
       *                 loser and the browser holds (or held) the newer pair.
       * - `unavailable` no verdict (429/5xx/transport/malformed).
       */
      reason: "missing" | "rejected" | "superseded" | "unavailable";
      status?: number | null;
      error?: unknown;
    };

/**
 * Renews the access token from the refresh cookie through the process-wide
 * single-flight (lib/auth/refresh-coordinator.ts) and writes the rotated
 * cookies onto this request's response. Never clears cookies itself: use
 * mayClearSessionAfter() to decide.
 */
export async function refreshSession(): Promise<SessionRefreshResult> {
  const store = await cookies();
  const refresh = store.get(REFRESH_COOKIE)?.value;
  if (!refresh) return { ok: false, reason: "missing" };

  // Binding paused: never invent or prolong offline tokens.
  if (!isApiBindingEnabled()) return { ok: false, reason: "missing" };

  const outcome = await coordinateRefresh(refresh, performUpstreamRefresh);
  switch (outcome.kind) {
    case "ok": {
      const { access, refresh: nextRefresh } = outcome.pair;
      store.set(ACCESS_COOKIE, access, {
        ...cookieOptions(true),
        maxAge: ACCESS_COOKIE_MAX_AGE_SECONDS,
      });
      if (nextRefresh !== refresh) {
        store.set(REFRESH_COOKIE, nextRefresh, {
          ...cookieOptions(true),
          maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
        });
      }
      return { ok: true, access };
    }
    case "rejected":
      return { ok: false, reason: "rejected", status: outcome.status };
    case "superseded":
      return { ok: false, reason: "superseded" };
    case "unavailable":
      return {
        ok: false,
        reason: "unavailable",
        status: outcome.status,
        error: outcome.error,
      };
  }
}

/**
 * Whether a failed refresh proves the session is dead, so the auth cookies
 * may be destroyed. Only an explicit 400/401 from Django on the token this
 * request actually carried qualifies; a stale loser or an outage never does.
 */
export function mayClearSessionAfter(result: SessionRefreshResult): boolean {
  return !result.ok && (result.reason === "missing" || result.reason === "rejected");
}

export async function validateMutationCsrf(request: Request): Promise<boolean> {
  const method = request.method.toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  const store = await cookies();
  const cookieToken = store.get(CSRF_COOKIE)?.value;
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || cookieToken !== headerToken) return false;

  const requestHeaders = await headers();
  const origin = request.headers.get("origin");
  const host = requestHeaders.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
