import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  coordinateRefresh,
  REFRESH_RESULT_MAX_ENTRIES,
  REFRESH_RESULT_TTL_MS,
  REFRESH_TOMBSTONE_TTL_MS,
  refreshCoordinatorSizesForTests,
  refreshTokenKey,
  resetRefreshCoordinatorForTests,
  type UpstreamRefreshOutcome,
} from "./refresh-coordinator";

const ok = (n: number): UpstreamRefreshOutcome => ({
  kind: "ok",
  pair: { access: `access-${n}`, refresh: `refresh-${n}` },
});

describe("refresh coordinator", () => {
  let now = 1_800_000_000_000;

  beforeEach(() => {
    resetRefreshCoordinatorForTests();
    now = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keys by sha256 and never by the raw token", () => {
    expect(refreshTokenKey("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("shares one upstream call between concurrent callers", async () => {
    let release!: (value: UpstreamRefreshOutcome) => void;
    const perform = vi.fn(
      () => new Promise<UpstreamRefreshOutcome>((resolve) => (release = resolve)),
    );

    const callers = Array.from({ length: 5 }, () => coordinateRefresh("refresh-1", perform));
    await new Promise((resolve) => setTimeout(resolve, 0));
    release(ok(2));

    const outcomes = await Promise.all(callers);
    expect(perform).toHaveBeenCalledTimes(1);
    expect(outcomes.every((o) => o.kind === "ok" && o.pair.refresh === "refresh-2")).toBe(true);
  });

  it("does not coordinate different tokens", async () => {
    const perform = vi.fn(async (token: string) =>
      token === "a" ? ok(1) : ok(2),
    );
    await Promise.all([coordinateRefresh("a", perform), coordinateRefresh("b", perform)]);
    expect(perform).toHaveBeenCalledTimes(2);
  });

  it("reuses a success inside the window and evicts it after", async () => {
    const perform = vi.fn(async () => ok(2));
    await coordinateRefresh("refresh-1", perform);

    now += REFRESH_RESULT_TTL_MS - 1;
    await expect(coordinateRefresh("refresh-1", perform)).resolves.toMatchObject({ kind: "ok" });
    expect(perform).toHaveBeenCalledTimes(1);

    now += 2;
    await expect(coordinateRefresh("refresh-1", perform)).resolves.toEqual({ kind: "superseded" });
    expect(perform).toHaveBeenCalledTimes(1);
    expect(refreshCoordinatorSizesForTests().results).toBe(0);

    now += REFRESH_TOMBSTONE_TTL_MS;
    perform.mockResolvedValueOnce({ kind: "rejected", status: 401 });
    await expect(coordinateRefresh("refresh-1", perform)).resolves.toEqual({
      kind: "rejected",
      status: 401,
    });
    expect(refreshCoordinatorSizesForTests().tombstones).toBe(0);
  });

  it("never caches failures", async () => {
    const perform = vi
      .fn<(token: string) => Promise<UpstreamRefreshOutcome>>()
      .mockResolvedValueOnce({ kind: "unavailable", status: 429 })
      .mockResolvedValueOnce(ok(2));

    await expect(coordinateRefresh("r", perform)).resolves.toMatchObject({ kind: "unavailable" });
    await expect(coordinateRefresh("r", perform)).resolves.toMatchObject({ kind: "ok" });
    expect(perform).toHaveBeenCalledTimes(2);
  });

  it("reports a throwing upstream as unavailable and clears the in-flight entry", async () => {
    const error = new Error("boom");
    const perform = vi.fn(() => {
      throw error;
    });

    await expect(coordinateRefresh("r", perform)).resolves.toEqual({
      kind: "unavailable",
      status: null,
      error,
    });
    expect(refreshCoordinatorSizesForTests().inflight).toBe(0);
  });

  it("stays bounded, evicting the oldest entries first", async () => {
    const perform = async (token: string): Promise<UpstreamRefreshOutcome> => ({
      kind: "ok",
      pair: { access: `a-${token}`, refresh: `next-${token}` },
    });
    for (let i = 0; i < REFRESH_RESULT_MAX_ENTRIES + 50; i += 1) {
      await coordinateRefresh(`token-${i}`, perform);
    }
    expect(refreshCoordinatorSizesForTests().results).toBe(REFRESH_RESULT_MAX_ENTRIES);

    // The oldest was evicted from the result cache but is still tombstoned.
    const spy = vi.fn(perform);
    await expect(coordinateRefresh("token-0", spy)).resolves.toEqual({ kind: "superseded" });
    // The newest is still served from cache.
    await expect(
      coordinateRefresh(`token-${REFRESH_RESULT_MAX_ENTRIES + 49}`, spy),
    ).resolves.toMatchObject({ kind: "ok" });
    expect(spy).not.toHaveBeenCalled();
  });
});
