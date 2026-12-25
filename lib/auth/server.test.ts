import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  backendJson: vi.fn(),
  getCookie: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: mocks.getCookie, set: mocks.setCookie })),
  headers: vi.fn(async () => new Headers({ host: "dashboard.baraqapp.com" })),
}));
vi.mock("@/lib/api/binding", () => ({ isApiBindingEnabled: () => true }));
vi.mock("@/lib/api/backend-http", () => ({
  backendJson: mocks.backendJson,
}));

import { resetRefreshCoordinatorForTests } from "./refresh-coordinator";
import {
  mayClearSessionAfter,
  refreshSession,
  setAuthCookies,
} from "./server";

describe("Dashboard refresh transport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRefreshCoordinatorForTests();
    mocks.getCookie.mockImplementation((name: string) =>
      name === "baraq_refresh" ? { value: "opaque-refresh" } : undefined,
    );
  });

  it("forwards the refresh token as JSON and rotates secure cookies", async () => {
    mocks.backendJson.mockResolvedValue({
      status: 200,
      data: { data: { access: "new-access", refresh: "new-refresh" } },
    });

    await expect(refreshSession()).resolves.toEqual({ ok: true, access: "new-access" });
    expect(mocks.backendJson).toHaveBeenCalledWith("auth/refresh/", {
      method: "POST",
      data: { refresh: "opaque-refresh" },
    });
    expect(mocks.setCookie).toHaveBeenCalledWith(
      "baraq_access",
      "new-access",
      expect.objectContaining({ httpOnly: true, path: "/", sameSite: "lax" }),
    );
    expect(mocks.setCookie).toHaveBeenCalledWith(
      "baraq_refresh",
      "new-refresh",
      expect.objectContaining({ httpOnly: true, path: "/", sameSite: "lax" }),
    );
  });

  it.each([400, 401])("treats %s from the refresh endpoint as a rejection that may clear", async (status) => {
    mocks.backendJson.mockResolvedValue({ status, data: { code: "token_not_valid" } });

    const result = await refreshSession();
    expect(result).toMatchObject({ ok: false, reason: "rejected", status });
    expect(mayClearSessionAfter(result)).toBe(true);
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it.each([403, 404, 429, 500, 502, 503])(
    "treats %s from the refresh endpoint as no verdict, never clearable",
    async (status) => {
      mocks.backendJson.mockResolvedValue({ status, data: {} });

      const result = await refreshSession();
      expect(result).toMatchObject({ ok: false, reason: "unavailable", status });
      expect(mayClearSessionAfter(result)).toBe(false);
    },
  );

  it("classifies a transport failure as unavailable instead of throwing", async () => {
    const error = new TypeError("fetch failed");
    mocks.backendJson.mockRejectedValue(error);

    const result = await refreshSession();
    expect(result).toEqual({ ok: false, reason: "unavailable", status: null, error });
    expect(mayClearSessionAfter(result)).toBe(false);
  });

  it("treats a 2xx without an access token as unavailable, not as a rejection", async () => {
    mocks.backendJson.mockResolvedValue({ status: 200, data: { data: {} } });

    const result = await refreshSession();
    expect(result).toMatchObject({ ok: false, reason: "unavailable" });
    expect(mayClearSessionAfter(result)).toBe(false);
  });

  it("reports a missing refresh cookie without any upstream call", async () => {
    mocks.getCookie.mockReturnValue(undefined);

    const result = await refreshSession();
    expect(result).toEqual({ ok: false, reason: "missing" });
    expect(mocks.backendJson).not.toHaveBeenCalled();
  });
});

describe("setAuthCookies", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes access, refresh and CSRF cookies onto a response jar when given one", async () => {
    const set = vi.fn();
    const csrf = await setAuthCookies("access-1", "refresh-1", { cookies: { set } });

    expect(typeof csrf).toBe("string");
    expect(csrf.length).toBeGreaterThan(0);
    expect(set).toHaveBeenCalledWith(
      "baraq_access",
      "access-1",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 1800 }),
    );
    expect(set).toHaveBeenCalledWith(
      "baraq_refresh",
      "refresh-1",
      expect.objectContaining({ httpOnly: true, maxAge: 1209600 }),
    );
    expect(set).toHaveBeenCalledWith(
      "baraq_csrf",
      csrf,
      expect.objectContaining({ httpOnly: false, maxAge: 1209600 }),
    );
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it("writes through the request cookie store when no response is given", async () => {
    const csrf = await setAuthCookies("access-2", "refresh-2");

    expect(mocks.setCookie).toHaveBeenCalledWith(
      "baraq_access",
      "access-2",
      expect.objectContaining({ httpOnly: true, maxAge: 1800 }),
    );
    expect(mocks.setCookie).toHaveBeenCalledWith(
      "baraq_refresh",
      "refresh-2",
      expect.objectContaining({ httpOnly: true, maxAge: 1209600 }),
    );
    expect(mocks.setCookie).toHaveBeenCalledWith(
      "baraq_csrf",
      csrf,
      expect.objectContaining({ httpOnly: false, maxAge: 1209600 }),
    );
  });
});
