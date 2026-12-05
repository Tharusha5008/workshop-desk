import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Banknote, Building2, Check, CreditCard, FileCheck2, Info, Printer, ReceiptText, User, X } from "lucide-react";
import { api, ApiError } from "../api";
import { useLetterhead } from "../letterhead";
import type { InvoiceReadiness, InvoiceRow, InvoiceView, Job, ReceiptMethod } from "../types";
import { Chip, Crumbs, Field, Modal, Plate, SECTIONS, can, fmt, fmt2, isTop, fmtDate, toast, todayIso, useMe } from "../ui";

/** Same names the server prints on the invoice. */
const SECTION_HEAD: Record<string, string> = { Parts: "Spare parts", Misc: "Miscellaneous", RemoveRefit: "Remove and refit", Repair: "Repair", Paint: "Paint", Mechanical: "Mechanical" };
const STATUS_KIND: Record<string, "g" | "a" | "n" | "r" | "b"> = { Paid: "g", "Part paid": "b", "Not paid yet": "a", Credited: "n" };

export function InvoicesPage() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = params.get("state") ?? "open";
  const list = useQuery({ queryKey: ["invoices", state], queryFn: () => api.get<InvoiceRow[]>(`/api/invoices?state=${state}`) });
  return (
    <>
      <div className="ph">
        <div><Crumbs items={[["Home", "/"], ["Invoices"]]} /><h1>Invoices</h1><p>Insurer invoices and customer bills. Open a job card to make one.</p></div>
        <div className="acts"><div className="seg">{[["open", "Not paid"], ["paid", "Paid"], ["all", "All"]].map(([k, l]) => <button key={k} className={state === k ? "on" : ""} onClick={() => setParams({ state: k })}>{l}</button>)}</div></div>
      </div>
      <div className="panel">
        {list.isLoading ? <div className="loading">Loading...</div> : list.data?.length === 0 ? <div className="empty">No invoices here.</div> : (
          <div className="tw"><table className="t">
            <thead><tr><th>Number</th><th>Vehicle</th><th>Bill to</th><th>Date</th><th>Status</th><th className="r">Total</th><th className="r">Balance</th></tr></thead>
            <tbody>{list.data?.map((i) => (
              <tr key={i.id} className="click" onClick={() => nav(`/invoices/${i.id}`)}>
                <td><b>{i.number}</b><div className="muted sm">{i.kind === "Insurer" ? "Insurer invoice" : "Customer bill"}</div></td>
                <td><Plate province={i.province} no={i.plateNo} /><div className="muted sm">{i.jobNo}</div></td>
                <td>{i.billTo}</td><td>{fmtDate(i.date)}{i.balance > 0 && i.ageDays > 60 ? <div className="neg sm">{i.ageDays} days</div> : null}</td>
                <td><Chip kind={STATUS_KIND[i.status] ?? "n"}>{i.status}</Chip></td>
                <td className="r">{fmt2(i.total)}</td><td className="r"><b>{i.balance ? fmt2(i.balance) : ""}</b></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

export function InvoicePage() {
  const { id } = useParams();
  const me = useMe();
  const inv = useQuery({ queryKey: ["invoice", id], queryFn: () => api.get<InvoiceView>(`/api/invoices/${id}`) });
  const [paying, setPaying] = useState(false);
  const [crediting, setCrediting] = useState(false);
  const v = inv.data;
  if (!v) return <div className="loading">Loading...</div>;
  const canPay = can(me, "ReceiptsRecord") && v.balance > 0;
  return (
    <>
      <div className="ph noprint">
        <div><Crumbs items={[["Invoices", "/invoices"], [v.number]]} />
          <div className="row" style={{ gap: 12 }}><h1>{v.kind === "Insurer" ? `Invoice to ${v.billTo}` : `Customer bill to ${v.billTo}`}</h1><Chip kind={STATUS_KIND[v.status] ?? "n"}>{v.status}</Chip></div>
          <p>{v.kind === "Insurer" ? (v.byEstimate.length > 1 ? `One invoice for the main estimate and ${v.byEstimate.slice(1).map((b) => b.name.split(",")[0].replace("Supplementary ", "supplementary ")).join(", ")}. Each line shows where it came from.` : "Made from the approved revision. Section amounts show as allowed by the assessor.") : "What the customer pays on this job."}</p></div>
        <div className="acts">
          <button className="btn" onClick={() => window.print()}><Printer size={17} />Print</button>
          {v.otherInvoiceId ? <Link className="btn" to={`/invoices/${v.otherInvoiceId}`}><User size={17} />{v.kind === "Insurer" ? "Customer bill" : "Insurer invoice"}, {fmt(v.otherInvoiceTotal)}</Link> : null}
          {can(me, "CreditNotes") && v.balance > 0 ? <button className="btn" onClick={() => setCrediting(true)}>Credit note</button> : null}
          {canPay && !paying ? <button className="btn pri" onClick={() => setPaying(true)}>Record a payment</button> : null}
        </div>
      </div>
      <div className={`invwrap ${paying ? "with-side" : ""}`}>
        <div className="invstage">
          <InvoiceDoc v={v} />
          {v.receipts.length || v.deductions.length || v.creditNotes.length ? (
            <div className="panel noprint" style={{ width: "100%", maxWidth: 780 }}>
              <div className="hd"><h3>Payments and adjustments</h3><div className="r">Balance <b className="ink">{fmt2(v.balance)}</b></div></div>
              {v.receipts.map((r) => <div key={r.id} className="lrow"><span><b>{r.number}</b> {fmtDate(r.date)}, {r.method}{r.method === "Cheque" ? ` ${r.chequeNo}, ${r.chequeBank}, dated ${fmtDate(r.chequeDate)}` : ""}{r.isAdvance ? ", advance" : ""}
                {r.chequeState === "Bounced" ? <> <Chip kind="r">Bounced</Chip></> : r.chequeState === "InHand" ? <> <Chip kind="a">In hand</Chip></> : null}</span><b>{fmt2(r.amount)}</b></div>)}
              {v.deductions.map((d, i) => <div key={`d${i}`} className="lrow"><span>Insurer deduction {fmtDate(d.date)}: {d.reason}</span><b className="neg">{fmt2(d.amount)}</b></div>)}
              {v.creditNotes.map((c) => <div key={c.number} className="lrow"><span><b>{c.number}</b> {fmtDate(c.date)}: {c.reason}</span><b className="neg">{fmt2(c.amount)}</b></div>)}
            </div>
          ) : null}
        </div>
        {paying ? <PaymentPanel v={v} onClose={() => setPaying(false)} /> : null}
      </div>
      {crediting ? <CreditNote v={v} onClose={() => setCrediting(false)} /> : null}
    </>
  );
}

function InvoiceDoc({ v }: { v: InvoiceView }) {
  // Lines the assessor allowed after a dismantle report (DR) or a test run (TR) print apart, after the rest.
  const main = v.lines.filter((l) => !l.report);
  const sections = SECTIONS.filter((s) => main.some((l) => l.section === s));
  const reports = (["DR", "TR"] as const).map((r) => ({ r, rows: v.lines.filter((l) => l.report === r) })).filter((x) => x.rows.length > 0);
  const tags = v.byEstimate.length > 1;
  const lh = useLetterhead();
  return (
    <div className="invdoc">
      {lh.Top ? <div className="pr" style={{ background: "none", minHeight: 0, padding: 0 }}>{lh.Top}</div> : null}
      {lh.has ? <div className="invtitlebar"><b className="invtitle">{v.kind === "Insurer" ? "INVOICE" : "CUSTOMER BILL"}</b><div>{v.number}, {fmtDate(v.date)}</div></div> : null}
      <div className="invhead" style={lh.none ? undefined : { display: "none" }}>
        <img src="/api/garage/logo" alt={v.garage.name} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
        <div style={{ textAlign: "right" }}><b className="invtitle">{v.kind === "Insurer" ? "INVOICE" : "CUSTOMER BILL"}</b><div>{v.number}, {fmtDate(v.date)}</div></div>
      </div>
      <div className="invbody">
        <div className="invcards">
          <div><b>Customer details</b>
            <div><span>Customer</span>{v.customerName}</div><div><span>Contact no.</span>{v.customerPhone || "-"}</div><div><span>Address</span>{v.customerAddress || "-"}</div></div>
          <div><b>Vehicle details</b>
            <div><span>Vehicle no.</span>{v.province}-{v.plateNo}</div><div><span>Make</span>{v.make || "-"}</div><div><span>Model</span>{v.model || "-"}</div></div>
          <div><b>Invoice details</b>
            <div><span>Invoice to</span>{v.billTo}</div>{v.claimNo && v.kind === "Insurer" ? <div><span>Claim no.</span>{v.claimNo}</div> : null}
            <div><span>Invoice no.</span>{v.number}</div><div><span>Job no.</span>{v.jobNo}</div>
            <div><span>Date</span>{fmtDate(v.date)}, {new Date(v.issuedAt).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Colombo" })}</div>
            <div><span>Pay status</span>{v.status}</div></div>
        </div>
        <table className="invtable">
          <thead><tr><th style={{ width: 44 }}>No.</th><th>Description</th><th className="r" style={{ width: 120 }}>Rate</th></tr></thead>
          <tbody>
            {(() => {
              let no = 0;
              return sections.map((s) => {
                const rows = main.filter((l) => l.section === s);
                const total = rows.reduce((a, l) => a + l.amount, 0);
                return (
                  <Fragment key={s}>
                    <tr className="sec"><td colSpan={3}>{SECTION_HEAD[s]}</td></tr>
                    {rows.map((l, i) => (
                      <tr key={i}><td className="c">{++no}</td><td>{l.description}{tags ? <span className={`tag ${l.estimate === "Main" ? "" : "s"}`}>{l.estimate}</span> : null}</td><td className="r">{fmt2(l.amount)}</td></tr>
                    ))}
                    <tr className="tot"><td /><td className="r">Total for {SECTION_HEAD[s].toLowerCase()}</td><td className="r">{fmt2(total)}</td></tr>
                  </Fragment>
                );
              }).concat(reports.map(({ r, rows }) => (
                <Fragment key={r}>
                  <tr className="sec rep"><td colSpan={3}>{r === "DR" ? "ALLOWED AFTER THE DISMANTLE REPORT (DR)" : "ALLOWED AFTER THE TEST RUN REPORT (TR)"}</td></tr>
                  {rows.map((l, i) => (
                    <tr key={i}><td className="c">{++no}</td><td>{l.description} <span className="muted">({SECTION_HEAD[l.section].toLowerCase()})</span>{tags ? <span className={`tag ${l.estimate === "Main" ? "" : "s"}`}>{l.estimate}</span> : null}</td><td className="r">{fmt2(l.amount)}</td></tr>
                  ))}
                  <tr className="tot"><td /><td className="r">Total after the {r === "DR" ? "dismantle report" : "test run"}</td><td className="r">{fmt2(rows.reduce((a, l) => a + l.amount, 0))}</td></tr>
                </Fragment>
              )));
            })()}
          </tbody>
        </table>
        {tags ? <div className="invsum">{v.byEstimate.map((b) => <div key={b.name} className="row" style={{ justifyContent: "space-between" }}><span>{b.name}</span><span>{fmt2(b.amount)}</span></div>)}</div> : null}
        {v.discount > 0 ? <>
          <div className="row" style={{ justifyContent: "space-between", padding: "6px 0 0" }}><span>Total before discount</span><span>{fmt2(v.gross)}</span></div>
          <div className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}><span>Discount, free services</span><span>-{fmt2(v.discount)}</span></div>
        </> : null}
        <div className="row invtotal" style={{ justifyContent: "space-between" }}><b>{v.kind === "Insurer" ? "Total due from insurer" : "Total due"}</b><b>{fmt2(v.total)}</b></div>
        {v.kind === "Insurer" && v.customerShare > 0 ? <div className="muted sm" style={{ marginTop: 6 }}>Customer's share of {fmt2(v.customerShare)} (owner's account) is billed separately to {v.customerName}.</div> : null}
        {v.kind === "Customer" && v.aboveApproved > 0 ? <div className="invnote">Above the approved amount: {fmt2(v.aboveApproved)} of this bill is for work and parts on the insurance claim that the assessor did not approve for the insurer to pay.</div> : null}
        {v.pendingOverride ? <div className="muted sm noprint" style={{ marginTop: 6 }}>Issued by the owner before the job was ready to bill: {v.pendingOverride}</div> : null}
        <div className="invsign"><div>Authorised signatory</div><div>Date</div></div>
      </div>
      {lh.has ? <div className="pr" style={{ background: "none", minHeight: 0, padding: 0 }}>{lh.Bottom}</div>
        : <div className="invfoot"><span>{v.garage.address}</span><span>{v.garage.phones}</span></div>}
    </div>
  );
}

const METHODS: [ReceiptMethod, string, React.ReactNode][] = [["Cash", "Cash", <Banknote size={20} key="c" />], ["Cheque", "Cheque", <FileCheck2 size={20} key="q" />], ["Bank", "Bank", <Building2 size={20} key="b" />], ["Card", "Card", <CreditCard size={20} key="d" />]];

function PaymentPanel({ v, onClose }: { v: InvoiceView; onClose: () => void }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState<ReceiptMethod>(v.kind === "Insurer" ? "Cheque" : "Cash");
  const [amount, setAmount] = useState(String(v.balance));
  const [date, setDate] = useState(todayIso());
  const [chequeDate, setChequeDate] = useState(todayIso());
  const [bank, setBank] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [reference, setReference] = useState("");
  const [deduct, setDeduct] = useState(true);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<ApiError | null>(null);
  const amt = Number(amount || 0);
  const short = Math.round((v.balance - amt) * 100) / 100;
  const deduction = v.kind === "Insurer" && short > 0 && deduct ? short : 0;
  const m = useMutation({
    mutationFn: () => api.post(`/api/invoices/${v.id}/receipts`, { version: v.version, amount: amt, date, method, reference, chequeNo, chequeBank: bank, chequeDate: method === "Cheque" ? chequeDate : null, deduction: deduction || null, deductionReason: reason }),
    onSuccess: () => { for (const k of ["invoice", "invoices", "outstanding", "cash-flow", "job", "home", "money-kpis", "activity"]) qc.invalidateQueries({ queryKey: [k] }); toast("g", `Payment of ${fmt2(amt)} recorded.`); onClose(); },
    onError: (e) => setErr(e as ApiError),
  });
  return (
    <aside className="sidepanel noprint" aria-label="Record a payment">
      <div className="row" style={{ justifyContent: "space-between" }}><h3 style={{ fontSize: 18 }}>Record a payment</h3><button className="iconbtn" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <div className="sumbox"><div><span>Invoice</span><b>{fmt2(v.total)}</b></div><div><span>Received</span><b>{fmt2(v.received + v.deducted + v.credited)}</b></div><div><span>Balance</span><b>{fmt2(v.balance)}</b></div></div>
      <b>How was it paid?</b>
      <div className="grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
        {METHODS.map(([k, l, icon]) => <button key={k} className={`methodbtn ${method === k ? "on" : ""}`} onClick={() => setMethod(k)} aria-pressed={method === k}>{icon}{l}</button>)}
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Amount" error={err?.field === "amount" ? err.message : null}><input className="inp" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></Field>
        {method === "Cheque" ? <Field label="Cheque date" error={err?.field === "chequeDate" ? err.message : null}><input className="inp" type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} /></Field>
          : <Field label="Received on"><input className="inp" type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
        {method === "Cheque" ? <>
          <Field label="Bank" error={err?.field === "chequeBank" ? err.message : null}><input className="inp" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="Bank of Ceylon" /></Field>
          <Field label="Cheque number" error={err?.field === "chequeNo" ? err.message : null}><input className="inp" value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} /></Field>
        </> : method !== "Cash" ? <Field label="Reference"><input className="inp" value={reference} onChange={(e) => setReference(e.target.value)} /></Field> : null}
      </div>
      {v.kind === "Insurer" && short > 0 && amt > 0 ? <>
        <div className="note a"><Info size={18} /><div><b>{fmt(short)} less than the balance.</b> Record the difference as an insurer deduction so it can be followed up?</div></div>
        <label className="row" style={{ gap: 10, cursor: "pointer" }}><input type="checkbox" className="sr" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} /><span className={`toggle ${deduct ? "on" : ""}`} aria-hidden />Record {fmt(short)} as insurer deduction</label>
        {deduct ? <Field label="Reason" error={err?.field === "deductionReason" ? err.message : null}><input className="inp" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Paint allowed lower" /></Field> : null}
      </> : null}
      {err && !["amount", "chequeDate", "chequeBank", "chequeNo", "deductionReason"].includes(err.field ?? "") ? <div className="note r">{err.message}</div> : null}
      <div style={{ flex: 1 }} />
      <div className="grid" style={{ gridTemplateColumns: "1fr 1.4fr", gap: 10 }}>
        <button className="btn big" onClick={onClose}>Cancel</button>
        <button className="btn pri big" disabled={m.isPending || amt <= 0} onClick={() => m.mutate()}><Check size={18} />Record payment</button>
      </div>
    </aside>
  );
}

function CreditNote({ v, onClose }: { v: InvoiceView; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const m = useMutation({
    mutationFn: () => api.post(`/api/invoices/${v.id}/credit-notes`, { version: v.version, amount: Number(amount), reason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invoice"] }); qc.invalidateQueries({ queryKey: ["invoices"] }); toast("g", "Credit note issued."); onClose(); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <Modal title={`Credit note on ${v.number}`} onClose={onClose} width={460}>
      <div style={{ display: "grid", gap: 12 }}>
        <p>The invoice stays as it is. The credit note reduces what is owed and is kept with it. Balance now: <b>{fmt2(v.balance)}</b>.</p>
        <Field label="Amount"><input className="inp" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></Field>
        <Field label="Reason"><input className="inp" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="row"><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!Number(amount) || !reason.trim() || m.isPending} onClick={() => m.mutate()}>Issue credit note</button></div>
      </div>
    </Modal>
  );
}

/** Who can see invoices and amounts owed on a job. Same rule as the server. */
export const seesMoney = (me: ReturnType<typeof useMe>) => can(me, "InvoicesCreate") || can(me, "ReceiptsRecord") || can(me, "MoneyView");

function useInvoiceCreate(job: Job, d: InvoiceReadiness | undefined) {
  const nav = useNavigate();
  const qc = useQueryClient();
  type Ask = { kind: "Insurer" | "Customer"; claim: number | null; pending: number };
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const create = useMutation({
    mutationFn: (a: Ask) => api.post<{ id: number }>(`/api/jobs/${job.id}/invoices`, { kind: a.kind, overrideReason: reason, claimEstimateId: a.claim }),
    onSuccess: (r) => { qc.invalidateQueries(); nav(`/invoices/${r.id}`); },
    onError: (e) => toast("r", (e as Error).message),
  });
  // An insurer invoice waits only on its own claim's lines; the customer bill waits on every line of the job.
  const go = (kind: "Insurer" | "Customer", claim: number | null = null) => {
    if (!d) return;
    const pending = kind === "Insurer" ? d.claims.find((c) => c.estimateId === claim)?.pendingLines ?? d.pendingLines : d.pendingLines;
    // DR parts the assessor has not decided stop every invoice, even the owner's.
    if (d.finishPhotosMissing) { toast("r", "Upload the photos of the finished vehicle first, on the Photos tab. The invoice can be made after that."); return; }
    if (d.drPending > 0) { toast("r", `${d.drPending} DR ${d.drPending === 1 ? "part is" : "parts are"} still waiting for the assessor's decision. The invoice can be made once he decides ${d.drPending === 1 ? "it" : "them"}.`); return; }
    // Every line needs the assessor's decision first; nobody can invoice past an undecided line.
    if (pending > 0) { toast("r", `${pending} ${pending === 1 ? "line is" : "lines are"} still waiting for the assessor's decision. The invoice can be made once he decides ${pending === 1 ? "it" : "them"}.`); return; }
    const a = { kind, claim, pending };
    if (!d.workPassedQc) setAsk(a); else create.mutate(a);
  };
  const me = useMe();
  const modal = ask && d ? (
    <Modal title="The work is not finished yet" onClose={() => setAsk(null)} width={460}>
      <div style={{ display: "grid", gap: 12 }}>
        <p>Bills are made once every work order section is done. This job isn't there yet.</p>
        <p>Only the owner can bill now, with a reason that stays on the invoice.</p>
        {isTop(me) ? <>
          <Field label="Reason"><input className="inp" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="row"><span style={{ flex: 1 }} /><button className="btn" onClick={() => setAsk(null)}>Cancel</button><button className="btn pri" disabled={!reason.trim() || create.isPending} onClick={() => create.mutate(ask)}>Invoice now</button></div>
        </> : <div className="row"><span style={{ flex: 1 }} /><button className="btn" onClick={() => setAsk(null)}>Close</button></div>}
      </div>
    </Modal>
  ) : null;
  return { go, modal, busy: create.isPending };
}

/** The dark action on the job card once the job can be billed: Create invoice, or open it. With several claims, a short menu. */
export function JobInvoiceButton({ job }: { job: Job }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const r = useQuery({ queryKey: ["invoicing", job.id], queryFn: () => api.get<InvoiceReadiness>(`/api/jobs/${job.id}/invoicing`) });
  const c = useInvoiceCreate(job, r.data);
  const d = r.data;
  if (!d) return null;
  const creator = can(me, "InvoicesCreate");
  const docs: { key: string; title: string; sub: string; id: number | null; amount: number; make: () => void }[] = [
    ...d.claims.map((x) => ({ key: `c${x.estimateId}`, title: `Invoice, ${x.insurer}`, sub: `Claim ${x.claimNo || x.label}`, id: x.invoiceId, amount: x.amount, make: () => c.go("Insurer", x.estimateId) })),
    { key: "cust", title: "Customer bill", sub: job.customer.name, id: d.customerBillId, amount: d.customerAmount, make: () => c.go("Customer") },
  ].filter((x) => x.id != null || x.amount > 0);
  if (docs.length === 0) return null;
  if (docs.length === 1) {
    const x = docs[0];
    if (x.id) return <Link className="btn dark" to={`/invoices/${x.id}`}><ReceiptText size={17} />{x.key === "cust" ? "Customer bill" : "Invoice"}</Link>;
    if (!creator) return null;
    return <><button className="btn dark" disabled={c.busy} onClick={x.make}><ReceiptText size={17} />Create invoice</button>{c.modal}</>;
  }
  return (
    <div className="menuwrap">
      <button className="btn dark" aria-expanded={open} onClick={() => setOpen(!open)}><ReceiptText size={17} />Invoices ({docs.filter((x) => x.id).length} of {docs.length})</button>
      {open ? <div className="menu" role="menu" style={{ right: 0, left: "auto" }}>
        {docs.map((x) => x.id ? <Link key={x.key} role="menuitem" to={`/invoices/${x.id}`}><b>Open {x.title.toLowerCase()}</b><span>{x.sub}</span></Link>
          : creator ? <button key={x.key} role="menuitem" disabled={c.busy} onClick={() => { setOpen(false); x.make(); }}><b>Create {x.title.toLowerCase()}</b><span>{x.sub}, {fmt2(x.amount)}</span></button> : null)}
      </div> : null}
      {c.modal}
    </div>
  );
}

function DocRow({ id, title, amount, onCreate, canCreate, busy }: { id: number | null; title: string; amount: number; onCreate: () => void; canCreate: boolean; busy: boolean }) {
  const q = useQuery({ queryKey: ["invoice", String(id)], queryFn: () => api.get<InvoiceView>(`/api/invoices/${id}`), enabled: id != null });
  const v = q.data;
  return (
    <div className="lrow" style={{ alignItems: "center" }}>
      <div><b>{title}</b><div className="muted sm">{v ? `${v.number}, ${fmtDate(v.date)}` : amount > 0 ? "Not invoiced yet" : "Nothing to bill"}</div></div>
      <div className="row" style={{ gap: 12 }}>
        {v ? <><Chip kind={STATUS_KIND[v.status] ?? "n"}>{v.status}</Chip><div style={{ textAlign: "right" }}><b>{fmt2(v.total)}</b><div className="muted sm">{v.balance ? `${fmt2(v.balance)} due` : "Nothing due"}</div></div>
          <Link className="btn sm" to={`/invoices/${v.id}`}>Open</Link></>
          : <><b>{amount ? fmt2(amount) : ""}</b>{canCreate && amount > 0 ? <button className="btn sm pri" disabled={busy} onClick={onCreate}>Create</button> : null}</>}
      </div>
    </div>
  );
}

/** Payments tab on the job card: the insurer invoice, the customer bill and any advance. */
export function JobPaymentsTab({ job }: { job: Job }) {
  const me = useMe();
  const r = useQuery({ queryKey: ["invoicing", job.id], queryFn: () => api.get<InvoiceReadiness>(`/api/jobs/${job.id}/invoicing`) });
  const c = useInvoiceCreate(job, r.data);
  const [advance, setAdvance] = useState(false);
  const d = r.data;
  if (!d) return <div className="loading">Loading...</div>;
  const creator = can(me, "InvoicesCreate");
  return (
    <div style={{ padding: "4px 0 8px" }}>
      {d.claims.map((x) => <DocRow key={x.estimateId} id={x.invoiceId} title={`Insurer invoice, ${x.insurer}${x.claimNo ? `, claim ${x.claimNo}` : ""}`} amount={x.amount}
        canCreate={creator} busy={c.busy} onCreate={() => c.go("Insurer", x.estimateId)} />)}
      <DocRow id={d.customerBillId} title={`Customer bill, ${job.customer.name}`} amount={d.customerAmount} canCreate={creator} busy={c.busy} onCreate={() => c.go("Customer")} />
      {!d.hasCustomerBill && (d.jobCharges > 0 || d.freeServices > 0) ? <div className="lrow"><div><b>Job expenses on the customer bill</b>
        <div className="muted sm">{d.jobCharges > 0 ? `Charged to the customer: ${fmt2(d.jobCharges)} (already in the bill amount above). ` : ""}{d.freeServices > 0 ? `Free services: ${fmt2(d.freeServices)}, shown at the normal price and taken off again as a discount.` : ""}</div></div></div> : null}
      <div className="lrow" style={{ alignItems: "center" }}>
        <div><b>Advances</b><div className="muted sm">{d.hasCustomerBill ? "Set against the customer bill" : "Taken before the customer bill, set against it when it is made"}</div></div>
        <div className="row" style={{ gap: 12 }}><b>{d.advances ? fmt2(d.advances) : ""}</b>
          {can(me, "ReceiptsRecord") && !d.hasCustomerBill && job.jobType !== "Insurance" ? <button className="btn sm" onClick={() => setAdvance(true)}>Take advance</button> : null}</div>
      </div>
      {d.finishPhotosMissing ? <div className="note a" style={{ margin: "12px 20px 4px" }}><Info size={18} /><div><b>Finish photos are not uploaded.</b> The service advisor or workshop manager uploads them on the Photos tab as Finish photos; then the invoice can be made.</div></div> : null}
      {d.drPending ? <div className="note r" style={{ margin: "12px 20px 4px" }}><Info size={18} /><div><b>{d.drPending} DR {d.drPending === 1 ? "part" : "parts"} not decided.</b> No invoice can be made until the assessor decides {d.drPending === 1 ? "it" : "them"} on the DR supplementary.</div></div> : null}
      {d.pendingLines ? <div className="note a" style={{ margin: "12px 20px 4px" }}><Info size={18} /><div>{d.pendingLines} {d.pendingLines === 1 ? "line is" : "lines are"} still with the assessor. Amounts above are what is approved so far; the invoice waits until he decides every line.</div></div> : null}
      {c.modal}
      {advance ? <AdvanceModal jobId={job.id} onClose={() => setAdvance(false)} /> : null}
    </div>
  );
}

function AdvanceModal({ jobId, onClose }: { jobId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ amount: "", method: "Cash" as ReceiptMethod, chequeNo: "", chequeBank: "", chequeDate: todayIso(), reference: "" });
  const m = useMutation({
    mutationFn: () => api.post(`/api/jobs/${jobId}/advances`, { amount: Number(f.amount), date: todayIso(), method: f.method, reference: f.reference, chequeNo: f.chequeNo, chequeBank: f.chequeBank, chequeDate: f.method === "Cheque" ? f.chequeDate : null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invoicing"] }); qc.invalidateQueries({ queryKey: ["activity"] }); toast("g", "Advance recorded. It is set against the customer bill."); onClose(); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <Modal title="Advance from the customer" onClose={onClose} width={460}>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="Amount"><input className="inp" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, "") })} /></Field>
        <Field label="How"><div className="seg" style={{ display: "flex" }}>{(["Cash", "Cheque", "Bank", "Card"] as ReceiptMethod[]).map((x) => <button key={x} style={{ flex: 1 }} className={f.method === x ? "on" : ""} onClick={() => setF({ ...f, method: x })}>{x}</button>)}</div></Field>
        {f.method === "Cheque" ? <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <Field label="Bank"><input className="inp" value={f.chequeBank} onChange={(e) => setF({ ...f, chequeBank: e.target.value })} /></Field>
          <Field label="Cheque no."><input className="inp" value={f.chequeNo} onChange={(e) => setF({ ...f, chequeNo: e.target.value })} /></Field>
          <Field label="Dated"><input className="inp" type="date" value={f.chequeDate} onChange={(e) => setF({ ...f, chequeDate: e.target.value })} /></Field></div> : null}
        <div className="row"><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!Number(f.amount) || m.isPending} onClick={() => m.mutate()}>Record advance</button></div>
      </div>
    </Modal>
  );
}
