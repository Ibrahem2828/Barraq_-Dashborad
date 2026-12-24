import { describe, expect, it } from "vitest";
import { CHARACTER_NAMES, characterLabel } from "@/lib/ai/characters";

describe("characterLabel", () => {
  it("maps every product character id to its Arabic display name", () => {
    expect(characterLabel("fahes")).toBe("فاحص");
    expect(characterLabel("khota")).toBe("خُطى");
    expect(characterLabel("rasheed")).toBe("رشيد");
    expect(characterLabel("kholasa")).toBe("خُلاصة");
    expect(characterLabel("sada")).toBe("صدى");
    expect(Object.keys(CHARACTER_NAMES)).toEqual(["fahes", "khota", "rasheed", "kholasa", "sada"]);
  });

  it("keeps an unknown non-empty id as the fallback label", () => {
    expect(characterLabel("unknown")).toBe("unknown");
  });

  it("returns a blank string for missing or empty ids by default", () => {
    expect(characterLabel("")).toBe("");
    expect(characterLabel(null)).toBe("");
    expect(characterLabel(undefined)).toBe("");
  });

  it("uses the caller's placeholder for missing or empty ids", () => {
    expect(characterLabel("", "—")).toBe("—");
    expect(characterLabel(null, "—")).toBe("—");
    expect(characterLabel("fahes", "—")).toBe("فاحص");
    expect(characterLabel("unknown", "—")).toBe("unknown");
  });
});
