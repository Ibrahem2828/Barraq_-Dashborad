import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Real BFF route + real lib/auth/server.ts + real refresh coordinator; only
 * the socket (backend-http) and Next's per-request cookie store are faked.
 * Each simulated browser request gets its own cookie jar via
 * AsyncLocalStorage, the way Next scopes cookies() to a request.
 */
type Jar = {
  values: Map<string, string>;
  writes: Array<{ name: string; value: string; maxAge?: number }>;
};
const scope = vi.hoisted(() => ({
  als: undefined as unknown as AsyncLocalStorage<Jar>,
}));
const mocks = vi.hoisted(() => ({
  backendJson: vi.fn(),
  backendRequest: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = scope.als.getStore();
    if (!jar) throw new Error("cookies() called outside a request scope");
    return {
      get: (name: string) => {
        const value = jar.values.get(name);
        return value === undefined ? undefined : { value };
      },
      set: (name: string, value: string, options?: { maxAge?: number }) => {
        jar.writes.push({ name, value, maxAge: options?.maxAge });
        jar.values.set(name, value);
      },
    };
  },
  headers: async () => new Headers({ host: "dashboard.baraqapp.com" }),
}));
vi.mock("@/lib/api/binding", () => ({
  isApiBindingEnabled: () => true,
  bindingDisabledPayload: () => ({}),
}));
vi.mock("@/lib/api/backend-http", () => ({
  backendJson: mocks.backendJson,
  backendRequest: mocks.backendRequest,
  getBackendUrl: (path: string) => `http://backend:8000/api/v1/${path}`,
  logBackendFailure: vi.fn(() => ({ status: 502, code: "upstream_unreachable" })),
  logBackendResponseFailure: vi.fn(),
}));

import {
  REFRESH_RESULT_TTL_MS,
  refreshCoordinatorSizesForTests,
  resetRefreshCoordinatorForTests,
} from "@/lib/auth/refresh-coordinator";
import { GET } from "./route";

const OK_BODY = () => ({
  status: 200,
  data: new TextEncoder().encode('{"success":true}').buffer,
  headers: { "content-type": "application/json" },
});
const UNAUTHORIZED_BODY = () => ({
  status: 401,
  data: new TextEncoder().encode('{"code":"token_not_valid"}').buffer,
  headers: { "content-type": "application/json" },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function browserRequest(cookies: Record<string, string>, path = ["admin", "users"]) {
  const jar: Jar = { values: new Map(Object.entries(cookies)), writes: [] };
  const response = await scope.als.run(jar, () =>
    GET(new NextRequest(`https://dashboard.baraqapp.com/api/bff/${path.join("/")}`), {
      params: Promise.resolve({ path }),
    }),
  );
  return { response, jar };
}

const cleared = (jar: Jar) =>
  jar.writes.some((write) => write.maxAge === 0 && write.value === "");

const refreshCalls = () =>
  mocks.backendJson.mock.calls.filter(([path]) => path === "auth/refresh/");

describe("BFF refresh coordination", () => {
  beforeEach(() => {
    scope.als = new AsyncLocalStorage<Jar>();
    vi.clearAllMocks();
    resetRefreshCoordinatorForTests();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("5 concurrent requests with an expired access token make exactly 1 upstream refresh and none clears cookies", async () => {
    const upstream = deferred<unknown>();
    mocks.backendJson.mockImplementation(async (path: string) => {
      if (path === "auth/refresh/") return upstream.promise;
      throw new Error(`unexpected ${path}`);
    });
    mocks.backendRequest.mockImplementation(
      async (_path: string, init: { headers: Record<string, string> }) =>
        init.headers.Authorization === "Bearer access-2" ? OK_BODY() : UNAUTHORIZED_BODY(),
    );

    // The browser has already dropped the expired access cookie (its Max-Age
    // matches the token lifetime); every tab request carries the same refresh.
    const inflight = Array.from({ length: 5 }, () =>
      browserRequest({ baraq_refresh: "refresh-1", baraq_csrf: "csrf" }),
    );
    // Let all five reach the coordinator before Django answers.
    await new Promise((r) => setTimeout(r, 10));
    expect(refreshCalls()).toHaveLength(1);
    upstream.resolve({ status: 200, data: { access: "access-2", refresh: "refresh-2" } });

    const results = await Promise.all(inflight);
    expect(refreshCalls()).toHaveLength(1);
    for (const { response, jar } of results) {
      expect(response.status).toBe(200);
      expect(cleared(jar)).toBe(false);
      // Every response carries the rotated pair, so whichever the browser
      // applies last it ends up holding refresh-2, never the blacklisted one.
      expect(jar.values.get("baraq_access")).toBe("access-2");
      expect(jar.values.get("baraq_refresh")).toBe("refresh-2");
    }
    expect(refreshCoordinatorSizesForTests().inflight).toBe(0);
  });

  it("5 concurrent requests whose access cookie Django now rejects also share 1 refresh", async () => {
    const upstream = deferred<unknown>();
    mocks.backendJson.mockImplementation(async () => upstream.promise);
    mocks.backendRequest.mockImplementation(
      async (_path: string, init: { headers: Record<string, string> }) =>
        init.headers.Authorization === "Bearer access-2" ? OK_BODY() : UNAUTHORIZED_BODY(),
    );

    const inflight = Array.from({ length: 5 }, () =>
      browserRequest({ baraq_access: "access-1", baraq_refresh: "refresh-1" }),
    );
    await new Promise((r) => setTimeout(r, 10));
    upstream.resolve({ status: 200, data: { access: "access-2", refresh: "refresh-2" } });

    const results = await Promise.all(inflight);
    expect(refreshCalls()).toHaveLength(1);
    expect(results.map((r) => r.response.status)).toEqual([200, 200, 200, 200, 200]);
    expect(results.some((r) => cleared(r.jar))).toBe(false);
  });

  it("a straggler still carrying the rotated token reuses the new pair instead of replaying it", async () => {
    mocks.backendJson.mockResolvedValue({
      status: 200,
      data: { access: "access-2", refresh: "refresh-2" },
    });
    mocks.backendRequest.mockResolvedValue(OK_BODY());

    await browserRequest({ baraq_refresh: "refresh-1" });
    const late = await browserRequest({ baraq_refresh: "refresh-1" });

    expect(refreshCalls()).toHaveLength(1);
    expect(late.response.status).toBe(200);
    expect(late.jar.values.get("baraq_refresh")).toBe("refresh-2");
    expect(cleared(late.jar)).toBe(false);
  });

  it("a stale loser past the reuse window is told so without clearing cookies or replaying the blacklisted token", async () => {
    const now = vi.spyOn(Date, "now");
    const start = 1_800_000_000_000;
    now.mockReturnValue(start);
    mocks.backendJson.mockResolvedValue({
      status: 200,
      data: { access: "access-2", refresh: "refresh-2" },
    });
    mocks.backendRequest.mockResolvedValue(OK_BODY());
    await browserRequest({ baraq_refresh: "refresh-1" });

    now.mockReturnValue(start + REFRESH_RESULT_TTL_MS + 1);
    const stale = await browserRequest({ baraq_refresh: "refresh-1" });

    expect(refreshCalls()).toHaveLength(1);
    expect(stale.response.status).toBe(401);
    expect(await stale.response.json()).toMatchObject({ code: "SESSION_ROTATED" });
    expect(cleared(stale.jar)).toBe(false);
  });

  it("429 from the refresh endpoint keeps the session and is not cached", async () => {
    mocks.backendJson.mockResolvedValue({ status: 429, data: { detail: "throttled" } });

    const { response, jar } = await browserRequest({ baraq_refresh: "refresh-1" });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "refresh_throttled" });
    expect(cleared(jar)).toBe(false);
    expect(mocks.backendRequest).not.toHaveBeenCalled();

    // The next request tries again rather than reusing the failure.
    await browserRequest({ baraq_refresh: "refresh-1" });
    expect(refreshCalls()).toHaveLength(2);
  });

  it.each([500, 502, 503])("%s from the refresh endpoint keeps the session", async (status) => {
    mocks.backendJson.mockResolvedValue({ status, data: {} });

    const { response, jar } = await browserRequest({ baraq_refresh: "refresh-1" });
    expect(response.status).toBe(503);
    expect(cleared(jar)).toBe(false);
  });

  it("a network failure on refresh keeps the session", async () => {
    mocks.backendJson.mockRejectedValue(new TypeError("fetch failed"));

    const { response, jar } = await browserRequest({ baraq_refresh: "refresh-1" });
    expect(response.status).toBe(502);
    expect(cleared(jar)).toBe(false);
  });

  it("401 from the refresh endpoint clears the cookies", async () => {
    mocks.backendJson.mockResolvedValue({ status: 401, data: { code: "token_not_valid" } });

    const { response, jar } = await browserRequest({ baraq_refresh: "revoked-refresh" });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "UNAUTHENTICATED" });
    expect(cleared(jar)).toBe(true);
    for (const name of ["baraq_access", "baraq_refresh", "baraq_csrf"]) {
      expect(jar.writes).toContainEqual({ name, value: "", maxAge: 0 });
    }
  });

  it("a proxied 401 after a refresh outage keeps cookies and does not surface as 401", async () => {
    mocks.backendJson.mockResolvedValue({ status: 503, data: {} });
    mocks.backendRequest.mockResolvedValue(UNAUTHORIZED_BODY());

    const { response, jar } = await browserRequest({
      baraq_access: "access-1",
      baraq_refresh: "refresh-1",
    });
    // A 401 would make the browser client hard-redirect to login.
    expect(response.status).toBe(503);
    expect(cleared(jar)).toBe(false);
  });
});
