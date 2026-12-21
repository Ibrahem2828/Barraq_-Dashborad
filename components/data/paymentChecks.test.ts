import { expect, test } from "vitest";
import { matches, previewURL } from "./paymentChecks";

test("statement comparison uses exact quoted units", () => {
  const quote = { amount: "12.30", currency: "TST", reference: "AB123" };
  expect(matches(quote,"ab-123","12.30","TST")).toBe(true);
  for (const [ref,amount,unit] of [["AB124","12.30","TST"],["AB123","12.3","TST"],["AB123","12.30","USD"],
      ["AB123","12.30e0","TST"],["AB123","12.31","TST"]]) {
    expect(matches(quote,ref,amount,unit)).toBe(false);
  }
});
test("reject remote, malformed and oversized previews", () => {
  for (const ref of ["", "https://example.invalid", "data:image/svg+xml", "/9j/<>==", "/9j/"+"a".repeat(7000001)]) {
    expect(() => previewURL(ref)).toThrow();
  }
  expect(previewURL("/9j/AAAA")).toBe("data:image/jpeg;base64,/9j/AAAA");
});
