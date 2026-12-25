import { describe, expect, it } from "vitest";
import { formatValue, inferDetailType, valueAt } from "@/lib/ui/format-value";

const dictionary = { yes: "نعم", no: "لا" };

describe("valueAt", () => {
  it("reads flat keys", () => {
    expect(valueAt({ id: 7, title: "x" }, "title")).toBe("x");
  });

  it("reads dotted nested keys", () => {
    expect(valueAt({ user: { email: "a@b.test", profile: { rank: 2 } } }, "user.profile.rank")).toBe(2);
  });

  it("returns undefined when an intermediate value is missing or not an object", () => {
    expect(valueAt({ user: null }, "user.email")).toBeUndefined();
    expect(valueAt({ user: "plain" }, "user.email")).toBeUndefined();
    expect(valueAt({}, "missing")).toBeUndefined();
  });
});

describe("inferDetailType", () => {
  it("treats objects and arrays as json", () => {
    expect(inferDetailType("metadata", { a: 1 })).toBe("json");
    expect(inferDetailType("roles", ["admin"])).toBe("json");
  });

  it("recognises date keys by name", () => {
    expect(inferDetailType("created_at", "2026-01-01T00:00:00Z")).toBe("date");
    expect(inferDetailType("expiry_date", "2026-01-01")).toBe("date");
    expect(inferDetailType("date", "2026-01-01")).toBe("date");
  });

  it("recognises status and falls back to text", () => {
    expect(inferDetailType("status", "active")).toBe("status");
    expect(inferDetailType("title", "Hello")).toBe("text");
  });
});

describe("formatValue", () => {
  it("renders empty values as the empty marker regardless of type", () => {
    for (const value of [null, undefined, ""]) {
      expect(formatValue(value, "text", dictionary, "ar")).toEqual({ kind: "empty" });
      expect(formatValue(value, "date", dictionary, "en")).toEqual({ kind: "empty" });
    }
  });

  it("passes status values through to the badge descriptor", () => {
    expect(formatValue("active", "status", dictionary, "en")).toEqual({ kind: "status", value: "active" });
  });

  it("formats dates with the active locale and keeps unparseable text", () => {
    const formatted = formatValue("2026-03-05T08:30:00Z", "date", dictionary, "en");
    expect(formatted.kind).toBe("date");
    if (formatted.kind === "date") {
      expect(formatted.text).toContain("2026");
      expect(formatted.text).not.toContain("Invalid");
    }
    expect(formatValue("not-a-date", "date", dictionary, "ar")).toEqual({ kind: "date", text: "not-a-date" });
  });

  it("formats numbers with locale grouping and Latin digits", () => {
    expect(formatValue(1234567, "number", dictionary, "ar")).toEqual({ kind: "number", text: "1,234,567" });
    expect(formatValue("2500", "number", dictionary, "en")).toEqual({ kind: "number", text: "2,500" });
  });

  it("builds the user-cell descriptor from name/email with the same fallbacks", () => {
    expect(formatValue({ full_name: "سارة", email: "s@example.test" }, "user", dictionary, "ar")).toEqual({
      kind: "user",
      initial: "س",
      name: "سارة",
      email: "s@example.test"
    });
    expect(formatValue({ email: "only@example.test" }, "user", dictionary, "en")).toEqual({
      kind: "user",
      initial: "o",
      name: "—",
      email: "only@example.test"
    });
    expect(formatValue({}, "user", dictionary, "en")).toEqual({
      kind: "user",
      initial: "?",
      name: "—",
      email: ""
    });
  });

  it("serialises json columns", () => {
    expect(formatValue({ a: 1 }, "json", dictionary, "en")).toEqual({ kind: "json", text: '{"a":1}' });
  });

  it("uses dictionary words for booleans", () => {
    expect(formatValue(true, "text", dictionary, "ar")).toEqual({ kind: "text", text: "نعم" });
    expect(formatValue(false, undefined, dictionary, "en")).toEqual({ kind: "text", text: "لا" });
  });

  it("joins arrays with the locale separator", () => {
    expect(formatValue(["a", "b"], "text", dictionary, "ar")).toEqual({ kind: "text", text: "a، b" });
    expect(formatValue(["a", "b"], "text", dictionary, "en")).toEqual({ kind: "text", text: "a, b" });
  });

  it("falls back to json for untyped objects and text for scalars", () => {
    expect(formatValue({ k: true }, undefined, dictionary, "en")).toEqual({ kind: "text", text: '{"k":true}' });
    expect(formatValue(42, undefined, dictionary, "en")).toEqual({ kind: "text", text: "42" });
    expect(formatValue("plain", "text", dictionary, "en")).toEqual({ kind: "text", text: "plain" });
  });

  it("renders a user object only when the column is typed user", () => {
    expect(formatValue({ full_name: "A" }, "text", dictionary, "en")).toEqual({
      kind: "text",
      text: '{"full_name":"A"}'
    });
  });
});
