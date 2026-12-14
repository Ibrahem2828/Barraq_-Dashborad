import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  backendJson: vi.fn(),
  clearAuthCookies: vi.fn(),
  refreshSession: vi.fn(),
}));

vi.mock("@/lib/api/binding", () => ({ isApiBindingEnabled: () => true }));
vi.mock("@/lib/auth/server", () => ({
  clearAuthCookies: mocks.clearAuthCookies,
  refreshSession: mocks.refreshSession,
  mayClearSessionAfter: (r: { ok: boolean; reason?: string }) =>
    !r.ok && (r.reason === "missing" || r.reason === "rejected"),
}));
vi.mock("@/lib/api/backend-http", () => ({
  backendJson: mocks.backendJson,
  logBackendFailure: vi.fn(() => ({ status: 502, code: "upstream_unreachable" })),
}));

import { GET } from "./route";

const call = (next: string | null) =>
  GET(
    new NextRequest(
      `https://dashboard.baraqapp.com/api/auth/refresh${
        next === null ? "" : `?next=${encodeURIComponent(next)}`
      }`,
    ),
  );

const location = (response: Response) => new URL(response.headers.get("location")!);

describe("GET /api/auth/refresh (page-navigation renewal)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refreshSession.mockResolvedValue({ ok: true, access: "access-2" });
    mocks.backendJson.mockResolvedValue({ status: 200, data: {}, headers: {} });
  });

  it("renews through the shared single-flight and redirects back", async () => {
    const response = await call("/en/users?page=2");

    expect(response.status).toBe(303);
    expect(location(response).pathname).toBe("/en/users");
    expect(location(response).search).toBe("?page=2");
    expect(location(response).host).toBe("dashboard.baraqapp.com");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.backendJson).toHaveBeenCalledWith(
      "admin/me/",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer access-2" }) }),
    );
    expect(mocks.clearAuthCookies).not.toHaveBeenCalled();
  });

  it.each([
    "https://evil.example/ar",
    "//evil.example/ar",
    "/\\evil.example",
    "/api/auth/refresh",
    "/fr/users",
    null,
  ])("never redirects to an unsafe next target %j", async (next) => {
    const response = await call(next);
    expect(location(response).host).toBe("dashboard.baraqapp.com");
    expect(location(response).pathname).toBe("/ar");
  });

  it("clears cookies and lands on login only when Django rejected the refresh token", async () => {
    mocks.refreshSession.mockResolvedValue({ ok: false, reason: "rejected", status: 401 });

    const response = await call("/ar/users");
    expect(location(response).pathname).toBe("/ar/login");
    expect(location(response).searchParams.get("refresh_failed")).toBe("1");
    expect(location(response).searchParams.get("next")).toBe("/ar/users");
    expect(mocks.clearAuthCookies).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ok: false, reason: "unavailable", status: 429 },
    { ok: false, reason: "unavailable", status: 503 },
    { ok: false, reason: "superseded" },
  ])("keeps cookies on %j", async (result) => {
    mocks.refreshSession.mockResolvedValue(result);

    const response = await call("/ar/users");
    expect(location(response).pathname).toBe("/ar/login");
    expect(mocks.clearAuthCookies).not.toHaveBeenCalled();
  });

  it("clears cookies when the renewed token is not an admin's", async () => {
    mocks.backendJson.mockResolvedValue({ status: 403, data: {}, headers: {} });

    const response = await call("/ar/users");
    expect(location(response).pathname).toBe("/ar/login");
    expect(mocks.clearAuthCookies).toHaveBeenCalledTimes(1);
  });
});
