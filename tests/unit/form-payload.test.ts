import { describe, expect, it } from "vitest";
import { valuesToPayload } from "@/lib/ui/form-payload";
import type { FormField } from "@/components/data/ResourceFormModal";

const fields: FormField[] = [
  { key: "name", label: "Name", required: true },
  { key: "nickname", label: "Nickname" },
  { key: "seats", label: "Seats", type: "number" },
  { key: "limit", label: "Limit", type: "number", required: true },
  { key: "active", label: "Active", type: "checkbox" },
  { key: "avatar", label: "Avatar", type: "file" }
];

describe("valuesToPayload", () => {
  it("trims text fields, drops empty optional text and keeps required text", () => {
    expect(valuesToPayload({ name: "  Org  ", nickname: "   ", seats: " 12 ", limit: "", active: true }, fields)).toEqual({
      name: "Org",
      seats: 12,
      limit: null,
      active: true
    });
  });

  it("coerces numbers, treats missing required numbers as null and skips optional empty ones", () => {
    expect(valuesToPayload({ name: "A", seats: "", limit: "5" }, fields)).toEqual({
      name: "A",
      limit: 5,
      active: false
    });
  });

  it("always sends checkboxes as booleans", () => {
    expect(valuesToPayload({ name: "A", active: "", limit: "1" }, fields)).toEqual({
      name: "A",
      active: false,
      limit: 1
    });
  });

  it("includes files only when a File was chosen", () => {
    const file = new File(["x"], "logo.png", { type: "image/png" });
    const withFile = valuesToPayload({ name: "A", limit: "1", avatar: file }, fields);
    expect(withFile.avatar).toBe(file);
    expect(valuesToPayload({ name: "A", limit: "1", avatar: null }, fields)).not.toHaveProperty("avatar");
  });
});
