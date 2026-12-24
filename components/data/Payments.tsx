"use client";

import { useCallback, useRef, useState } from "react";
import { useAdmin } from "@/components/providers/AdminProvider";
import { canMutatePlatform } from "@/lib/auth/overview-scope";
import { endpoints } from "@/lib/api/endpoints";
import { api } from "@/lib/api/client";
import { localeTagFor } from "@/lib/i18n/formats";
import { useLocale } from "@/lib/i18n/useDictionary";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import { matches, previewURL, type Payment } from "./paymentChecks";

const path = endpoints.admin.payments;
type State = Payment["status"];
type Page = { items: Payment[]; more: boolean };
export function Payments() {
  const { admin } = useAdmin();
  const review = canMutatePlatform(admin,"payments.review");
  const download = canMutatePlatform(admin,"payments.export");
  if (!admin || (!review && !download)) return null;
  return <PaymentPanel key={[admin.id, review, download].join("/")} reviewAllowed={review} exportAllowed={download} />;
}

function PaymentPanel({reviewAllowed,exportAllowed}:{reviewAllowed:boolean;exportAllowed:boolean}) {
  const locale = useLocale();
  const ar = locale === "ar";
  const localeTag = localeTagFor(locale);
  const t = (a: string, e: string) => ar ? a : e;
  const labels = { pending: t("قيد المراجعة","Pending"), rejected: t("مرفوض","Rejected"),
    credited: t("موافق عليه ومقيّد","Approved and credited") };
  const [state, setState] = useState<State>("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, show] = useState("");
  const [row, select] = useState<Payment>();
  const [image, preview] = useState("");
  const [reference, enter] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("");
  const [reason, explain] = useState("");
  const [verified, verify] = useState(false);
  const [ack, acknowledge] = useState(false);
  const [confirm, ask] = useState<"approve"|"reject">();
  const close = useCallback(() => {
    if (lock.current) return;
    select(undefined);
    preview("");
    ask(undefined);
    enter(""); setAmount(""); setCurrency(""); explain(""); verify(false); acknowledge(false);
  }, []);
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    show("");
    try { await fn(); }
    catch {
      setData(undefined);
      show(t("لم تتأكد العملية. تحقق من الصلاحيات وسجل القرارات قبل إعادة المحاولة.",
        "Operation unconfirmed. Check access and decision history before retrying."));
    } finally { lock.current = false; setBusy(false); close(); }
  };
  const load = (status: State, n: number) => run(async () => {
    const result = await api.get<Page>(path, { state: status, page: n });
    if (!Array.isArray(result.data?.items)) throw Error("Queue");
    setData(result.data); setState(status); setPage(n);
  });
  const review = async (item: Payment) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    show("");
    try {
      const result = await api.get<{image:string}>(path + encodeURIComponent(item.id) + "/receipt/");
      preview(previewURL(result.data.image)); select(item);
    } catch { show(t("تعذر فتح نسخة الإيصال الآمنة.","Secure preview unavailable.")); }
    finally { lock.current = false; setBusy(false); }
  };
  const exportRows = () => run(async () => {
    const result = await api.get<{items:unknown[]}>(endpoints.admin.paymentExport);
    if (!Array.isArray(result.data?.items)) throw Error("Export");
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.data.items)], {type:"application/json"}));
    link.href = url;
    link.download = "baraq-sham-cash.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const warned = row && (row.same_file || row.same_reference);
  const valid = row && verified && (!warned || ack) && matches(row, reference, amount, currency);
  const decide = () => run(async () => {
    if (!row || row.status !== "pending" || !confirm ||
        (confirm === "approve" ? !valid : !reason.trim())) throw Error("Invalid decision");
    const result = await api.post<Payment>(path+encodeURIComponent(row.id)+"/decision/",
      confirm === "reject" ? { action: confirm, reason: reason.trim() }
        : { action: confirm, verified, reference, amount, currency, acknowledge: ack });
    const target = confirm === "approve" ? "credited" : "rejected";
    if (result.data?.id !== row.id || result.data.status !== target || (target === "credited" && !result.data.approved))
      throw Error("Unexpected payment");
    show(row.reference + " · " + labels[target]);
    setData(undefined);
  });
  return <Card className="panel">
    <h2>{t("مراجعة مدفوعات شام كاش","Sham Cash review")}</h2>
    <div className="toolbar">
      {reviewAllowed && (["pending","credited","rejected"] as const).map(s =>
        <Button key={s} disabled={busy} variant={s === state ? "primary" : "secondary"}
          onClick={() => void load(s,1)}>{labels[s]}</Button>)}
      {exportAllowed && <Button variant="ghost" disabled={busy} onClick={() => void exportRows()}>
        {t("تصدير القيود المالية","Export financial records")} · JSON</Button>}
    </div>
    <p role="status">{busy ? t("جارٍ التحقق…","Checking…") : message}</p>
    {data?.items.length === 0 && <p>{t("لا توجد طلبات في هذه الصفحة.","No requests on this page.")}</p>}
    {data?.items.map(p => <div key={p.id} className="toolbar">
      <Badge value={p.status==="credited"?"completed":p.status==="pending"?"queued":"failed"} label={labels[p.status]} />
      <bdi>{p.reference}</bdi><span>#{p.owner} · {p.package} · {p.tokens} {t("توكن","tokens")}</span>
      <bdi>{p.amount} {p.currency}</bdi><time>{new Date(p.created).toLocaleString(localeTag)}</time>
      {p.same_file && <Badge value="failed" label={t("إيصال مكرر","Duplicate file")} />}
      {p.same_reference && <Badge value="failed" label={t("مرجع مكرر","Duplicate reference")} />}
      <Button disabled={busy} variant="secondary" onClick={() => void review(p)}>{t("عرض الإيصال","View receipt")}</Button>
    </div>)}
    {data && <div className="toolbar">
      <Button variant="ghost" disabled={busy || page<=1} onClick={() => void load(state,page-1)}>{t("السابق","Previous")}</Button>
      <span>{page}</span>
      <Button variant="ghost" disabled={busy || !data.more} onClick={() => void load(state,page+1)}>{t("التالي","Next")}</Button>
    </div>}
    <Modal open={!!row} title={t("التحقق من التحويل","Verify settlement")} onClose={close}>
      {row && <>
        <p><bdi>{row.reference} · {row.amount} {row.currency}</bdi> · #{row.owner} · {row.tokens} {t("توكن","tokens")}</p>
        {/* Plain local data URI, never pass private receipts through the Next image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={t("إيصال شام كاش","Sham Cash receipt")} style={{maxWidth:"100%",maxHeight:"45vh",objectFit:"contain"}} />
        {row.status !== "pending" ? <p>{labels[row.status]} · {row.reason}</p> : confirm ? <>
          <p>{confirm==="approve" ? t("تأكيد إضافة الرصيد لهذا الحساب؟","Credit this account now?")
            : t("تأكيد الرفض وإرسال السبب للطالب؟","Reject and send the reason to the student?")}</p>
          <p>{confirm==="reject" ? reason : reference}</p>
          <Button disabled={busy} variant={confirm==="reject"?"danger":"primary"} onClick={() => void decide()}>
            {t("تأكيد القرار","Confirm decision")}</Button>
          <Button disabled={busy} variant="ghost" onClick={() => ask(undefined)}>{t("تراجع","Back")}</Button>
        </> : <>
          <p>{t("طابق العملية مع سجل شام كاش المستقل. الصورة وحدها لا تثبت الدفع.",
            "Check the independent Sham Cash statement. An image alone cannot verify settlement.")}</p>
          <Field label={t("مرجع السجل","Statement reference")}>{props =>
            <input {...props} dir="ltr" value={reference} onChange={e => enter(e.target.value)} />}</Field>
          <Field label={t("المبلغ بمنزلتين عشريتين","Amount with two decimals")}>{props =>
            <input {...props} dir="ltr" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />}</Field>
          <Field label={t("رمز العملة","Currency code")}>{props =>
            <input {...props} dir="ltr" value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} />}</Field>
          <label><input type="checkbox" checked={verified} onChange={e => verify(e.target.checked)} />
            {t("تحققت من وصول المبلغ ومن هوية صاحب التحويل","I verified settlement and payer ownership")}</label>
          {warned && <label><input type="checkbox" checked={ack} onChange={e => acknowledge(e.target.checked)} />
            {t("راجعت التكرار وتحققت من استقلال التحويل","I investigated the duplicate and verified a distinct transfer")}</label>}
          <Button disabled={!valid || busy} onClick={() => ask("approve")}>{t("موافقة وإضافة الرصيد","Approve and credit")}</Button>
          <Field label={t("سبب الرفض الظاهر للطالب","Rejection reason visible to student")}>{props =>
            <textarea {...props} value={reason} maxLength={400} onChange={e => explain(e.target.value)} />}</Field>
          <Button variant="danger" disabled={!reason.trim() || busy} onClick={() => ask("reject")}>{t("رفض","Reject")}</Button>
        </>}
      </>}
    </Modal>
  </Card>;
}
