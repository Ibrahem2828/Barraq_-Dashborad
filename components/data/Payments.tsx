"use client";

import { useCallback, useRef, useState } from "react";
import { useAdmin } from "@/components/providers/AdminProvider";
import { canMutatePlatform } from "@/lib/auth/overview-scope";
import { endpoints } from "@/lib/api/endpoints";
import { api } from "@/lib/api/client";
import { formatDate } from "@/lib/i18n/formats";
import { useDictionary, useLocale } from "@/lib/i18n/useDictionary";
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
  const dictionary = useDictionary();
  const labels = {
    pending: dictionary.paymentsPending,
    rejected: dictionary.paymentsRejected,
    credited: dictionary.paymentsCredited
  };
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
      show(dictionary.paymentsUnconfirmed);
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
    } catch { show(dictionary.paymentsPreviewUnavailable); }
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
    <h2>{dictionary.paymentsReviewTitle}</h2>
    <div className="toolbar">
      {reviewAllowed && (["pending","credited","rejected"] as const).map(s =>
        <Button key={s} disabled={busy} variant={s === state ? "primary" : "secondary"}
          onClick={() => void load(s,1)}>{labels[s]}</Button>)}
      {exportAllowed && <Button variant="ghost" disabled={busy} onClick={() => void exportRows()}>
        {dictionary.paymentsExport} · JSON</Button>}
    </div>
    <p role="status">{busy ? dictionary.paymentsChecking : message}</p>
    {data?.items.length === 0 && <p>{dictionary.paymentsNoRequests}</p>}
    {data?.items.map(p => <div key={p.id} className="toolbar">
      <Badge value={p.status==="credited"?"completed":p.status==="pending"?"queued":"failed"} label={labels[p.status]} />
      <bdi>{p.reference}</bdi><span>#{p.owner} · {p.package} · {p.tokens} {dictionary.paymentsTokensUnit}</span>
      <bdi>{p.amount} {p.currency}</bdi><time>{formatDate(p.created, locale) ?? p.created}</time>
      {p.same_file && <Badge value="failed" label={dictionary.paymentsDuplicateFile} />}
      {p.same_reference && <Badge value="failed" label={dictionary.paymentsDuplicateReference} />}
      <Button disabled={busy} variant="secondary" onClick={() => void review(p)}>{dictionary.paymentsViewReceipt}</Button>
    </div>)}
    {data && <div className="toolbar">
      <Button variant="ghost" disabled={busy || page<=1} onClick={() => void load(state,page-1)}>{dictionary.previous}</Button>
      <span>{page}</span>
      <Button variant="ghost" disabled={busy || !data.more} onClick={() => void load(state,page+1)}>{dictionary.next}</Button>
    </div>}
    <Modal open={!!row} title={dictionary.paymentsVerifyTitle} onClose={close}>
      {row && <>
        <p><bdi>{row.reference} · {row.amount} {row.currency}</bdi> · #{row.owner} · {row.tokens} {dictionary.paymentsTokensUnit}</p>
        {/* Plain local data URI, never pass private receipts through the Next image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={dictionary.paymentsReceiptAlt} style={{maxWidth:"100%",maxHeight:"45vh",objectFit:"contain"}} />
        {row.status !== "pending" ? <p>{labels[row.status]} · {row.reason}</p> : confirm ? <>
          <p>{confirm==="approve" ? dictionary.paymentsConfirmCredit
            : dictionary.paymentsConfirmReject}</p>
          <p>{confirm==="reject" ? reason : reference}</p>
          <Button disabled={busy} variant={confirm==="reject"?"danger":"primary"} onClick={() => void decide()}>
            {dictionary.paymentsConfirmDecision}</Button>
          <Button disabled={busy} variant="ghost" onClick={() => ask(undefined)}>{dictionary.paymentsBack}</Button>
        </> : <>
          <p>{dictionary.paymentsMatchHint}</p>
          <Field label={dictionary.paymentsStatementReference}>{props =>
            <input {...props} dir="ltr" value={reference} onChange={e => enter(e.target.value)} />}</Field>
          <Field label={dictionary.paymentsAmount}>{props =>
            <input {...props} dir="ltr" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />}</Field>
          <Field label={dictionary.paymentsCurrency}>{props =>
            <input {...props} dir="ltr" value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} />}</Field>
          <label><input type="checkbox" checked={verified} onChange={e => verify(e.target.checked)} />
            {dictionary.paymentsVerifiedSettlement}</label>
          {warned && <label><input type="checkbox" checked={ack} onChange={e => acknowledge(e.target.checked)} />
            {dictionary.paymentsAcknowledgedDuplicate}</label>}
          <Button disabled={!valid || busy} onClick={() => ask("approve")}>{dictionary.paymentsApprove}</Button>
          <Field label={dictionary.paymentsRejectionReason}>{props =>
            <textarea {...props} value={reason} maxLength={400} onChange={e => explain(e.target.value)} />}</Field>
          <Button variant="danger" disabled={!reason.trim() || busy} onClick={() => ask("reject")}>{dictionary.paymentsReject}</Button>
        </>}
      </>}
    </Modal>
  </Card>;
}
