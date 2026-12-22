"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAdmin } from "@/components/providers/AdminProvider";
import { canMutatePlatform } from "@/lib/auth/overview-scope";
import { endpoints } from "@/lib/api/endpoints";
import { api } from "@/lib/api/client";
import { useLocale } from "@/lib/i18n/useDictionary";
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

type Say = (arabic: string, english: string) => string;

function Panel() {
  const ar = useLocale() === "ar";
  const t: Say = (a, e) => (ar ? a : e);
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
      <h2>{t("باقات التوكن وطريقة الدفع", "Token packages and payment")}</h2>
      <p>
        {t(
          "ثلاث بطاقات يشتريها الطالب. تبقى كل بطاقة مخفية حتى تحدد عدد توكناتها وتفعّلها.",
          "Three cards a student can buy. Each stays hidden until it has a token count and is switched on.",
        )}
      </p>
      {failed && (
        <p role="alert">
          {t("تعذر تحميل الإعدادات.", "Could not load the settings.")}{" "}
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            {t("إعادة المحاولة", "Try again")}
          </Button>
        </p>
      )}
      {!packages && !failed && <p role="status">{t("جارٍ التحميل…", "Loading…")}</p>}
      {policy && <PolicyForm key={policy.updated ?? "policy"} policy={policy} t={t} onSaved={setPolicy} />}
      {packages?.map((pkg) => (
        <PackageForm
          key={pkg.code + (pkg.updated ?? "")}
          pkg={pkg}
          t={t}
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

const packageProblems: Record<PackageProblem, [string, string]> = {
  name: ["أدخل اسم البطاقة بالعربية والإنجليزية.", "Enter the card name in Arabic and English."],
  amount: ["السعر رقم أكبر من صفر بخانتين عشريتين على الأكثر.", "The price must be above zero with at most two decimals."],
  currency: ["رمز العملة ثلاثة أحرف كبيرة.", "The currency code is three capital letters."],
  tokens: ["عدد التوكن رقم صحيح لا يتجاوز عشرة مليارات.", "Tokens must be a whole number up to ten billion."],
  needsTokens: ["حدّد عدد التوكن قبل تفعيل البطاقة.", "Set the token count before switching the card on."],
  features: ["ثماني ميزات على الأكثر في كل لغة.", "At most eight features per language."],
};

const policyProblems: Record<PolicyProblem, [string, string]> = {
  welcome: ["رصيد الترحيب رقم صحيح (الصفر يعني بلا ترحيب).", "The welcome grant is a whole number (zero means none)."],
  ceiling: ["سقف المهمة بين 1 و100,000,000.", "The per-job ceiling is between 1 and 100,000,000."],
  link: ["الرابط يبدأ بـ https:// أو http://.", "The link must start with https:// or http://."],
  instructions: ["التعليمات حتى 600 حرف.", "Instructions are at most 600 characters."],
};

function useSave<T>(t: Say, send: () => Promise<T>, done: (value: T) => void) {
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
      setMessage(t("تم الحفظ.", "Saved."));
    } catch {
      setMessage(t("لم يُحفظ التعديل. راجع القيم والصلاحيات ثم أعد المحاولة.", "Not saved. Check the values and your access, then try again."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, message, run };
}

function PolicyForm({ policy, t, onSaved }: { policy: TokenPolicy; t: Say; onSaved: (p: TokenPolicy) => void }) {
  const [draft, setDraft] = useState<PolicyDraft>(policyDraft(policy));
  const set = (patch: Partial<PolicyDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const problem = policyProblem(draft);
  const { busy, message, run } = useSave(
    t,
    async () => (await api.patch<TokenPolicy>(endpoints.admin.tokenPolicy, policyBody(draft))).data,
    onSaved,
  );
  return (
    <fieldset className="panel" disabled={busy}>
      <legend>{t("الدفع والحدود العامة", "Payment and global limits")}</legend>
      <Field
        label={t("رابط حساب شام كاش", "Sham Cash account link")}
        hint={t("يظهر للطالب كرمز QR وكرابط قابل للضغط.", "Shown to the student as a QR code and a tappable link.")}
      >
        {(props) => (
          <input {...props} dir="ltr" value={draft.payment_link} onChange={(e) => set({ payment_link: e.target.value })} />
        )}
      </Field>
      <Field label={t("خطوات الدفع للطالب", "Payment steps for the student")}>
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
      <Field label={t("رصيد الترحيب (توكن)", "Welcome grant (tokens)")}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.welcome_tokens} onChange={(e) => set({ welcome_tokens: e.target.value })} />
        )}
      </Field>
      <Field
        label={t("سقف التوكن للمهمة الواحدة", "Token ceiling per job")}
        hint={t("يُحجز قبل تشغيل كل مهمة ولا تتجاوزه.", "Held before each job runs; a job cannot spend beyond it.")}
      >
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.max_job_tokens} onChange={(e) => set({ max_job_tokens: e.target.value })} />
        )}
      </Field>
      {problem && <p role="alert">{t(...policyProblems[problem])}</p>}
      <div className="toolbar">
        <Button disabled={busy || !!problem} onClick={() => void run()}>
          {t("حفظ", "Save")}
        </Button>
        <span role="status">{message}</span>
      </div>
    </fieldset>
  );
}

function PackageForm({ pkg, t, onSaved }: { pkg: TokenPackage; t: Say; onSaved: (p: TokenPackage) => void }) {
  const [draft, setDraft] = useState<PackageDraft>(packageDraft(pkg));
  const set = (patch: Partial<PackageDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const problem = packageProblem(draft);
  const { busy, message, run } = useSave(
    t,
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
        <Badge value={offered ? "completed" : "queued"} label={offered ? t("معروضة للطلاب", "On sale") : t("مخفية", "Hidden")} />
      </legend>
      <Field label={t("الاسم بالعربية", "Arabic name")}>
        {(props) => <input {...props} value={draft.name_ar} onChange={(e) => set({ name_ar: e.target.value })} />}
      </Field>
      <Field label={t("الاسم بالإنجليزية", "English name")}>
        {(props) => <input {...props} dir="ltr" value={draft.name_en} onChange={(e) => set({ name_en: e.target.value })} />}
      </Field>
      <Field label={t("السعر", "Price")}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />
        )}
      </Field>
      <Field label={t("رمز العملة", "Currency code")} hint={t("مثال: SYP", "Example: SYP")}>
        {(props) => (
          <input {...props} dir="ltr" maxLength={3} value={draft.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
        )}
      </Field>
      <Field label={t("عدد التوكن", "Tokens")}>
        {(props) => (
          <input {...props} dir="ltr" inputMode="numeric" value={draft.tokens} onChange={(e) => set({ tokens: e.target.value })} />
        )}
      </Field>
      <Field label={t("الميزات بالعربية (سطر لكل ميزة)", "Arabic features (one per line)")}>
        {(props) => <textarea {...props} rows={3} value={draft.features_ar} onChange={(e) => set({ features_ar: e.target.value })} />}
      </Field>
      <Field label={t("الميزات بالإنجليزية (سطر لكل ميزة)", "English features (one per line)")}>
        {(props) => (
          <textarea {...props} dir="ltr" rows={3} value={draft.features_en} onChange={(e) => set({ features_en: e.target.value })} />
        )}
      </Field>
      <label>
        <input type="checkbox" checked={draft.featured} onChange={(e) => set({ featured: e.target.checked })} />{" "}
        {t("البطاقة الأكثر اختيارًا (شريط مميز)", "Most chosen card (ribbon)")}
      </label>
      <label>
        <input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />{" "}
        {t("معروضة للطلاب", "On sale to students")}
      </label>
      {problem && <p role="alert">{t(...packageProblems[problem])}</p>}
      <div className="toolbar">
        <Button disabled={busy || !!problem} onClick={() => void run()}>
          {t("حفظ البطاقة", "Save card")}
        </Button>
        <span role="status">{message}</span>
      </div>
    </fieldset>
  );
}
