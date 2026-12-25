"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAdmin } from "@/components/providers/AdminProvider";
import { canMutatePlatform } from "@/lib/auth/overview-scope";
import { endpoints } from "@/lib/api/endpoints";
import { api } from "@/lib/api/client";
import { useDictionary } from "@/lib/i18n/useDictionary";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import {
  packageBody,
  packageDraft,
  packageProblem,
  policyBody,
  policyDraft,
  policyProblem,
  type PackageDraft,
  type PackageProblem,
  type PolicyDraft,
  type PolicyProblem,
  type TokenPackage,
  type TokenPolicy,
} from "./tokenForms";

/**
 * Where a super admin sets what a student can buy and where they pay.
 *
 * Three cards, never more or fewer: the rows are created by the backend and
 * only edited here. A card stays off, and is not shown to students, until it
 * has a token count. The backend decides every rule again; the checks here
 * only save a round trip and keep a switched-on card from looking live when
 * it is not.
 */
export function TokenSettings() {
  const { admin } = useAdmin();
  if (!admin || !canMutatePlatform(admin, "tokens.configure")) return null;
  return <Panel key={admin.id} />;
}

function Panel() {
  const dictionary = useDictionary();
  const [packages, setPackages] = useState<TokenPackage[]>();
  const [policy, setPolicy] = useState<TokenPolicy>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [cards, rules] = await Promise.all([
        api.get<TokenPackage[]>(endpoints.admin.tokenPackages),
        api.get<TokenPolicy>(endpoints.admin.tokenPolicy),
      ]);
      if (!Array.isArray(cards.data) || typeof rules.data?.max_job_tokens !== "number") throw Error("Shape");
      setPackages(cards.data);
      setPolicy(rules.data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="panel">
      <h2>{dictionary.tokenSectionTitle}</h2>
      <p>{dictionary.tokenSectionDesc}</p>
      {failed && (
        <p role="alert">
          {dictionary.tokenLoadFailed}{" "}
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            {dictionary.tokenRetry}
          </Button>
        </p>
      )}
      {!packages && !failed && <p role="status">{dictionary.tokenLoading}</p>}
      {policy && <PolicyForm key={policy.updated ?? "policy"} policy={policy} dictionary={dictionary} onSaved={setPolicy} />}
      {packages?.map((pkg) => (
        <PackageForm
          key={pkg.code + (pkg.updated ?? "")}
          pkg={pkg}
          dictionary={dictionary}
          onSaved={(next) =>
            // One ribbon only: the server moves it, so mirror that here.
            setPackages((all) =>
              all?.map((p) => (p.code === next.code ? next : next.featured ? { ...p, featured: false } : p)),
            )
          }
        />
      ))}
    </Card>
  );
}

const packageProblems: Record<PackageProblem, keyof Dictionary> = {
  name: "tokenProblemName",
  amount: "tokenProblemAmount",
  currency: "tokenProblemCurrency",
  tokens: "tokenProblemTokens",
  needsTokens: "tokenProblemNeedsTokens",
  features: "tokenProblemFeatures",
};

const policyProblems: Record<PolicyProblem, keyof Dictionary> = {
  welcome: "tokenProblemWelcome",
  ceiling: "tokenProblemCeiling",
  link: "tokenProblemLink",
  instructions: "tokenProblemInstructions",
};

function useSave<T>(dictionary: Dictionary, send: () => Promise<T>, done: (value: T) => void) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const run = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      done(await send());
      setMessage(dictionary.tokenSaved);
    } catch {
      setMessage(dictionary.tokenSaveFailed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, message, run };
}

function PolicyForm({
  policy,
  dictionary,
  onSaved,
}: {
  policy: TokenPolicy;
  dictionary: Dictionary;
  onSaved: (p: TokenPolicy) => void;
}) {
  const [draft, setDraft] = useState<PolicyDraft>(policyDraft(policy));
  const set = (patch: Partial<PolicyDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const problem = policyProblem(draft);
  const { busy, message, run } = useSave(
    dictionary,
    async () => (await api.patch<TokenPolicy>(endpoints.admin.tokenPolicy, policyBody(draft))).data,
    onSaved,
  );
  return (
    <fieldset className="panel" disabled={busy}>
      <legend>{dictionary.tokenPolicyLegend}</legend>
      <Field
        label={dictionary.tokenPaymentLink}
        hint={dictionary.tokenPaymentLinkHint}
      >
        {(props) => (
          <input {...props} dir="ltr" value={draft.payment_link} onChange={(e) => set({ payment_link: e.target.value })} />
        )}
      </Field>
      <Field label={dictionary.tokenPaymentSteps}>
        {(props) => (
          <textarea
            {...props}
            rows={3}
            maxLength={600}
            value={draft.payment_instructions}
            onChange={(e) => set({ payment_instructions: e.target.value })}
          />
        )}
      </Field>
      <Field label={dictionary.tokenWelcomeGrant}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.welcome_tokens} onChange={(e) => set({ welcome_tokens: e.target.value })} />
        )}
      </Field>
      <Field
        label={dictionary.tokenJobCeiling}
        hint={dictionary.tokenJobCeilingHint}
      >
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.max_job_tokens} onChange={(e) => set({ max_job_tokens: e.target.value })} />
        )}
      </Field>
      {problem && <p role="alert">{dictionary[policyProblems[problem]]}</p>}
      <div className="toolbar">
        <Button disabled={busy || !!problem} onClick={() => void run()}>
          {dictionary.tokenSave}
        </Button>
        <span role="status">{message}</span>
      </div>
    </fieldset>
  );
}

function PackageForm({
  pkg,
  dictionary,
  onSaved,
}: {
  pkg: TokenPackage;
  dictionary: Dictionary;
  onSaved: (p: TokenPackage) => void;
}) {
  const [draft, setDraft] = useState<PackageDraft>(packageDraft(pkg));
  const set = (patch: Partial<PackageDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const problem = packageProblem(draft);
  const { busy, message, run } = useSave(
    dictionary,
    async () =>
      (await api.patch<TokenPackage>(endpoints.admin.tokenPackages + encodeURIComponent(pkg.code) + "/", packageBody(draft)))
        .data,
    onSaved,
  );
  const offered = pkg.active && pkg.tokens > 0;
  return (
    <fieldset className="panel" disabled={busy}>
      <legend>
        <bdi>{pkg.code}</bdi>{" "}
        <Badge
          value={offered ? "completed" : "queued"}
          label={offered ? dictionary.tokenOnSaleBadge : dictionary.tokenHiddenBadge}
        />
      </legend>
      <Field label={dictionary.tokenNameAr}>
        {(props) => <input {...props} value={draft.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />}
      </Field>
      <Field label={dictionary.tokenNameEn}>
        {(props) => <input {...props} dir="ltr" value={draft.name_en} onChange={(e) => set({ name_en: e.target.value })} />}
      </Field>
      <Field label={dictionary.tokenPrice}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />
        )}
      </Field>
      <Field label={dictionary.tokenCurrencyCode} hint={dictionary.tokenCurrencyHint}>
        {(props) => (
          <input {...props} dir="ltr" maxLength={3} value={draft.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
        )}
      </Field>
      <Field label={dictionary.tokenCount}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.tokens} onChange={(e) => set({ tokens: e.target.value })} />
        )}
      </Field>
      <Field label={dictionary.tokenFeaturesAr}>
        {(props) => <textarea {...props} rows={3} value={draft.features_ar} onChange={(e) => set({ features_ar: e.target.value })} />}
      </Field>
      <Field label={dictionary.tokenFeaturesEn}>
        {(props) => (
          <textarea {...props} dir="ltr" rows={3} value={draft.features_en} onChange={(e) => set({ features_en: e.target.value })} />
        )}
      </Field>
      <label>
        <input type="checkbox" checked={draft.featured} onChange={(e) => set({ featured: e.target.checked })} />{" "}
        {dictionary.tokenFeatured}
      </label>
      <label>
        <input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />{" "}
        {dictionary.tokenOnSaleToggle}
      </label>
      {problem && <p role="alert">{dictionary[packageProblems[problem]]}</p>}
      <div className="toolbar">
        <Button disabled={busy || !!problem} onClick={() => void run()}>
          {dictionary.tokenSaveCard}
        </Button>
        <span role="status">{message}</span>
      </div>
    </fieldset>
  );
}
