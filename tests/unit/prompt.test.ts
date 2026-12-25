import { describe, expect, it } from "vitest";
import { normalizePromptValue } from "@/lib/ui/prompt";

describe("normalizePromptValue", () => {
  it("trims the submitted value", () => {
    expect(normalizePromptValue("  golden  ")).toEqual({ ok: true, value: "golden" });
  });

  it("rejects an empty or whitespace-only value when required", () => {
    expect(normalizePromptValue("")).toEqual({ ok: false, error: "required" });
    expect(normalizePromptValue("   ")).toEqual({ ok: false, error: "required" });
    expect(normalizePromptValue("   ", true)).toEqual({ ok: false, error: "required" });
  });

  it("accepts an empty value only when the field is optional", () => {
    expect(normalizePromptValue("", false)).toEqual({ ok: true, value: "" });
    expect(normalizePromptValue("  note ", false)).toEqual({ ok: true, value: "note" });
  });
});
