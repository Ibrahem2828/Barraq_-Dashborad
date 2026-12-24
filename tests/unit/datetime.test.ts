import { describe, expect, it } from "vitest";
import { toIso, toLocalInput } from "@/lib/ui/datetime";

describe("toLocalInput", () => {
  it("returns an empty string for missing values", () => {
    expect(toLocalInput(undefined)).toBe("");
    expect(toLocalInput(null)).toBe("");
    expect(toLocalInput("")).toBe("");
  });

  it("returns an empty string for an unparseable date", () => {
    expect(toLocalInput("not-a-date")).toBe("");
  });

  it("formats a valid instant as a zero-padded local datetime-local value", () => {
    const local = new Date(2026, 0, 5, 9, 7, 30);
    expect(toLocalInput(local.toISOString())).toBe("2026-01-05T09:07");
  });

  it("pads month, day, hour and minute with leading zeros", () => {
    const local = new Date(2026, 10, 23, 4, 5, 0);
    expect(toLocalInput(local.toISOString())).toBe("2026-11-23T04:05");
  });
});

describe("toIso", () => {
  it("converts a datetime-local value to an ISO instant", () => {
    const local = "2026-01-05T09:07";
    expect(toIso(local)).toBe(new Date(local).toISOString());
  });

  it("round-trips through toLocalInput", () => {
    const local = "2026-06-15T18:45";
    expect(toLocalInput(toIso(local))).toBe(local);
  });
});
