import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { startCaptureServer, type CaptureServer } from "./capture-server";

/**
 * In a real Next server `headers()` returns the incoming request's headers;
 * here each test sets them to exactly what the route's Request carries.
 */
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
const cookieJar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("next/headers", () => ({
  headers: async () => incoming.headers,
  cookies: async () => ({
    get: (name: string) => cookieJar.get(name),
    set: (name: string, value: string) => cookieJar.set(name, { value }),
  }),
}));

let capture: CaptureServer;

beforeAll(async () => {
  capture = await startCaptureServer();
  process.env.BACKEND_API_URL = capture.backendApiUrl;
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("API_BINDING_ENABLED", "true");
});

afterAll(async () => {
  await capture.close();
});

beforeEach(async () => {
  capture.requests.length = 0;
  cookieJar.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { resetRefreshCoordinatorForTests } = await import("@/lib/auth/refresh-coordinator");
  resetRefreshCoordinatorForTests();
});

function jsonRequest(url: string, body: unknown, extra: Record<string, string>) {
  const headers = new Headers({ "Content-Type": "application/json", ...extra });
  incoming.headers = headers;
  return new Request(url, { method: "POST", headers, body: JSON.stringify(body) });
}

const CADDY_STAMPED = { "X-Baraq-Client-IP": "203.0.113.7" };

describe("X-Baraq-Client-IP on the wire", () => {
  it("login forwards the gateway client IP on both the login and the RBAC check", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    capture.reply(200, { data: { access: "a", refresh: "r" } });
    capture.reply(200, { data: { id: 1 } });

    const response = await POST(
      jsonRequest(
        "http://127.0.0.1:3000/api/auth/login",
        { email: "admin@example.com", password: "NotARealPassword123!" },
        CADDY_STAMPED,
      ),
    );

    expect(response.status).toBe(200);
    expect(capture.requests.map((r) => r.url)).toEqual([
      "/api/v1/auth/login/",
      "/api/v1/admin/me/",
    ]);
    for (const upstream of capture.requests) {
      expect(upstream.headers["x-baraq-client-ip"]).toBe("203.0.113.7");
    }
  });

  it("password-reset request and confirm forward it", async () => {
    const { POST: requestReset } = await import("@/app/api/auth/password-reset/route");
    const { POST: confirmReset } = await import(
      "@/app/api/auth/password-reset/confirm/route"
    );

    await requestReset(
      jsonRequest(
        "http://127.0.0.1:3000/api/auth/password-reset",
        { email: "admin@example.com" },
        { "X-Baraq-Client-IP": "2001:db8::42" },
      ),
    );
    await confirmReset(
      jsonRequest(
        "http://127.0.0.1:3000/api/auth/password-reset/confirm",
        { uid: "u", token: "t", new_password: "LongEnoughPassw0rd!" },
        { "X-Baraq-Client-IP": "2001:db8::42" },
      ),
    );

    expect(capture.requests.map((r) => r.url)).toEqual([
      "/api/v1/auth/password-reset/",
      "/api/v1/auth/password-reset/confirm/",
    ]);
    for (const upstream of capture.requests) {
      expect(upstream.headers["x-baraq-client-ip"]).toBe("2001:db8::42");
    }
  });

  it("never derives it from X-Forwarded-For", async () => {
    const { POST } = await import("@/app/api/auth/password-reset/route");

    await POST(
      jsonRequest(
        "http://127.0.0.1:3000/api/auth/password-reset",
        { email: "admin@example.com" },
        { "X-Forwarded-For": "198.51.100.9", "X-Real-IP": "198.51.100.10" },
      ),
    );

    expect(capture.requests).toHaveLength(1);
    expect(capture.requests[0]!.headers["x-baraq-client-ip"]).toBeUndefined();
  });

  it("drops a value that is not a bare IP address instead of passing it through", async () => {
    const { POST } = await import("@/app/api/auth/password-reset/route");

    await POST(
      jsonRequest(
        "http://127.0.0.1:3000/api/auth/password-reset",
        { email: "admin@example.com" },
        { "X-Baraq-Client-IP": "203.0.113.7, 10.0.0.1" },
      ),
    );

    expect(capture.requests[0]!.headers["x-baraq-client-ip"]).toBeUndefined();
  });

  it("the BFF forwards it on the coordinated refresh and the proxied call", async () => {
    const { GET } = await import("@/app/api/bff/[...path]/route");
    cookieJar.set("baraq_refresh", { value: "wire-refresh" });
    capture.reply(200, { data: { access: "fresh-access", refresh: "fresh-refresh" } });
    capture.reply(200, { success: true, data: [] });

    const headers = new Headers({ ...CADDY_STAMPED, "X-Forwarded-For": "198.51.100.9" });
    incoming.headers = headers;
    const response = await GET(
      new NextRequest("http://127.0.0.1:3000/api/bff/admin/users", { headers }),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );

    expect(response.status).toBe(200);
    expect(capture.requests.map((r) => r.url)).toEqual([
      "/api/v1/auth/refresh/",
      "/api/v1/admin/users/",
    ]);
    for (const upstream of capture.requests) {
      expect(upstream.headers["x-baraq-client-ip"]).toBe("203.0.113.7");
    }
    expect(capture.requests[1]!.headers.authorization).toBe("Bearer fresh-access");
  });
});
