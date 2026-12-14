import "server-only";

import { createHash } from "node:crypto";

/**
 * In-process single-flight for refresh-token rotation.
 *
 * Django runs SimpleJWT with ROTATE_REFRESH_TOKENS + BLACKLIST_AFTER_ROTATION:
 * the first successful refresh blacklists the token it consumed. A dashboard
 * page fires several BFF requests at once, so after the access token expires
 * they all arrive carrying the *same* refresh cookie. Uncoordinated, one wins
 * and every other one presents a now-blacklisted token, gets 401, and used to
 * clear the cookies — logging the admin out at random.
 *
 * Here concurrent refreshes of the same token share one upstream call, and a
 * successful rotation is remembered for a short window so a straggler still
 * carrying the old token is handed the new pair instead of replaying a
 * blacklisted token. Rotated tokens are also tombstoned (hash only) for
 * longer, so a straggler that misses the result window is recognised as stale
 * rather than as a revoked session.
 *
 * Keys are sha256 of the refresh token; the raw old token is never stored.
 * State lives on globalThis because Next bundles each route separately and a
 * module-level Map would not be shared between e.g. /api/bff and
 * /api/auth/session in the same server process. It is per process: with
 * several dashboard replicas a straggler routed to a different replica falls
 * back to the backend's verdict (the dashboard runs one replica today).
 */

export interface RefreshPair {
  access: string;
  refresh: string;
}

export type UpstreamRefreshOutcome =
  | { kind: "ok"; pair: RefreshPair }
  /** Django refused the token (400/401): the session is genuinely dead. */
  | { kind: "rejected"; status: number }
  /** Django could not give a verdict (429, other 4xx, 5xx, transport, malformed). */
  | { kind: "unavailable"; status: number | null; error?: unknown };

export type RefreshOutcome =
  | UpstreamRefreshOutcome
  /** The token was already rotated by this process; the caller is a stale loser. */
  | { kind: "superseded" };

export const REFRESH_RESULT_TTL_MS = 90_000;
export const REFRESH_TOMBSTONE_TTL_MS = 15 * 60_000;
export const REFRESH_RESULT_MAX_ENTRIES = 500;
export const REFRESH_TOMBSTONE_MAX_ENTRIES = 5_000;

interface CoordinatorState {
  inflight: Map<string, Promise<UpstreamRefreshOutcome>>;
  results: Map<string, { pair: RefreshPair; expiresAt: number }>;
  tombstones: Map<string, number>;
}

const STATE_KEY = Symbol.for("baraq.dashboard.refreshCoordinator.v1");

function state(): CoordinatorState {
  const holder = globalThis as typeof globalThis & {
    [STATE_KEY]?: CoordinatorState;
  };
  holder[STATE_KEY] ??= {
    inflight: new Map(),
    results: new Map(),
    tombstones: new Map(),
  };
  return holder[STATE_KEY];
}

export function refreshTokenKey(refresh: string): string {
  return createHash("sha256").update(refresh, "utf8").digest("hex");
}

function pruneExpired(now: number, current: CoordinatorState): void {
  for (const [key, entry] of current.results) {
    if (entry.expiresAt <= now) current.results.delete(key);
  }
  for (const [key, expiresAt] of current.tombstones) {
    if (expiresAt <= now) current.tombstones.delete(key);
  }
}

/** Map iteration order is insertion order, so the first keys are the oldest. */
function enforceBound(map: Map<string, unknown>, max: number): void {
  while (map.size > max) {
    const oldest = map.keys().next();
    if (oldest.done) return;
    map.delete(oldest.value);
  }
}

function remember(key: string, pair: RefreshPair, now: number): void {
  const current = state();
  current.results.delete(key);
  current.results.set(key, { pair, expiresAt: now + REFRESH_RESULT_TTL_MS });
  enforceBound(current.results, REFRESH_RESULT_MAX_ENTRIES);
  current.tombstones.delete(key);
  current.tombstones.set(key, now + REFRESH_TOMBSTONE_TTL_MS);
  enforceBound(current.tombstones, REFRESH_TOMBSTONE_MAX_ENTRIES);
}

/**
 * Refreshes `refresh` at most once across concurrent and closely-following
 * callers. `perform` makes the actual upstream call; it should not throw, but
 * a throw is reported as `unavailable`, never as a rejection.
 */
export async function coordinateRefresh(
  refresh: string,
  perform: (refresh: string) => Promise<UpstreamRefreshOutcome>,
): Promise<RefreshOutcome> {
  const current = state();
  const key = refreshTokenKey(refresh);
  pruneExpired(Date.now(), current);

  const cached = current.results.get(key);
  if (cached) return { kind: "ok", pair: { ...cached.pair } };

  let flight = current.inflight.get(key);
  if (!flight && current.tombstones.has(key)) {
    // Rotated by this process earlier and past the result window: Django has
    // blacklisted it, so replaying it upstream can only produce a 401 that
    // would be mistaken for a revoked session.
    return { kind: "superseded" };
  }
  if (!flight) {
    // Deferred a microtask so the entry is registered before `perform` can
    // settle (and its `finally` remove it), even if `perform` throws at once.
    flight = Promise.resolve().then(async (): Promise<UpstreamRefreshOutcome> => {
      try {
        const outcome = await perform(refresh);
        if (outcome.kind === "ok") remember(key, outcome.pair, Date.now());
        return outcome;
      } catch (error) {
        return { kind: "unavailable", status: null, error };
      } finally {
        current.inflight.delete(key);
      }
    });
    current.inflight.set(key, flight);
  }

  const outcome = await flight;
  if (outcome.kind === "ok") return { kind: "ok", pair: { ...outcome.pair } };
  if (outcome.kind === "rejected" && current.tombstones.has(key)) {
    return { kind: "superseded" };
  }
  return outcome;
}

/** Test hook: forget every in-flight, cached and tombstoned refresh. */
export function resetRefreshCoordinatorForTests(): void {
  const current = state();
  current.inflight.clear();
  current.results.clear();
  current.tombstones.clear();
}

/** Test hook: sizes of the internal maps, to assert they stay bounded. */
export function refreshCoordinatorSizesForTests(): {
  inflight: number;
  results: number;
  tombstones: number;
} {
  const current = state();
  return {
    inflight: current.inflight.size,
    results: current.results.size,
    tombstones: current.tombstones.size,
  };
}
