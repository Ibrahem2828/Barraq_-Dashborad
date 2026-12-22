/**
 * The pure half of the token-settings panel: turning what an admin typed into
 * what the API accepts, and saying what is wrong with it before a request is
 * sent. Kept out of the component so the rules are testable without a DOM.
 */

export type TokenPackage = {
  code: string;
  name_ar: string;
  name_en: string;
  amount: string;
  currency: string;
  tokens: number;
  features_ar: string[];
  features_en: string[];
  featured: boolean;
  position: number;
  active: boolean;
  updated?: string;
  updated_by_email?: string | null;
};

export type TokenPolicy = {
  welcome_tokens: number;
  max_job_tokens: number;
  payment_link: string;
  payment_instructions: string;
  updated?: string;
  updated_by_email?: string | null;
};

/** What the form holds: everything as the text the admin sees. */
export type PackageDraft = {
  name_ar: string;
  name_en: string;
  amount: string;
  currency: string;
  tokens: string;
  features_ar: string;
  features_en: string;
  featured: boolean;
  active: boolean;
};

export type PolicyDraft = {
  welcome_tokens: string;
  max_job_tokens: string;
  payment_link: string;
  payment_instructions: string;
};

export const MAX_FEATURES = 8;
const MAX_TOKENS = 10 ** 10;

export function packageDraft(pkg: TokenPackage): PackageDraft {
  return {
    name_ar: pkg.name_ar,
    name_en: pkg.name_en,
    amount: pkg.amount,
    currency: pkg.currency,
    tokens: String(pkg.tokens),
    features_ar: pkg.features_ar.join("\n"),
    features_en: pkg.features_en.join("\n"),
    featured: pkg.featured,
    active: pkg.active,
  };
}

export function policyDraft(policy: TokenPolicy): PolicyDraft {
  return {
    welcome_tokens: String(policy.welcome_tokens),
    max_job_tokens: String(policy.max_job_tokens),
    payment_link: policy.payment_link,
    payment_instructions: policy.payment_instructions,
  };
}

/** One bullet per non-empty line, trimmed. */
export function lines(text: string): string[] {
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Digits only, no sign, no decimals, within the ceiling the backend enforces. */
export function wholeNumber(text: string, max: number): number | null {
  const value = text.trim();
  if (!/^\d{1,16}$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= max ? parsed : null;
}

/** A positive price with at most two decimals, normalised to exactly two. */
export function price(text: string): string | null {
  const value = text.trim().replace(/,/gu, ".");
  if (!/^\d{1,14}(\.\d{1,2})?$/u.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed.toFixed(2) : null;
}

export type PackageProblem =
  | "name"
  | "amount"
  | "currency"
  | "tokens"
  | "needsTokens"
  | "features";

export function packageProblem(draft: PackageDraft): PackageProblem | null {
  if (!draft.name_ar.trim() || !draft.name_en.trim()) return "name";
  if (price(draft.amount) === null) return "amount";
  if (!/^[A-Z]{3}$/u.test(draft.currency)) return "currency";
  const tokens = wholeNumber(draft.tokens, MAX_TOKENS);
  if (tokens === null) return "tokens";
  // The backend refuses this too; saying so here saves a round trip and, more
  // to the point, a card that looks switched on and is not.
  if (draft.active && tokens === 0) return "needsTokens";
  if (lines(draft.features_ar).length > MAX_FEATURES || lines(draft.features_en).length > MAX_FEATURES) {
    return "features";
  }
  return null;
}

export function packageBody(draft: PackageDraft) {
  return {
    name_ar: draft.name_ar.trim(),
    name_en: draft.name_en.trim(),
    amount: price(draft.amount),
    currency: draft.currency,
    tokens: wholeNumber(draft.tokens, MAX_TOKENS),
    features_ar: lines(draft.features_ar),
    features_en: lines(draft.features_en),
    featured: draft.featured,
    active: draft.active,
  };
}

export type PolicyProblem = "welcome" | "ceiling" | "link" | "instructions";

export function policyProblem(draft: PolicyDraft): PolicyProblem | null {
  if (wholeNumber(draft.welcome_tokens, 10 ** 15) === null) return "welcome";
  const ceiling = wholeNumber(draft.max_job_tokens, 10 ** 8);
  if (ceiling === null || ceiling < 1) return "ceiling";
  const link = draft.payment_link.trim();
  if (link && !/^https?:\/\/\S+$/iu.test(link)) return "link";
  if (draft.payment_instructions.length > 600) return "instructions";
  return null;
}

export function policyBody(draft: PolicyDraft) {
  return {
    welcome_tokens: wholeNumber(draft.welcome_tokens, 10 ** 15),
    max_job_tokens: wholeNumber(draft.max_job_tokens, 10 ** 8),
    payment_link: draft.payment_link.trim(),
    payment_instructions: draft.payment_instructions.trim(),
  };
}
