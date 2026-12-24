import { describe, expect, it } from "vitest";
import { unwrapList } from "@/lib/api/normalize";

describe("unwrapList", () => {
  it("returns a bare array as-is", () => {
    const rows = [{ id: 1 }, { id: 2 }];
    expect(unwrapList(rows)).toBe(rows);
  });

  it("returns the results array of a paginated payload", () => {
    const rows = [{ public_id: "a" }];
    const page = { count: 9, next: null, previous: null, results: rows };
    expect(unwrapList(page)).toBe(rows);
  });

  it("returns an empty array for missing, empty or malformed payloads", () => {
    expect(unwrapList(undefined)).toEqual([]);
    expect(unwrapList(null)).toEqual([]);
    expect(unwrapList({})).toEqual([]);
    expect(unwrapList({ results: undefined })).toEqual([]);
    expect(unwrapList({ results: "not-an-array" })).toEqual([]);
    expect(unwrapList("payload")).toEqual([]);
    expect(unwrapList(42)).toEqual([]);
  });
});
