import { afterEach, describe, expect, it, vi } from "vitest";
import { currentDictionary, currentLocale, localeFromPathname, normalizeLocale } from "@/lib/i18n/locale";

describe("normalizeLocale", () => {
  it("accepts only en and falls back to ar", () => {
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("ar")).toBe("ar");
    expect(normalizeLocale("fr")).toBe("ar");
    expect(normalizeLocale(null)).toBe("ar");
    expect(normalizeLocale(undefined)).toBe("ar");
  });
});

describe("localeFromPathname", () => {
  it("recognises the /en segment only at the start", () => {
    expect(localeFromPathname("/en")).toBe("en");
    expect(localeFromPathname("/en/users/3")).toBe("en");
    expect(localeFromPathname("/ar/users")).toBe("ar");
    expect(localeFromPathname("/english")).toBe("ar");
    expect(localeFromPathname("/ar/en")).toBe("ar");
    expect(localeFromPathname(null)).toBe("ar");
  });
});

describe("currentLocale / currentDictionary", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to Arabic without a document (SSR and node tests)", () => {
    expect(currentLocale()).toBe("ar");
    expect(currentDictionary().confirm).toBe("تأكيد");
  });

  it("prefers the baraq_locale cookie", () => {
    vi.stubGlobal("document", { cookie: "a=1; baraq_locale=en; b=2", documentElement: { lang: "ar" } });
    expect(currentLocale()).toBe("en");
    expect(currentDictionary().confirm).toBe("Confirm");
  });

  it("uses the document language, then the pathname", () => {
    vi.stubGlobal("document", { cookie: "", documentElement: { lang: "en" } });
    expect(currentLocale()).toBe("en");

    vi.stubGlobal("window", { location: { pathname: "/en/users" } });
    vi.stubGlobal("document", { cookie: "", documentElement: { lang: "" } });
    expect(currentLocale()).toBe("en");
  });
});
