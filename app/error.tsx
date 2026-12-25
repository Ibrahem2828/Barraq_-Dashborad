"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { currentLocale } from "@/lib/i18n/locale";
import type { Locale } from "@/types/api";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // This boundary sits above the locale providers, so resolve the reader's
  // locale after mount (the middleware-maintained cookie) instead of reading
  // a React context that is not mounted here.
  const [locale, setLocale] = useState<Locale>("ar");
  useEffect(() => {
    setLocale(currentLocale());
  }, []);
  useEffect(() => {
    console.error(error);
  }, [error]);
  const dictionary = getDictionary(locale);
  return (
    <main className="standalone-state">
      <div className="standalone-state__code">!</div>
      <h1>{dictionary.errorTitle}</h1>
      <p>{dictionary.errorBody}</p>
      <Button onClick={reset}>{dictionary.retry}</Button>
    </main>
  );
}
