import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, Banknote, CalendarDays, Check, CheckCircle2, Clock, Download, Zap, HandCoins, HardHat, Info, Landmark, ReceiptText, TrendingDown, TrendingUp, UserRound, Wallet } from "lucide-react";
import { api, ApiError } from "../api";
import type { CashFlowView, Employee, ExpenseKind, ExpensesView, JobCharge, JobListItem, OutstandingView, Page, PettyCashDay, PurchasingOverview } from "../types";
import { Avatar, Chip, Crumbs, Field, Modal, can, downloadCsv, fmt, fmtDate, toast, todayIso, useMe } from "../ui";

const RANGES: [string, string][] = [["today", "Today"], ["week", "Last 7 days"], ["month", "This month"]];
function RangeSeg({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div className="seg">{RANGES.map(([k, l]) => <button key={k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Colombo" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Colombo" }).replace(":", ".");
const CAT_COLOURS = ["#1D242B", "#3D7A1C", "#8CC63F", "#B9DC8E", "#DB9A2B", "#4A7DC0", "#A3ABB3", "#D2574E"];

export function ExpensesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const [range, setRange] = useState("week");
  const data = useQuery({ queryKey: ["expenses", range], queryFn: () => api.get<ExpensesView>(`/api/expenses?range=${range}`) });
  const staff = useQuery({ queryKey: ["employees"], queryFn: () => api.get<Employee[]>("/api/employees") });
  const now = useQuery({ queryKey: ["cash-flow", "today"], queryFn: () => api.get<CashFlowView>("/api/cash-flow?range=today") });
  const petty = useQuery({ queryKey: ["petty-cash"], queryFn: () => api.get<PettyCashDay>("/api/petty-cash") });
  const [kind, setKind] = useState<ExpenseKind | "Bill">("Expense");
  const bills = useQuery({ queryKey: ["purchasing"], queryFn: () => api.get<PurchasingOverview>("/api/purchasing"), enabled: kind === "Bill" });
  const [billId, setBillId] = useState("");
  const [billRef, setBillRef] = useState("");
  const openBills = (bills.data?.creditBills ?? []).filter((b) => b.balance > 0 && !b.cancelled).sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"));
  const bill = openBills.find((b) => String(b.id) === billId);
  const [f, setF] = useState({ category: "", description: "", employeeId: "", amount: "", paidFrom: "1000", paidTo: "", reference: "" });
  // A job expense: which job, and whether the customer pays it, gets it free, or it is only the garage's cost.
  const [forJob, setForJob] = useState(false);
  const [jobId, setJobId] = useState("");
  const [charge, setCharge] = useState<JobCharge>("ChargeCustomer");
  const [billPrice, setBillPrice] = useState("");
  const commission = kind === "Expense" && f.category === "Commission";
  const openJobs = useQuery({ queryKey: ["jobs", "open-for-expense"], queryFn: () => api.get<Page<JobListItem>>("/api/jobs?flag=open&size=100"), enabled: (forJob || f.category === "Commission") && kind === "Expense" });
  const [err, setErr] = useState<ApiError | null>(null);
  const payBill = useMutation({
    mutationFn: () => api.post(`/api/bills/${bill!.id}/pay`, { version: bill!.version, amount: Number(f.amount), paidOn: todayIso(), method: f.paidFrom === "1000" ? "Cash" : "Bank", reference: billRef }),
    onSuccess: () => { for (const k of ["expenses", "cash-flow", "outstanding", "purchasing", "job-purchasing"]) qc.invalidateQueries({ queryKey: [k] }); toast("g", `Paid ${fmt(Number(f.amount))} to ${bill!.supplier}.`); setBillId(""); setBillRef(""); setF({ ...f, amount: "" }); setErr(null); },
    onError: (e) => setErr(e as ApiError),
  });
  const m = useMutation({
    mutationFn: () => api.post("/api/expenses", { kind, date: todayIso(), category: f.category, description: f.description, employeeId: f.employeeId ? Number(f.employeeId) : null, amount: Number(f.amount), paidFrom: Number(f.paidFrom), paidTo: f.paidTo, reference: f.reference,
      ...(kind === "Expense" && (forJob || commission) ? { jobId: jobId ? Number(jobId) : 0, charge: commission ? "CostOnly" : charge, billPrice: commission || charge === "CostOnly" ? null : Number(billPrice || f.amount) } : {}) }),
    onSuccess: () => {
      for (const k of ["expenses", "cash-flow", "outstanding", "invoicing", "finance", "petty-cash"]) qc.invalidateQueries({ queryKey: [k] });
      toast("g", forJob && kind === "Expense" ? "Job expense recorded." : "Payment recorded."); setF({ ...f, description: "", amount: "" }); setBillPrice(""); setErr(null);
    },
    onError: (e) => setErr(e as ApiError),
  });
  const d = data.data;
  if (!d) return <div className="loading">Loading...</div>;
  const worker = d.workers.find((w) => String(w.employeeId) === f.employeeId);
  const total = d.byCategory.reduce((a, c) => a + c.amount, 0) || 1;
  return (
    <>
      <div className="ph"><div><Crumbs items={[["Home", "/"], ["Expenses"]]} /><h1>Expenses and worker payments</h1><p>Every rupee that goes out of the business, recorded once. Each entry goes to the cash flow as money out.</p></div>
        <div className="acts"><RangeSeg value={range} onChange={setRange} />
          <button className="btn" disabled={!d.entries.length} onClick={() => downloadCsv(`money-out-${d.period.from}-to-${d.period.to}.csv`, ["Date", "Time", "Type", "Category", "What", "Paid from", "Recorded by", "Amount"],
            d.entries.map((e) => [e.date, time(e.at), e.kind === "Worker" ? "Worker payment" : e.kind, e.category, e.what, e.paidFrom, e.by, e.amount.toFixed(2)]))}><Download size={17} />Export</button></div></div>
      <div className="grid kpis">
        <div className="panel kpi"><div className="lab"><HandCoins size={17} />Paid out {d.period.label.toLowerCase()}</div><div className="val">{fmt(d.paidOut)}</div><div className="sub">Shown as money out in the cash flow</div></div>
        <div className="panel kpi"><div className="lab"><HardHat size={17} />Worker payments</div><div className="val">{fmt(d.workerPayments)}</div><div className="sub">{d.workerCount} workers, {d.workerEntries} payments</div></div>
        <div className="panel kpi"><div className="lab"><ReceiptText size={17} />Daily expenses</div><div className="val">{fmt(d.daily)}</div><div className="sub">{d.dailyEntries} entries, all with a category</div></div>
        <div className="panel kpi warnk"><div className="lab"><Clock size={17} />Still to pay</div><div className="val warn">{fmt(d.stillToPay)}</div><div className="sub">Workers {fmt(d.workersOwed)}, bills {fmt(d.billsOwed)}</div></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: can(me, "ExpensesRecord") ? "380px minmax(0,1fr) 330px" : "minmax(0,1fr) 330px", alignItems: "start" }}>
        {can(me, "ExpensesRecord") ? (
          <div className="panel" style={{ padding: 20, display: "grid", gap: 14 }}>
            <b style={{ fontSize: 16 }}>Record money out</b>
            <div className="grid" style={{ gridTemplateColumns: "repeat(4,1fr)", gap: 8 }}>
              {([["Expense", "Expense", <ReceiptText size={19} key="e" />], ["Worker", "Worker", <HardHat size={19} key="w" />], ["Salary", "Salary", <UserRound size={19} key="s" />]] as [ExpenseKind, string, React.ReactNode][]).map(([k, l, i]) =>
                <button key={k} className={`methodbtn ${kind === k ? "on" : ""}`} onClick={() => { setKind(k); setErr(null); }}>{i}{l}</button>)}
              {can(me, "SupplierPay") ? <button className={`methodbtn ${kind === "Bill" ? "on" : ""}`} onClick={() => { setKind("Bill"); setErr(null); setF({ ...f, amount: bill ? String(bill.balance) : "" }); }}><Zap size={19} />Bill</button> : null}
            </div>
            {kind === "Bill" ? <>
              <Field label="Shop bill"><select className="inp" value={billId} onChange={(e) => { const b = openBills.find((x) => String(x.id) === e.target.value); setBillId(e.target.value); setF({ ...f, amount: b ? String(b.balance) : "" }); }}>
                <option value="">{bills.isLoading ? "Loading bills..." : openBills.length ? "Choose" : "No shop bill is owed"}</option>
                {openBills.map((b) => <option key={b.id} value={b.id}>{b.supplier}, bill {b.billNo}, {fmt(b.balance)}{b.dueDate ? `, due ${fmtDate(b.dueDate)}` : ""}</option>)}</select></Field>
              {bill ? <div className="sumbox"><div><span>Bill</span><b>{fmt(bill.total)}</b></div><div><span>Paid</span><b>{fmt(bill.paid)}</b></div><div><span>Owed</span><b className="warn">{fmt(bill.balance)}</b></div></div> : null}
              <Field label="Reference or cheque number"><input className="inp" value={billRef} onChange={(e) => setBillRef(e.target.value)} /></Field>
            </> : kind === "Expense" ? <>
              <Field label="Category" error={err?.field === "category" ? err.message : null}><select className="inp" value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value }); if (e.target.value === "Commission") setForJob(true); }}><option value="">Choose</option>{d.categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="What was it for" error={err?.field === "description" ? err.message : null}><input className="inp" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={forJob ? "Wheel alignment" : "Staff lunch"} /></Field>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label={commission ? "Commission paid to" : "Paid to (optional)"} error={err?.field === "paidTo" ? err.message : null}><input className="inp" value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} /></Field>
                <Field label="Bill or reference (optional)" error={err?.field === "reference" ? err.message : null}><input className="inp" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
              </div>
              {commission ? <div className="note b">Commission is a cost of the job. It is never put on the customer's bill and comes off the job's profit.</div> : null}
              <Field label="Is this for a job?"><div className="seg" style={{ display: "flex" }}>
                <button type="button" style={{ flex: 1 }} className={!forJob ? "on" : ""} disabled={commission} onClick={() => setForJob(false)}>No, a garage expense</button>
                <button type="button" style={{ flex: 1 }} className={forJob ? "on" : ""} onClick={() => setForJob(true)}>Yes, for a job</button></div></Field>
              {forJob || commission ? <>
                <Field label="Job" error={err?.field === "jobId" ? err.message : null}><select className="inp" value={jobId} onChange={(e) => setJobId(e.target.value)}>
                  <option value="">{openJobs.isLoading ? "Loading jobs..." : "Choose the vehicle"}</option>
                  {openJobs.data?.items.map((j) => <option key={j.id} value={j.id}>{j.province} {j.plateNo}, {j.jobNo}, {j.customer}</option>)}</select></Field>
                {commission ? null : <Field label="Who pays for it" error={err?.field === "charge" ? err.message : null}><div className="radios" role="radiogroup">
                  {([["ChargeCustomer", "Charge the customer", "Added to the customer bill at the price below"],
                    ["FreeService", "Free service", "Shown on the bill at the normal price, then taken off as a discount"],
                    ["CostOnly", "Job cost only", "Not on any bill. Counted as a cost of this job"]] as [JobCharge, string, string][]).map(([v, l, t]) => (
                    <label key={v} className={`radio ${charge === v ? "on" : ""}`}><input type="radio" name="charge" checked={charge === v} onChange={() => setCharge(v)} /><span><b>{l}</b><em>{t}</em></span></label>))}
                </div></Field>}
                {charge !== "CostOnly" && !commission ? <Field label={charge === "FreeService" ? "Normal price of the service" : "Price on the customer bill"} error={err?.field === "billPrice" ? err.message : null}>
                  <input className="inp" inputMode="decimal" value={billPrice} placeholder={f.amount ? `${f.amount}, the cost` : "Same as the amount paid"} onChange={(e) => setBillPrice(e.target.value.replace(/[^0-9.]/g, ""))} /></Field> : null}
              </> : null}
            </> : <>
              <Field label={kind === "Worker" ? "Worker" : "Staff member"} error={err?.field === "employeeId" ? err.message : null}><select className="inp" value={f.employeeId} onChange={(e) => { const w = d.workers.find((x) => String(x.employeeId) === e.target.value); setF({ ...f, employeeId: e.target.value, amount: kind === "Worker" && w ? String(w.balance) : f.amount }); }}>
                <option value="">Choose</option>{staff.data?.filter((e) => e.isActive).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
              {kind === "Worker" && f.employeeId ? <div className="sumbox"><div><span>Earned</span><b>{fmt(worker?.earned ?? 0)}</b></div><div><span>Paid</span><b>{fmt(worker?.paid ?? 0)}</b></div><div><span>Balance</span><b className="warn">{fmt(worker?.balance ?? 0)}</b></div></div> : null}
            </>}
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="Amount" error={err?.field === "amount" ? err.message : null}><input className="inp" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, "") })} /></Field>
              <Field label="Paid from"><select className="inp" value={f.paidFrom} onChange={(e) => setF({ ...f, paidFrom: e.target.value })}>{kind !== "Bill" ? <option value="1005">Petty cash</option> : null}<option value="1000">Cash in hand</option><option value="1010">Bank</option></select></Field>
            </div>
            {err && !["category", "description", "employeeId", "amount", "jobId", "charge", "billPrice"].includes(err.field ?? "") ? <div className="note r">{err.message}</div> : null}
            {Number(f.amount) > 0 && now.data ? (() => {
              const from = f.paidFrom === "1005" ? petty.data?.closing ?? 0 : f.paidFrom === "1000" ? now.data.cash : now.data.bank;
              const name = f.paidFrom === "1005" ? "Petty cash" : f.paidFrom === "1000" ? "Cash in hand" : "Bank";
              const left = from - Number(f.amount);
              return <div className={`note ${left < 0 ? "a" : "g"}`}><CheckCircle2 size={18} /><div>{name} goes from {fmt(from)} to {fmt(left)}.{kind === "Worker" && worker ? ` ${worker.name.split(" ")[0]}'s balance becomes ${fmt(Math.max(0, worker.balance - Number(f.amount)))}.` : ""}{kind === "Bill" && bill ? ` ${bill.supplier} is owed ${fmt(Math.max(0, bill.balance - Number(f.amount)))} on this bill after.` : ""}</div></div>;
            })() : null}
            {kind === "Bill"
              ? <button className="btn pri big" disabled={!bill || !Number(f.amount) || payBill.isPending} onClick={() => payBill.mutate()}><Check size={18} />Pay the shop</button>
              : <button className="btn pri big" disabled={!Number(f.amount) || m.isPending || (kind === "Expense" && (forJob || commission) && !jobId)} onClick={() => m.mutate()}><Check size={18} />Record payment</button>}
          </div>
        ) : null}
        <div className="panel">
          <div className="hd"><h3>{range === "today" ? `Today, ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Colombo" })}` : d.period.label}</h3><div className="r">{d.entries.length} entries <b className="ink">{fmt(d.paidOut)}</b></div></div>
          {d.entries.length === 0 ? <div className="empty">Nothing paid out yet.</div> : <div className="tw"><table className="t">
            <thead><tr><th>{range === "today" ? "Time" : "Date"}</th><th>What</th><th className="r">LKR</th></tr></thead>
            <tbody>{d.entries.slice(0, 40).map((e) => <tr key={e.id}><td className="muted" style={{ whiteSpace: "nowrap" }}>{range === "today" ? time(e.at) : shortDay(e.date + "T12:00:00+05:30")}</td>
              <td><div className="row"><span className={`tile sm ${e.kind === "Expense" ? "light" : ""}`}>{e.kind === "Worker" ? <HardHat size={16} /> : e.kind === "Salary" ? <UserRound size={16} /> : <ReceiptText size={16} />}</span>
                <div><b>{e.what}</b><div className="muted sm">{e.kind === "Worker" ? "Worker payment" : e.category}, from {e.paidFrom.toLowerCase()}{e.by ? `, by ${e.by.split(" ")[0]}` : ""}</div></div></div></td>
              <td className="r" style={{ whiteSpace: "nowrap" }}><b>{fmt(e.amount)}</b></td></tr>)}</tbody>
          </table></div>}
          {d.byCategory.length ? <div style={{ padding: "14px 20px" }}><b>{d.period.label} by category</b>
            <div className="stagebar" style={{ margin: "10px 0" }}>{d.byCategory.map((c, i) => <i key={c.name} style={{ flex: c.amount / total, background: CAT_COLOURS[i % 8] }} />)}</div>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: "6px 20px" }}>{d.byCategory.map((c, i) => <div key={c.name} className="row" style={{ justifyContent: "space-between" }}><span className="row" style={{ gap: 8 }}><i className="legendsq" style={{ background: CAT_COLOURS[i % 8] }} />{c.name}</span><b>{fmt(c.amount)}</b></div>)}</div></div> : null}
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          {petty.data ? <PettyCashPanel p={petty.data} /> : null}
          <div className="panel"><div className="hd"><h3>Still to pay</h3><div className="r"><Chip kind="a">{fmt(d.stillToPay)}</Chip></div></div>
            {d.stillToPayList.length === 0 ? <div className="empty">Nothing owed.</div> : d.stillToPayList.map((s) => <div key={s.name} className="lrow"><div><b>{s.name}</b><div className="muted sm">{s.note}</div></div><b>{fmt(s.amount)}</b></div>)}</div>
          <div className="panel"><div className="hd"><h3>Worker balances</h3></div>
            {d.workers.length === 0 ? <div className="empty">No worker is owed job pay.</div> : d.workers.map((w) => <div key={w.employeeId} className="lrow"><span className="row"><Avatar name={w.name} size={30} />{w.name.split(" ")[0]}</span><b>{fmt(w.balance)}</b></div>)}</div>
        </div>
      </div>
    </>
  );
}

export function OutstandingPage() {
  const nav = useNavigate();
  const data = useQuery({ queryKey: ["outstanding"], queryFn: () => api.get<OutstandingView>("/api/outstanding") });
  const o = data.data;
  if (!o) return <div className="loading">Loading...</div>;
  const t = o.totals;
  const pct = (n: number) => (t.total ? Math.round((100 * n) / t.total) : 0);
  const today = todayIso();
  return (
    <>
      <div className="ph"><div><Crumbs items={[["Home", "/"], ["Outstanding"]]} /><h1>Outstanding</h1><p>What is owed to the business, and what the business owes, on one page.</p></div>
        <div className="acts"><button className="btn" onClick={() => downloadCsv(`outstanding-${todayIso()}.csv`, ["Side", "Name", "0 to 30 days", "31 to 60", "61 to 90", "Over 90", "Due", "Total"],
          [...o.ages.map((a) => ["Owed to us", a.from, a.d30.toFixed(2), a.d60.toFixed(2), a.d90.toFixed(2), a.over90.toFixed(2), "", a.total.toFixed(2)]),
           ...o.weOweRows.map((r) => ["We owe", r.name, "", "", "", "", r.due ?? r.note ?? "", r.amount.toFixed(2)])])}><Download size={17} />Export</button></div></div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <div className="panel kpi"><div className="lab"><TrendingUp size={17} />Owed to us</div><div className="val pos">{fmt(o.owedToUs)}</div><div className="sub">Insurers {fmt(o.insurers)}, customers {fmt(o.customers)}</div></div>
        <div className="panel kpi"><div className="lab"><TrendingDown size={17} />We owe</div><div className="val">{fmt(o.weOwe)}</div><div className="sub">Shops {fmt(o.suppliers)}, workers {fmt(o.workers)}</div></div>
        <div className="panel kpi"><div className="lab"><CalendarDays size={17} />Next 14 days</div>
          <div className="row" style={{ gap: 30 }}><div><div className="sub">Coming in</div><div className="val" style={{ marginTop: 0 }}>{fmt(o.comingIn14)}</div></div><div><div className="sub">Going out</div><div className="val" style={{ marginTop: 0 }}>{fmt(o.goingOut14)}</div></div></div>
          <div className="sub">Cheques dated, and shop bills due</div></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", alignItems: "start" }}>
        <div className="panel">
          <div className="hd"><h3>Owed to us, by age</h3><div className="r">Click a row to see each invoice</div></div>
          {o.ages.length === 0 ? <div className="empty">Nothing is owed to the business.</div> : <>
            <div className="tw"><table className="t">
              <thead><tr><th>From</th><th className="r">0 to 30 days</th><th className="r">31 to 60</th><th className="r">61 to 90</th><th className="r">Over 90</th><th className="r">Total</th></tr></thead>
              <tbody>{o.ages.map((a) => <tr key={a.from} className="click" onClick={() => nav("/invoices?state=open")}><td><b>{a.from}</b><div className="muted sm">{a.invoices} {a.invoices === 1 ? "invoice" : "invoices"}</div></td>
                {[a.d30, a.d60, a.d90, a.over90].map((n, i) => <td key={i} className="r">{n ? (i >= 2 ? <Chip kind={i === 3 ? "r" : "a"}>{fmt(n)}</Chip> : fmt(n)) : <span className="muted">-</span>}</td>)}
                <td className="r"><b>{fmt(a.total)}</b></td></tr>)}
                <tr className="hl"><td><b>Total owed to us</b></td>{[t.d30, t.d60, t.d90, t.over90].map((n, i) => <td key={i} className="r"><b>{n ? fmt(n) : "-"}</b></td>)}<td className="r"><b>{fmt(t.total)}</b></td></tr></tbody>
            </table></div>
            <div style={{ padding: "14px 20px" }}>
              <div className="stagebar">{t.d30 ? <i style={{ flex: t.d30, background: "#8CC63F" }} /> : null}{t.d60 ? <i style={{ flex: t.d60, background: "#DB9A2B" }} /> : null}{t.d90 + t.over90 ? <i style={{ flex: t.d90 + t.over90, background: "#D2574E" }} /> : null}</div>
              <div className="row muted" style={{ gap: 22, marginTop: 8 }}><span>{pct(t.d30)}% under 30 days</span><span>{pct(t.d60)}% 31 to 60 days</span><span>{pct(t.d90 + t.over90)}% over 60 days</span></div>
              {o.oldest ? <div className="note a" style={{ marginTop: 12 }}><Clock size={18} /><div><b>{o.oldest.split(".")[0]}.</b>{o.oldest.slice(o.oldest.indexOf(".") + 1)}</div></div> : null}
            </div>
          </>}
        </div>
        <div className="panel">
          <div className="hd"><h3>We owe</h3><div className="r">Sorted by due date</div></div>
          {o.weOweRows.length === 0 ? <div className="empty">The business owes nothing.</div> : <div className="tw"><table className="t">
            <thead><tr><th>Owed to</th><th>Due</th><th className="r">LKR</th></tr></thead>
            <tbody>{o.weOweRows.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td>{r.due ? (r.due <= today ? <Chip kind="a">{dayName(r.due)}</Chip> : <span className="muted">{dayName(r.due)}</span>) : <span className="muted">{r.note}</span>}</td><td className="r"><b>{fmt(r.amount)}</b></td></tr>)}
              <tr className="hl"><td colSpan={2}><b>Total we owe</b></td><td className="r"><b>{fmt(o.weOwe)}</b></td></tr></tbody>
          </table></div>}
        </div>
      </div>
    </>
  );
}

/** Reports show whole rupees. The ledger keeps cents. */
const dayName = (iso: string) => new Date(iso + "T00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export function CashFlowPage() {
  const me = useMe();
  const qc = useQueryClient();
  const [range, setRange] = useState("week");
  const [moving, setMoving] = useState(false);
  const data = useQuery({ queryKey: ["cash-flow", range], queryFn: () => api.get<CashFlowView>(`/api/cash-flow?range=${range}`) });
  const owed = useQuery({ queryKey: ["outstanding"], queryFn: () => api.get<OutstandingView>("/api/outstanding") });
  const cheque = useMutation({
    mutationFn: ({ id, version, to }: { id: number; version: number; to: "deposit" | "bounced" }) => api.post(`/api/receipts/${id}/${to}`, { version }),
    onSuccess: (_, v) => { for (const k of ["cash-flow", "outstanding", "invoice"]) qc.invalidateQueries({ queryKey: [k] }); toast("g", v.to === "deposit" ? "Cheque deposited." : "Cheque marked as returned. The amount is owed again."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  const c = data.data;
  if (!c) return <div className="loading">Loading...</div>;
  const days = c.days.length > 14 ? c.days.slice(-14) : c.days;
  const peak = Math.max(1, ...days.map((d) => Math.max(d.in, d.out)));
  const step = niceStep(peak / 2);
  const top = Math.max(step * 2, Math.ceil(peak / step) * step);
  const other = Math.round((c.closing - c.opening - c.insurersIn - c.customersIn + c.suppliersOut + c.workersOut + c.expensesOut - c.ownerNet) * 100) / 100;
  const lines: [string, number, boolean][] = [["Opening balance", c.opening, false], ["Insurance company payments", c.insurersIn, true], ["Customer payments", c.customersIn, true],
    ["Shop payments", -c.suppliersOut || 0, false], ["Worker and salary payments", -c.workersOut || 0, false], ["Daily expenses", -c.expensesOut || 0, false]];
  if (c.ownerNet) lines.push(["Owner's money in or out", c.ownerNet, c.ownerNet > 0]);
  if (other) lines.push(["Returned cheques and other", other, false]);
  const today = todayIso();
  const next = c.cheques.find((q) => q.dated);
  return (
    <>
      <div className="ph"><div><Crumbs items={[["Home", "/"], ["Accounts"]]} /><h1>Cash flow</h1><p>Money in and out, and where it is now.</p></div>
        <div className="acts"><RangeSeg value={range} onChange={setRange} />
          {can(me, "ExpensesRecord") || can(me, "OwnerMoney") ? <button className="btn" onClick={() => setMoving(true)}><ArrowLeftRight size={17} />Move money</button> : null}
          <button className="btn" onClick={() => downloadCsv(`cash-flow-${c.period.from}-to-${c.period.to}.csv`, ["Date", "Money in", "Money out"], c.days.map((d) => [d.date, d.in.toFixed(2), d.out.toFixed(2)]))}><Download size={17} />Export</button></div></div>
      <div className="grid kpis">
        <div className="panel kpi"><div className="lab"><Wallet size={17} />Cash and bank now</div><div className={`val ${c.cashAndBank < 0 ? "neg" : ""}`}>{fmt(c.cashAndBank)}</div><div className="sub">Started the period at {fmt(c.opening)}</div></div>
        <div className="panel kpi"><div className="lab"><TrendingUp size={17} />Money in</div><div className="val pos">{fmt(c.moneyIn)}</div><div className="sub">Insurers {fmt(c.insurersIn)}, customers {fmt(c.customersIn)}</div></div>
        <div className="panel kpi"><div className="lab"><TrendingDown size={17} />Money out</div><div className="val">{fmt(c.moneyOut)}</div><div className="sub">Shops, workers and expenses</div></div>
        <div className="panel kpi"><div className="lab"><Landmark size={17} />Cheques to deposit</div><div className="val">{fmt(c.chequesInHand)}</div><div className="sub">{c.cheques.length} {c.cheques.length === 1 ? "cheque" : "cheques"}{next?.dated ? (next.dated <= today ? ", one can be banked now" : `, next on ${new Date(next.dated + "T00:00").toLocaleDateString("en-GB", { weekday: "long" })}`) : ""}</div></div>
      </div>
      {c.cashAndBank < 0 ? <div className="note a"><Info size={18} /><div><b>Cash and bank show less than zero.</b> Record the cash in hand and bank balance the business started with, using Move money, then owner's money in.</div></div> : null}
      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) 420px", alignItems: "start" }}>
        <div className="panel">
          <div className="hd"><h3>Daily money in and out</h3><div className="r row" style={{ gap: 14 }}><span className="row" style={{ gap: 6 }}><i className="legendsq" style={{ background: "#8CC63F" }} />In</span><span className="row" style={{ gap: 6 }}><i className="legendsq" style={{ background: "#1D242B" }} />Out</span><span>LKR thousands</span></div></div>
          <div className="chartbox">
            <div className="gridline" style={{ bottom: "100%" }}><span>{fmt(top / 1000)}</span></div>
            <div className="gridline" style={{ bottom: "50%" }}><span>{fmt(top / 2000)}</span></div>
            <div className="bars" role="img" aria-label="Money in and out by day">
              {days.map((d) => <div key={d.date} className="barday" title={`${dayName(d.date)}: in ${fmt(d.in)}, out ${fmt(d.out)}`}>
                <div className="barpair"><i style={{ height: `${(100 * d.in) / top}%`, background: "#8CC63F" }} /><i style={{ height: `${(100 * d.out) / top}%`, background: "#1D242B" }} /></div>
                <span>{new Date(d.date + "T00:00").toLocaleDateString("en-GB", days.length > 8 ? { day: "numeric" } : { weekday: "short", day: "numeric" })}</span></div>)}
            </div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", padding: "4px 20px 18px" }}>
            <div className="note g"><CheckCircle2 size={18} />Every receipt, shop bill, worker payment and expense reaches the cash book on its own.</div>
            {owed.data?.oldest ? <div className="note a"><Clock size={18} />{owed.data.oldest}</div> : <div className="note b"><Info size={18} />Cheques count as money in when they are deposited.</div>}
          </div>
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel" style={{ padding: "16px 20px" }}>
            <b style={{ fontSize: 16 }}>{c.period.label}</b>
            {lines.map(([n, v, plus]) => <div key={n} className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line2)" }}><span>{n}</span><b className={plus && v ? "pos" : ""}>{plus && v ? "+" : ""}{fmt(v)}</b></div>)}
            <div className="row" style={{ justifyContent: "space-between", paddingTop: 10 }}><b style={{ fontSize: 16 }}>Closing balance</b><b style={{ fontSize: 16 }}>{fmt(c.closing)}</b></div>
          </div>
          <div className="panel" style={{ padding: "16px 20px" }}>
            <b style={{ fontSize: 16 }}>Where the money is</b>
            <div className="row" style={{ justifyContent: "space-between", padding: "10px 0" }}><span className="row"><Landmark size={18} />Bank</span><b>{fmt(c.bank)}</b></div>
            <div className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}><span className="row"><Banknote size={18} />Cash in hand</span><b>{fmt(c.cash)}</b></div>
          </div>
          <div className="panel">
            <div className="hd"><h3>Cheques to deposit</h3></div>
            {c.cheques.length === 0 ? <div className="empty">No cheques in hand.</div> : c.cheques.map((q) => {
              const early = (q.dated ?? "") > today;
              return (
                <div key={q.receiptId} className="lrow"><div><b>{q.from}</b><div className="muted sm">Dated {q.dated ? dayName(q.dated) : "-"}, {q.bank} {q.chequeNo}</div></div>
                  <div style={{ textAlign: "right" }}><b>{fmt(q.amount)}</b>{can(me, "ReceiptsRecord") ? <div className="row" style={{ gap: 6, marginTop: 4, justifyContent: "flex-end" }}>
                    <button className="btn sm" disabled={cheque.isPending} onClick={() => cheque.mutate({ id: q.receiptId, version: q.version, to: "bounced" })}>Returned</button>
                    {early ? null : <button className="btn sm pri" disabled={cheque.isPending} onClick={() => cheque.mutate({ id: q.receiptId, version: q.version, to: "deposit" })}>Deposited</button>}</div> : null}</div></div>
              );
            })}
          </div>
        </div>
      </div>
      {moving ? <MoveMoney cash={c.cash} bank={c.bank} onClose={() => setMoving(false)} /> : null}
    </>
  );
}

function niceStep(n: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, n))));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= n) ?? 10 * p;
}

function MoveMoney({ cash, bank, onClose }: { cash: number; bank: number; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const kinds: [string, string, string][] = [
    ...(can(me, "OwnerMoney") ? [["OwnerIn", "Owner puts money in", "Also used once for the cash the business started with"], ["OwnerOut", "Owner takes cash", "Comes out of cash in hand"]] as [string, string, string][] : []),
    ...(can(me, "ExpensesRecord") ? [["CashToBank", "Cash banked", `Cash in hand now ${fmt(cash)}`], ["BankToCash", "Cash drawn from the bank", `Bank now ${fmt(bank)}`]] as [string, string, string][] : []),
  ];
  const [kind, setKind] = useState(kinds[0][0]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<ApiError | null>(null);
  const m = useMutation({
    mutationFn: () => api.post("/api/cash-moves", { kind, date: todayIso(), amount: Number(amount), note }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["cash-flow"] }); toast("g", "Recorded."); onClose(); },
    onError: (e) => setErr(e as ApiError),
  });
  return (
    <Modal title="Move money" onClose={onClose} width={480}>
      <div style={{ display: "grid", gap: 12 }}>
        <p className="muted">Money that is not income or a cost. It changes where the money is, and is kept in the audit log.</p>
        <div style={{ display: "grid", gap: 8 }}>{kinds.map(([k, l, sub]) => <label key={k} className={`typecard ${kind === k ? "on" : ""}`} style={{ cursor: "pointer" }}>
          <input type="radio" className="sr" name="move" checked={kind === k} onChange={() => { setKind(k); setErr(null); }} /><div><b>{l}</b><div className="muted sm">{sub}</div></div></label>)}</div>
        <Field label="Amount" error={err?.field === "amount" ? err.message : null}><input className="inp" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></Field>
        <Field label="Note"><input className="inp" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Deposit slip number" /></Field>
        {err && err.field !== "amount" ? <div className="note r">{err.message}</div> : null}
        <div className="row"><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!Number(amount) || m.isPending} onClick={() => m.mutate()}>Record</button></div>
      </div>
    </Modal>
  );
}

/**
 * Petty cash for today. The garage keeps a fixed float; small expenses come out of it and it is topped up from cash in
 * hand back to the float. Anything over the float can be put back to cash in hand.
 */
function PettyCashPanel({ p }: { p: PettyCashDay }) {
  const me = useMe();
  const qc = useQueryClient();
  const move = useMutation({
    mutationFn: (x: { kind: "CashToPetty" | "PettyToCash"; amount: number }) => api.post("/api/cash-moves", { kind: x.kind, date: todayIso(), amount: x.amount, note: "" }),
    onSuccess: (_, x) => {
      ["petty-cash", "cash-flow", "expenses", "money-kpis"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast("g", x.kind === "CashToPetty" ? `Petty cash topped up by ${fmt(x.amount)}.` : `${fmt(x.amount)} put back to cash in hand.`);
    },
    onError: (e) => toast("r", (e as Error).message),
  });
  const over = p.float > 0 ? Math.max(0, p.closing - p.float) : 0;
  return (
    <div className="panel">
      <div className="hd"><h3>Petty cash today</h3><div className="r"><b>{fmt(p.closing)}</b></div></div>
      <div style={{ padding: "4px 20px 12px" }}>
        {[["Float", p.float], ["Start of the day", p.opening], ["Topped up", p.toppedUp], ["Spent", p.spent]].map(([k, v]) => (
          <div key={k as string} className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}><span className="muted">{k}</span><span>{fmt(v as number)}</span></div>))}
        {p.float === 0 ? <div className="muted sm" style={{ marginTop: 6 }}>Set the petty cash float in Settings to see how much to top up each day.</div> : null}
        {can(me, "ExpensesRecord") && p.topUpNeeded > 0 ? (
          <button className="btn pri" style={{ width: "100%", marginTop: 10 }} disabled={move.isPending || p.cashInHand < p.topUpNeeded}
            onClick={() => move.mutate({ kind: "CashToPetty", amount: p.topUpNeeded })}>Top up {fmt(p.topUpNeeded)} from cash in hand</button>) : null}
        {can(me, "ExpensesRecord") && p.topUpNeeded > 0 && p.cashInHand < p.topUpNeeded ? <div className="muted sm" style={{ marginTop: 6 }}>Cash in hand has only {fmt(p.cashInHand)}.</div> : null}
        {can(me, "ExpensesRecord") && over > 0 ? (
          <button className="btn" style={{ width: "100%", marginTop: 10 }} disabled={move.isPending} onClick={() => move.mutate({ kind: "PettyToCash", amount: over })}>Put {fmt(over)} over the float back to cash in hand</button>) : null}
      </div>
      {p.lines.length ? <div style={{ borderTop: "1px solid var(--line)" }}>{p.lines.map((l, i) => (
        <div key={i} className="lrow"><div><b>{l.what}</b><div className="muted sm">{new Date(l.at).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Colombo" })}{l.by ? `, ${l.by.split(" ")[0]}` : ""}</div></div>
          <b className={l.out ? "neg" : "pos"}>{l.out ? `-${fmt(l.out)}` : `+${fmt(l.in)}`}</b></div>))}</div> : null}
    </div>
  );
}
