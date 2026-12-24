import { describe, expect, it } from "vitest";
import { buildInitialValues, formSeedKey } from "@/lib/ui/form-seed";

describe("buildInitialValues", () => {
  const fields = [
    { key: "title" },
    { key: "count", type: "number" },
    { key: "active", type: "checkbox" },
    { key: "file", type: "file" },
    { key: "note", type: "textarea" }
  ];

  it("blanks every field by type when no seed is supplied", () => {
    expect(buildInitialValues(fields)).toEqual({
      title: "",
      count: "",
      active: false,
      file: null,
      note: ""
    });
  });

  it("keeps supplied seeds including falsy values like 0 and empty strings", () => {
    expect(
      buildInitialValues(fields, {
        title: "Algebra",
        count: 0,
        active: true,
        file: null,
        note: ""
      })
    ).toEqual({
      title: "Algebra",
      count: 0,
      active: true,
      file: null,
      note: ""
    });
  });

  it("ignores values that do not belong to a field", () => {
    expect(buildInitialValues([{ key: "title" }], { title: "x", extra: "y" })).toEqual({ title: "x" });
  });
});

describe("formSeedKey", () => {
  it("pins identity to the record key when one is supplied", () => {
    const a = formSeedKey("org-1", { title: "Old" });
    const b = formSeedKey("org-1", { title: "Refetched" });
    expect(a).toBe(b);
    expect(formSeedKey("org-2", { title: "Old" })).not.toBe(a);
  });

  it("compares seed content structurally when no record key is supplied", () => {
    expect(formSeedKey(undefined, { a: "1", b: 2 })).toBe(formSeedKey(undefined, { b: 2, a: "1" }));
    expect(formSeedKey(undefined, { a: "1" })).not.toBe(formSeedKey(undefined, { a: "2" }));
    expect(formSeedKey(undefined, { a: 1 })).not.toBe(formSeedKey(undefined, { a: "1" }));
    expect(formSeedKey(undefined, { a: true })).not.toBe(formSeedKey(undefined, { a: "true" }));
    expect(formSeedKey(undefined, { a: null })).not.toBe(formSeedKey(undefined, {}));
  });

  it("uses a single blank identity when there are no initial values", () => {
    expect(formSeedKey(undefined, undefined)).toBe("blank");
    expect(formSeedKey(null, undefined)).toBe("blank");
    expect(formSeedKey("", undefined)).toBe("blank");
  });
});
