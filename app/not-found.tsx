import Link from "next/link";
import { headers } from "next/headers";

import { LOCALE_HEADER } from "@/lib/auth/cookies";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { normalizeLocale } from "@/lib/i18n/locale";

export default async function NotFound() {
  // "Back to the dashboard" has to mean the reader's dashboard. Hardcoding
  // /ar sent an English session to an Arabic page from its own 404.
  const locale = normalizeLocale((await headers()).get(LOCALE_HEADER));
  const copy = getDictionary(locale);

  return (
    <main className="standalone-state">
      <div className="standalone-state__code">404</div>
      <h1>{copy.notFoundTitle}</h1>
      <p>{copy.notFoundBody}</p>
      <Link className="button button--primary button--md" href={`/${locale}`}>
        {copy.notFoundBack}
      </Link>
    </main>
  );
}
