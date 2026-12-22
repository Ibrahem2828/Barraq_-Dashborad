import { describe, expect, it } from "vitest";
import {
  lines,
  packageBody,
  packageDraft,
  packageProblem,
  policyBody,
  policyProblem,
  price,
  wholeNumber,
  type PackageDraft,
  type TokenPackage,
} from "./tokenForms";

const pkg: TokenPackage = {
  code: "plus",
  name_ar: "بلس",
  name_en: "Plus",
  amount: "750.00",
  currency: "SYP",
  tokens: 250000,
  features_ar: ["أ", "ب"],
  features_en: ["a", "b"],
  featured: true,
  position: 1,
  active: true,
};
const draft = (over: Partial<PackageDraft> = {}): PackageDraft => ({ ...packageDraft(pkg), ...over });

describe("number parsing", () => {
  it("accepts whole numbers only, within the ceiling", () => {
    expect(wholeNumber("250000", 10 ** 10)).toBe(250000);
    expect(wholeNumber(" 7 ", 10)).toBe(7);
    for (const bad of ["", "-1", "1.5", "1e3", "abc", "11"]) expect(wholeNumber(bad, 10)).toBeNull();
  });

  it("normalises a price to two decimals and refuses zero, negatives and three decimals", () => {
    expect(price("500")).toBe("500.00");
    expect(price("750,5")).toBe("750.50");
    expect(price("1000.00")).toBe("1000.00");
    for (const bad of ["0", "0.00", "-5", "1.234", "", "x"]) expect(price(bad)).toBeNull();
  });

  it("turns a textarea into trimmed non-empty lines", () => {
    expect(lines(" a \r\n\n b\n")).toEqual(["a", "b"]);
  });
});

describe("package form", () => {
  it("round-trips a saved card into the body the API takes", () => {
    expect(packageProblem(draft())).toBeNull();
    expect(packageBody(draft())).toMatchObject({
      amount: "750.00",
      tokens: 250000,
      features_ar: ["أ", "ب"],
      featured: true,
      active: true,
    });
  });

  it("names the first thing wrong", () => {
    expect(packageProblem(draft({ name_en: " " }))).toBe("name");
    expect(packageProblem(draft({ amount: "0" }))).toBe("amount");
    expect(packageProblem(draft({ currency: "sy" }))).toBe("currency");
    expect(packageProblem(draft({ tokens: "-3" }))).toBe("tokens");
    expect(packageProblem(draft({ features_en: "1\n2\n3\n4\n5\n6\n7\n8\n9" }))).toBe("features");
  });

  it("will not switch on a card that grants nothing, but will save it switched off", () => {
    expect(packageProblem(draft({ tokens: "0", active: true }))).toBe("needsTokens");
    expect(packageProblem(draft({ tokens: "0", active: false }))).toBeNull();
  });
});

describe("policy form", () => {
  const base = { welcome_tokens: "45000", max_job_tokens: "60000", payment_link: "", payment_instructions: "" };

  it("accepts a web address or nothing as the payment link, and nothing else", () => {
    expect(policyProblem({ ...base, payment_link: "https://pay.example.test/a" })).toBeNull();
    expect(policyProblem(base)).toBeNull();
    for (const bad of ["javascript:alert(1)", "ftp://x", "pay.example.test", "https://a b"]) {
      expect(policyProblem({ ...base, payment_link: bad })).toBe("link");
    }
  });

  it("keeps the per-job ceiling between 1 and 10^8 and lets the welcome grant be zero", () => {
    expect(policyProblem({ ...base, welcome_tokens: "0" })).toBeNull();
    expect(policyProblem({ ...base, max_job_tokens: "0" })).toBe("ceiling");
    expect(policyProblem({ ...base, max_job_tokens: "100000001" })).toBe("ceiling");
    expect(policyBody({ ...base, payment_link: " https://x.test " }).payment_link).toBe("https://x.test");
  });
});
