import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/api/binding", () => ({ isApiBindingEnabled: () => true }));

import { resolveEdgeSession } from "./edge-session";

function requestWithCookies(cookies: Record<string, string>): NextRequest {
  const request = new NextRequest("https://dashboard.baraqapp.com/ar/users");
  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }
  return request;
}

describe("resolveEdgeSession", () => {
  beforeEach(() => {
    vi.stubEnv("BACKEND_API_URL", "http://backend:8000/api/v1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports no session at all when neither cookie is present", async () => {
    const session = await resolveEdgeSession(requestWithCookies({}));
    expect(session).toEqual({ authenticated: false, reason: "anonymous" });
  });

  it("authenticates when the backend confirms admin access", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ data: { id: 1 } })),
    );

    const session = await resolveEdgeSession(
      requestWithCookies({ baraq_access: "live-access" }),
    );
    expect(session.authenticated).toBe(true);
  });

  it("rejects the session when Django actively denies admin access", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ detail: "Forbidden" }, { status: 403 })),
    );

    const session = await resolveEdgeSession(
      requestWithCookies({ baraq_access: "student-access" }),
    );
    expect(session).toEqual({ authenticated: false, reason: "rejected" });
  });

  it("treats a transport outage as indeterminate, not as invalid credentials", async () => {
    // Django is momentarily unreachable (restart, deploy, network blip). The
    // admin's refresh token is still perfectly valid; the middleware must not
    // be told to throw it away.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")),
    );

    const session = await resolveEdgeSession(
      requestWithCookies({
        baraq_access: "live-access",
        baraq_refresh: "live-refresh",
      }),
    );
    expect(session).toEqual({ authenticated: false, reason: "unreachable" });
  });

  it("treats an upstream 5xx on admin/me as indeterminate and never refreshes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    const session = await resolveEdgeSession(
      requestWithCookies({
        baraq_access: "stale-access",
        baraq_refresh: "live-refresh",
      }),
    );
    expect(session).toEqual({ authenticated: false, reason: "unreachable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hands an expired access token with a refresh cookie to the Node refresh route instead of rotating it", async () => {
    // Middleware runs on the Edge runtime and cannot join the BFF's
    // single-flight; rotating here would blacklist the token under it.
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    const session = await resolveEdgeSession(
      requestWithCookies({
        baraq_access: "expired-access",
        baraq_refresh: "live-refresh",
      }),
    );
    expect(session).toEqual({ authenticated: false, reason: "refresh_required" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain("auth/refresh");
  });

  it("needs a refresh, without any upstream call, when only the refresh cookie is left", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const session = await resolveEdgeSession(
      requestWithCookies({ baraq_refresh: "live-refresh" }),
    );
    expect(session).toEqual({ authenticated: false, reason: "refresh_required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an expired access token when there is no refresh cookie", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    const session = await resolveEdgeSession(
      requestWithCookies({ baraq_access: "expired-access" }),
    );
    expect(session).toEqual({ authenticated: false, reason: "rejected" });
  });

  it("forwards only a valid gateway client IP to admin/me", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: { id: 1 } }));
    vi.stubGlobal("fetch", fetchMock);

    const request = new NextRequest("https://dashboard.baraqapp.com/ar/users", {
      headers: {
        "X-Baraq-Client-IP": "203.0.113.7",
        "X-Forwarded-For": "198.51.100.9",
      },
    });
    request.cookies.set("baraq_access", "live-access");
    await resolveEdgeSession(request);
    const sent = (fetchMock.mock.calls[0] as [string, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(sent["X-Baraq-Client-IP"]).toBe("203.0.113.7");

    fetchMock.mockClear();
    const spoofed = new NextRequest("https://dashboard.baraqapp.com/ar/users", {
      headers: { "X-Forwarded-For": "198.51.100.9" },
    });
    spoofed.cookies.set("baraq_access", "live-access");
    await resolveEdgeSession(spoofed);
    const unsent = (fetchMock.mock.calls[0] as [string, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(unsent["X-Baraq-Client-IP"]).toBeUndefined();
  });

  it("never forwards the access or refresh token anywhere but the Authorization header / refresh body", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ data: { id: 1 } }));
    vi.stubGlobal("fetch", fetchMock);

    await resolveEdgeSession(requestWithCookies({ baraq_access: "live-access" }));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://backend:8000/api/v1/admin/me/");
    expect(url).not.toContain("live-access");
    expect(init.redirect).toBe("manual");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer live-access",
    );
  });
});

describe("middleware session-cookie handling", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function runMiddleware(
    reason: "rejected" | "unreachable" | "anonymous" | "refresh_required",
    url = "https://dashboard.baraqapp.com/ar/users",
  ) {
    vi.resetModules();
    vi.doMock("@/lib/auth/edge-session", async () => {
      const actual = await vi.importActual<typeof import("./edge-session")>(
        "./edge-session",
      );
      return {
        ...actual,
        resolveEdgeSession: vi.fn(async () => ({
          authenticated: false as const,
          reason,
        })),
      };
    });
    const { middleware } = await import("@/middleware");
    return (await middleware(
      new NextRequest(url, {
        headers: { cookie: "baraq_access=a; baraq_refresh=r" },
      }),
    )) as NextResponse;
  }

  it("clears auth cookies when the backend actively rejected the session", async () => {
    const response = await runMiddleware("rejected");
    const setCookie = response.headers.getSetCookie().join("\n");

    expect(response.status).toBe(307);
    expect(setCookie).toContain("baraq_refresh=;");
    expect(setCookie).toContain("Max-Age=0");
  });

  it("keeps auth cookies intact when the backend was merely unreachable", async () => {
    const response = await runMiddleware("unreachable");
    const setCookie = response.headers.getSetCookie().join("\n");

    // Still fails closed on page access...
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/ar/login");
    // ...but a transient Django outage must not sign every admin out.
    expect(setCookie).not.toContain("baraq_refresh=;");
    expect(setCookie).not.toContain("baraq_access=;");
  });

  it("sends an expired-access navigation to the Node refresh route without touching cookies", async () => {
    const response = await runMiddleware(
      "refresh_required",
      "https://dashboard.baraqapp.com/ar/users?page=2",
    );
    const location = new URL(response.headers.get("location")!);

    expect(response.status).toBe(307);
    expect(location.pathname).toBe("/api/auth/refresh");
    expect(location.searchParams.get("next")).toBe("/ar/users?page=2");
    expect(response.headers.getSetCookie().join("\n")).not.toContain("baraq_refresh=;");
  });

  it("from the login page, renews toward the login's next target", async () => {
    const response = await runMiddleware(
      "refresh_required",
      "https://dashboard.baraqapp.com/en/login?next=%2Fen%2Fusers",
    );
    const location = new URL(response.headers.get("location")!);

    expect(location.pathname).toBe("/api/auth/refresh");
    expect(location.searchParams.get("next")).toBe("/en/users");
  });

  it("renders the login page, cookies intact, once renewal has already failed (no loop)", async () => {
    const response = await runMiddleware(
      "refresh_required",
      "https://dashboard.baraqapp.com/ar/login?next=%2Far&refresh_failed=1",
    );

    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.getSetCookie().join("\n")).not.toContain("baraq_refresh=;");
  });
});
