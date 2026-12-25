"use client";

import { useEffect, useState } from "react";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { currentLocale } from "@/lib/i18n/locale";
import type { Locale } from "@/types/api";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Global error replaces the root layout, so there is no provider or route
  // param to read: start with the default Arabic document and switch to the
  // reader's locale once mounted.
  const [locale, setLocale] = useState<Locale>("ar");
  useEffect(() => {
    setLocale(currentLocale());
  }, []);
  const dictionary = getDictionary(locale);
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f6f7fb", color: "#101936" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <section>
            <strong style={{ display: "block", fontSize: 72, color: "#7b2ee8", opacity: 0.25 }}>!</strong>
            <h1>{dictionary.fatalTitle}</h1>
            <p>{dictionary.fatalBody}</p>
            <button type="button" onClick={reset} style={{ border: 0, borderRadius: 12, padding: "12px 20px", background: "#7b2ee8", color: "white", cursor: "pointer" }}>
              {dictionary.retry}
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
