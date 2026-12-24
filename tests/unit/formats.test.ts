import { describe, expect, it } from "vitest";
import { AR_LOCALE_TAG, EN_LOCALE_TAG, localeTagFor } from "@/lib/i18n/formats";

describe("localeTagFor", () => {
  it("pins Arabic formatting to Latin digits while keeping the Arabic locale", () => {
    expect(localeTagFor("ar")).toBe(AR_LOCALE_TAG);
    expect((1234).toLocaleString(localeTagFor("ar"))).toBe("1,234");
  });

  it("uses the English locale for English", () => {
    expect(localeTagFor("en")).toBe(EN_LOCALE_TAG);
    expect((1234).toLocaleString(localeTagFor("en"))).toBe("1,234");
  });
});
