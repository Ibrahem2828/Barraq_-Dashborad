import { describe, expect, it } from "vitest";
import { parseRoleCodes } from "@/lib/auth/roles";

describe("parseRoleCodes", () => {
  it("splits on Latin and Arabic commas and trims each code", () => {
    expect(parseRoleCodes("admin, teacher")).toEqual(["admin", "teacher"]);
    expect(parseRoleCodes("admin، teacher")).toEqual(["admin", "teacher"]);
    expect(parseRoleCodes("admin,teacher،supervisor")).toEqual(["admin", "teacher", "supervisor"]);
  });

  it("drops empty segments and extra whitespace", () => {
    expect(parseRoleCodes("  admin ,, ،  ")).toEqual(["admin"]);
    expect(parseRoleCodes(" ")).toEqual([]);
    expect(parseRoleCodes("")).toEqual([]);
    expect(parseRoleCodes(",،")).toEqual([]);
  });

  it("keeps underscored role codes intact", () => {
    expect(parseRoleCodes("school_admin , support_agent")).toEqual(["school_admin", "support_agent"]);
  });
});
