import { describe, expect, it } from "vitest";
import {
  AR_LOCALE_TAG,
  EN_LOCALE_TAG,
  formatDate,
  formatNumber,
  localeTagFor
} from "@/lib/i18n/formats";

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

describe("formatNumber", () => {
  it("groups thousands with Latin digits in both locales", () => {
    expect(formatNumber(1234, "ar")).toBe("1,234");
    expect(formatNumber(1234, "en")).toBe("1,234");
  });

  it("honours fraction options", () => {
    expect(formatNumber(4.5, "en", { maximumFractionDigits: 2 })).toBe("4.5");
    expect(formatNumber(4.5, "ar", { maximumFractionDigits: 0 })).toBe("5");
  });
});

describe("formatDate", () => {
  const instant = "2026-03-05T08:30:00Z";

  it("formats a date in the requested locale with Latin digits", () => {
    const ar = formatDate(instant, "ar", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
    const en = formatDate(instant, "en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
    expect(en).toBe("Mar 5, 2026, 8:30 AM");
    expect(ar).not.toBeNull();
    expect(ar).not.toBe(en);
    expect(ar).toMatch(/[0-9]/);
  });

  it("returns null for an unparseable value instead of showing Invalid Date", () => {
    expect(formatDate("not-a-date", "en")).toBeNull();
  });

  it("accepts Date instances and numeric timestamps", () => {
    const date = new Date(Date.UTC(2026, 0, 2, 12, 0));
    expect(formatDate(date, "en", { dateStyle: "medium", timeZone: "UTC" })).toBe("Jan 2, 2026");
    expect(formatDate(date.getTime(), "en", { dateStyle: "medium", timeZone: "UTC" })).toBe("Jan 2, 2026");
  });
});
