import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import type { ActivityItem, BackupDevice, DocumentType, Employee, Insurer, Profile, Role, Trade, UserRow } from "../types";
import { Chip, Field, ROLE, TRADE, can, fmt, fmtDateTime, toast, useMe } from "../ui";
import { Crumbs } from "../ui";

export function SettingsPage() {
  const me = useMe();
  return (
    <>
      <div className="ph"><div><Crumbs items={[["Home", "/"], ["Settings"]]} /><h1>Settings</h1><p>Garage details, insurers, logins and the office PC copy.</p></div></div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {can(me, "SettingsManage") ? <ProfileCard /> : null}
          {can(me, "SettingsManage") ? <><LogoCard /><LogoCard slot={4} /><LogoCard slot={2} /><LogoCard slot={3} /><LogoCard slot={5} /></> : null}
          {can(me, "InsurersManage") ? <Insurers /> : null}
          {can(me, "SettingsManage") ? <DocTypes /> : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {can(me, "UsersManage") ? <Users /> : null}
          {can(me, "SettingsManage") ? <BackupDevices /> : null}
          {can(me, "SettingsManage") ? <InventoryItems /> : null}
        </div>
      </div>
      {can(me, "AuditView") ? <ActivityLog /> : null}
    </>
  );
}

/** The owner's log of everything done in the garage, newest first. */
function ActivityLog() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [jobNo, setJobNo] = useState("");
  const [term, setTerm] = useState("");
  const [pages, setPages] = useState<ActivityItem[][]>([]);
  useEffect(() => { const t = setTimeout(() => setTerm(jobNo.trim()), 300); return () => clearTimeout(t); }, [jobNo]);
  const qs = (before?: number) => new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}), ...(term ? { jobNo: term } : {}), ...(before ? { before: String(before) } : {}), take: "100" }).toString();
  const first = useQuery({ queryKey: ["activity-log", from, to, term], queryFn: () => api.get<ActivityItem[]>(`/api/activity-log?${qs()}`) });
  useEffect(() => setPages([]), [from, to, term]);
  const rows = [...(first.data ?? []), ...pages.flat()];
  const more = async () => { const last = rows[rows.length - 1]; if (!last) return; const next = await api.get<ActivityItem[]>(`/api/activity-log?${qs(last.id)}`); setPages([...pages, next]); };
  const lastPage = pages.length ? pages[pages.length - 1] : first.data ?? [];
  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="hd"><h3>Activity log</h3><span className="muted sm">Who did what, on every job and setting</span>
        <div className="r row" style={{ gap: 8 }}>
          <input className="cell-in" style={{ width: 150 }} placeholder="Job number" value={jobNo} onChange={(e) => setJobNo(e.target.value)} aria-label="Job number" />
          <input className="cell-in" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <input className="cell-in" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </div></div>
      {first.isLoading ? <div className="loading">Loading...</div> : rows.length === 0 ? <div className="empty">Nothing recorded for this filter.</div> : (
        <div className="tw"><table className="t compact">
          <thead><tr><th style={{ width: 150 }}>When</th><th style={{ width: 170 }}>Who</th><th>What</th><th style={{ width: 140 }}>Vehicle</th></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.id}><td className="muted">{fmtDateTime(a.at)}</td><td>{a.userName ?? "System"}</td><td>{a.text}</td>
              <td>{a.jobId && a.plateNo ? <Link to={`/jobs/${a.jobId}`}>{a.province} {a.plateNo}</Link> : null}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {lastPage.length === 100 ? <div style={{ padding: 12, textAlign: "center" }}><button className="btn sm" onClick={() => void more()}>Show older</button></div> : null}
    </div>
  );
}

function ProfileCard() {
  const qc = useQueryClient();
  const p = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile>("/api/settings/profile") });
  const [form, setForm] = useState<Profile | null>(null);
  useEffect(() => { if (p.data) setForm(p.data); }, [p.data]);
  const save = useMutation({
    mutationFn: () => api.put<Profile>("/api/settings/profile", { ...form, defaultCustomerPercent: Number(form!.defaultCustomerPercent), targetMarginPercent: Number(form!.targetMarginPercent),
      nextJobNo: Number(form!.nextJobNo) || null, pettyCashFloat: Number(form!.pettyCashFloat || 0), nextQuoteNo: Number(form!.nextQuoteNo) || null,
      paintRatePerPanel: Number(form!.paintRatePerPanel || 0) }),
    onSuccess: (d) => { qc.setQueryData(["profile"], d); qc.invalidateQueries({ queryKey: ["me"] }); toast("g", "Garage details saved."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  if (!form) return <div className="panel loading">Loading...</div>;
  const f = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value } as Profile);
  return (
    <div className="panel" style={{ padding: 18, display: "grid", gap: 12 }}>
      <h3 style={{ fontSize: 15 }}>Garage details</h3>
      <Field label="Garage name"><input className="inp" value={form.name} onChange={f("name")} /></Field>
      <Field label="Address"><input className="inp" value={form.address} onChange={f("address")} /></Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Phone numbers"><input className="inp" value={form.phones} onChange={f("phones")} /></Field>
        <Field label="Email"><input className="inp" value={form.email} onChange={f("email")} /></Field>
        <Field label="Registration number"><input className="inp" value={form.registrationNo} onChange={f("registrationNo")} /></Field>
        <Field label="Customer share on OA lines (%)"><input className="inp" inputMode="decimal" value={form.defaultCustomerPercent} onChange={f("defaultCustomerPercent")} /></Field>
        <Field label="Target margin on parts (%)"><input className="inp" inputMode="decimal" value={form.targetMarginPercent} onChange={f("targetMarginPercent")} /></Field>
        <Field label="Petty cash float"><input className="inp" inputMode="decimal" value={form.pettyCashFloat} onChange={f("pettyCashFloat")} /></Field>
        <Field label="Painter's rate per panel"><input className="inp" inputMode="decimal" value={form.paintRatePerPanel} onChange={f("paintRatePerPanel")} /></Field>
      </div>
      <h3 style={{ fontSize: 15, marginTop: 6 }}>How this garage works</h3>
      <label className="row" style={{ gap: 10, alignItems: "flex-start" }}><input type="checkbox" style={{ marginTop: 3 }} checked={form.technicianLogins} onChange={(e) => setForm({ ...form, technicianLogins: e.target.checked })} />
        <span><b>Technicians sign in</b><span className="muted sm" style={{ display: "block" }}>Off: the workshop manager keeps the work order for them and they don't get logins. Switching it off signs out any technician.</span></span></label>
      <label className="row" style={{ gap: 10, alignItems: "flex-start" }}><input type="checkbox" style={{ marginTop: 3 }} checked={form.finishPhotosBeforeInvoice} onChange={(e) => setForm({ ...form, finishPhotosBeforeInvoice: e.target.checked })} />
        <span><b>Finish photos before the invoice</b><span className="muted sm" style={{ display: "block" }}>No invoice until the service advisor or workshop manager uploads the photos of the finished vehicle.</span></span></label>
      <h3 style={{ fontSize: 15, marginTop: 6 }}>Job numbers</h3>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Prefix"><input className="inp" maxLength={10} value={form.jobNoPrefix} onChange={(e) => setForm({ ...form, jobNoPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></Field>
        <Field label="Next job number"><input className="inp" inputMode="numeric" value={form.nextJobNo} onChange={(e) => setForm({ ...form, nextJobNo: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></Field>
      </div>
      <div className="muted sm">The next job opened will be {form.jobNoPrefix || "GAL"}/INS/{form.nextJobNo || 1} for an insurance job or {form.jobNoPrefix || "GAL"}/PER/{form.nextJobNo || 1} for a personal one. Insurance, personal and mechanical jobs share one running number. Set it to carry on from the garage's own book.</div>
      <h3 style={{ fontSize: 15, marginTop: 6 }}>Parts quotation</h3>
      <div className="muted sm">The insurer does not take a parts price from the garage itself, so parts quotations print in the parts dealer's name and with the dealer's own running number. Leave the name empty to print the garage's details instead.</div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Dealer name"><input className="inp" maxLength={100} value={form.quoteName} onChange={f("quoteName")} placeholder="Auto Zone Lanka" /></Field>
        <Field label="Hot line"><input className="inp" maxLength={60} value={form.quotePhone} onChange={f("quotePhone")} /></Field>
        <Field label="Address"><input className="inp" maxLength={200} value={form.quoteAddress} onChange={f("quoteAddress")} /></Field>
        <Field label="Email"><input className="inp" maxLength={100} value={form.quoteEmail} onChange={f("quoteEmail")} /></Field>
        <Field label="Business reg. no."><input className="inp" maxLength={40} value={form.quoteRegNo} onChange={f("quoteRegNo")} /></Field>
        <Field label="Next quotation number"><input className="inp" inputMode="numeric" value={form.nextQuoteNo} onChange={(e) => setForm({ ...form, nextQuoteNo: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></Field>
      </div>
      <Field label="Line under the table"><input className="inp" maxLength={200} value={form.quoteFooter} onChange={f("quoteFooter")} placeholder="Importers and dealers in brand new and used Japanese spare parts" /></Field>
      <h3 style={{ fontSize: 15, marginTop: 6 }}>Sign in page</h3>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Line under the logo"><input className="inp" maxLength={80} value={form.signInTagline} onChange={f("signInTagline")} placeholder="Restore | Repair | Refine" /></Field>
        <Field label="What the garage does, separated by commas"><input className="inp" maxLength={200} value={form.signInServices} onChange={f("signInServices")} placeholder="Accident repairs, Painting, Mechanical" /></Field>
      </div>
      <h3 style={{ fontSize: 15, marginTop: 6 }}>Letters to insurers</h3>
      <p className="muted sm" style={{ margin: 0 }}>Printed on the claim release, advance payment and towing letters, so the insurer pays the garage. The garage's own letters are signed by the person below.</p>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Account name"><input className="inp" value={form.bankAccountName} onChange={f("bankAccountName")} placeholder={form.name} /></Field>
        <Field label="Account number"><input className="inp" value={form.bankAccountNo} onChange={f("bankAccountNo")} /></Field>
        <Field label="Bank"><input className="inp" value={form.bankName} onChange={f("bankName")} placeholder="Commercial Bank" /></Field>
        <Field label="Branch"><input className="inp" value={form.bankBranch} onChange={f("bankBranch")} /></Field>
        <Field label="Garage letters signed by"><input className="inp" value={form.letterSignatory} onChange={f("letterSignatory")} /></Field>
        <Field label="Title"><input className="inp" value={form.letterSignatoryTitle} onChange={f("letterSignatoryTitle")} placeholder="Proprietor" /></Field>
      </div>
      <button className="btn pri" style={{ justifySelf: "start" }} disabled={save.isPending} onClick={() => save.mutate()}>Save details</button>
    </div>
  );
}

function InsurerRow({ i }: { i: Insurer }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState(i.address);
  const save = useMutation({
    mutationFn: () => api.put<Insurer>(`/api/insurers/${i.id}`, { name: i.name, address, isActive: i.isActive }),
    onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ["insurers"] }); toast("g", "Address saved."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <tr><td>
      <div className="row" style={{ justifyContent: "space-between" }}><span>{i.name}</span>
        <button className="linkbtn" onClick={() => { setAddress(i.address); setOpen(!open); }}>{i.address ? "Address" : "Add address"}</button></div>
      {!open && i.address ? <div className="muted sm" style={{ whiteSpace: "pre-line" }}>{i.address.split("\n").slice(1).join(", ")}</div> : null}
      {open ? <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
        <textarea className="inp" rows={4} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={"Company name\nStreet\nCity"} aria-label={`${i.name} address`} />
        <div className="row"><button className="btn sm pri" disabled={save.isPending} onClick={() => save.mutate()}>Save address</button><button className="btn sm" onClick={() => setOpen(false)}>Cancel</button></div>
      </div> : null}
    </td></tr>
  );
}

function Insurers() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["insurers"], queryFn: () => api.get<Insurer[]>("/api/insurers") });
  const [name, setName] = useState("");
  const add = useMutation({
    mutationFn: () => api.post<Insurer>("/api/insurers", { name }),
    onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["insurers"] }); toast("g", "Insurer added."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel">
      <div className="hd"><h3>Insurers</h3><div className="r">{list.data?.length ?? 0}</div></div>
      <table className="t"><tbody>{list.data?.map((i) => <InsurerRow key={i.id} i={i} />)}</tbody></table>
      <form className="row" style={{ padding: 14 }} onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <input className="inp" placeholder="Insurer name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn pri" disabled={!name.trim() || add.isPending}>Add</button>
      </form>
    </div>
  );
}

function Users() {
  const me = useMe();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["users"], queryFn: () => api.get<UserRow[]>("/api/users") });
  const staff = useQuery({ queryKey: ["employees"], queryFn: () => api.get<Employee[]>("/api/employees") });
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile>("/api/settings/profile") });
  const techOff = profile.data?.technicianLogins === false;
  const [form, setForm] = useState({ username: "", displayName: "", role: "FrontDesk" as Role, password: "", employeeId: "" });
  const [err, setErr] = useState<ApiError | null>(null);
  const add = useMutation({
    mutationFn: () => api.post<UserRow>("/api/users", { ...form, employeeId: form.employeeId ? Number(form.employeeId) : null }),
    onSuccess: () => { setForm({ username: "", displayName: "", role: "FrontDesk", password: "", employeeId: "" }); setErr(null); qc.invalidateQueries({ queryKey: ["users"] }); toast("g", "Login created."); },
    onError: (e) => setErr(e as ApiError),
  });
  const active = useMutation({
    mutationFn: ({ id, on }: { id: number; on: boolean }) => api.post(`/api/users/${id}/active`, { active: on }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (e) => toast("r", (e as Error).message),
  });
  const link = useMutation({
    mutationFn: ({ id, employeeId }: { id: number; employeeId: number | null }) => api.post(`/api/users/${id}/staff`, { employeeId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast("g", "Login linked."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel">
      <div className="hd"><h3>Staff logins</h3><div className="r">{list.data?.filter((u) => u.isActive).length ?? 0} active</div></div>
      <table className="t"><thead><tr><th>Name</th><th>Username</th><th>Position</th><th>Staff member</th><th /></tr></thead><tbody>
        {list.data?.map((u) => (
          <tr key={u.id}><td><b>{u.displayName}</b></td><td className="muted">{u.username}</td><td>{ROLE[u.role]}</td>
            <td>{u.role === "Technician" || u.employeeId ? <select className="cell-in" style={{ width: 150 }} aria-label="Staff member" value={u.employeeId ?? ""}
              onChange={(e) => link.mutate({ id: u.id, employeeId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Not linked</option>{staff.data?.filter((e) => e.isActive || e.id === u.employeeId).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select> : <span className="muted">-</span>}</td>
            <td className="r">{u.isActive ? <Chip kind="g">Active</Chip> : <Chip kind="n">Switched off</Chip>}{" "}
              {u.id !== me.id ? <button className="btn sm" onClick={() => active.mutate({ id: u.id, on: !u.isActive })}>{u.isActive ? "Switch off" : "Switch on"}</button> : null}</td></tr>
        ))}
      </tbody></table>
      <form style={{ padding: 14, display: "grid", gap: 10, borderTop: "1px solid var(--line)" }} onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <b>Add a login</b>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Name" error={err?.field === "displayName" ? err.message : null}><input className="inp" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
          <Field label="Username" error={err?.field === "username" ? err.message : null}><input className="inp" value={form.username} autoComplete="off" onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Position"><select className="inp" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {(Object.keys(ROLE) as Role[]).filter((r) => !(techOff && r === "Technician")).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</select></Field>
          <Field label="First password" error={err?.field === "password" ? err.message : null}><input className="inp" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          {form.role === "Technician" ? <Field label="Staff member" error={err?.field === "employeeId" ? err.message : null}><select className="inp" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
            <option value="">Choose, so he sees his own jobs</option>{staff.data?.filter((e) => e.isActive).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field> : null}
        </div>
        {err && !["displayName", "username", "password", "employeeId"].includes(err.field ?? "") ? <div className="note r">{err.message}</div> : null}
        <button className="btn pri" style={{ justifySelf: "start" }} disabled={add.isPending}>Create login</button>
      </form>
    </div>
  );
}

/**
 * The logo (slot 1), the top and bottom of the letterhead (slots 2 and 3) printed on the garage's documents, and the
 * light coloured logo for the dark menu (slot 4).
 */
function LogoCard({ slot = 1 }: { slot?: 1 | 2 | 3 | 4 | 5 }) {
  const [stamp, setStamp] = useState(Date.now());
  const [has, setHas] = useState(true);
  const name = slot === 1 ? "Logo" : slot === 4 ? "Logo for the dark menu" : slot === 5 ? "Dealer logo" : slot === 2 ? "Letterhead, top" : "Letterhead, bottom";
  const small = slot === 1 || slot === 4 || slot === 5;
  const max = small ? 500 * 1024 : 2 * 1024 * 1024;
  const upload = async (file: File) => {
    if (file.size > max) { toast("r", `${name} must be under ${small ? "500 KB" : "2 MB"}.`); return; }
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    try {
      await api.put("/api/settings/logo", { base64: btoa(bin), slot });
      setHas(true); setStamp(Date.now()); toast("g", slot === 1 ? "Logo saved. It shows on screens and printouts." : slot === 4 ? "Saved. It shows at the top of the menu." : slot === 5 ? "Saved. It is printed on the parts quotations." : `${name} saved. It is printed on estimates, invoices, quotations and the garage's letters.`);
    } catch (e) { toast("r", (e as Error).message); }
  };
  return (
    <div className="panel" style={{ padding: 18, display: "grid", gap: 12 }}>
      <h3 style={{ fontSize: 15 }}>{name}</h3>
      {slot === 1 ? <p className="muted sm" style={{ margin: 0 }}>The garage's own logo file, with a clear or white background. Printed on documents and shown on the sign in page.</p> : null}
      {slot === 4 ? <p className="muted sm" style={{ margin: 0 }}>The version of the logo with white lettering, made for a dark background. Without it, the menu shows the logo above on a white card.</p> : null}
      {slot === 5 ? <p className="muted sm" style={{ margin: 0 }}>The parts dealer's own logo, Auto Zone Lanka, printed at the top of every parts quotation in the dealer's name.</p> : null}
      {slot === 2 || slot === 3 ? <p className="muted sm" style={{ margin: 0 }}>{slot === 2 ? "The heading of your letterhead, as a wide picture the width of the page." : "The strip at the foot of your letterhead. Printed at the bottom of every page."}</p> : null}
      <div style={{ background: slot === 4 ? "#161A1E" : "#F3F5F1", borderRadius: 10, padding: 12, minHeight: 70, display: "grid", placeItems: "center" }}>
        {has ? <img src={`/api/garage/logo?slot=${slot}&v=${stamp}`} alt={name} style={{ maxHeight: small ? 70 : 110, maxWidth: "100%" }} onError={() => setHas(false)} /> : <span className="muted">Not added yet</span>}
      </div>
      <label className="btn" style={{ justifySelf: "start" }}>Choose PNG or JPEG
        <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
    </div>
  );
}

/** Painter rates per panel, full paint and touch-up. The workshop manager sets them; LH and RH share one rate. */
/** The painter is paid per panel. One rate for the garage; a job can have its own on the work order's painting sheet. */
export function PainterRate() {
  const p = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile>("/api/settings/profile") });
  if (!p.data) return null;
  return (
    <div className="panel" style={{ padding: "16px 20px", display: "grid", gap: 6 }}>
      <b style={{ fontSize: 16 }}>Painter's pay</b>
      <div><b style={{ fontSize: 22 }}>{fmt(p.data.paintRatePerPanel)}</b> <span className="muted">a panel, a touch-up counts as half</span></div>
      <div className="muted sm">Changed under Settings, Garage details. A job can have its own rate on the work order's painting sheet.</div>
    </div>
  );
}

export function Staff() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["employees"], queryFn: () => api.get<Employee[]>("/api/employees") });
  const [form, setForm] = useState({ name: "", trade: "Tinker" as Trade, phone: "" });
  const add = useMutation({
    mutationFn: () => api.post<Employee>("/api/employees", { ...form, isActive: true }),
    onSuccess: () => { setForm({ name: "", trade: form.trade, phone: "" }); qc.invalidateQueries({ queryKey: ["employees"] }); toast("g", "Staff member added."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  const toggle = useMutation({
    mutationFn: (e: Employee) => api.put(`/api/employees/${e.id}`, { name: e.name, trade: e.trade, phone: e.phone, isActive: !e.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["employees"] }),
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel">
      <div className="hd"><h3>Workshop staff</h3><div className="r">{list.data?.filter((e) => e.isActive).length ?? 0} active</div></div>
      <table className="t"><tbody>
        {list.data?.map((e) => <tr key={e.id}><td><b>{e.name}</b></td><td>{TRADE[e.trade]}</td><td className="muted">{e.phone}</td>
          <td className="r">{e.isActive ? null : <Chip kind="n">Left</Chip>} <button className="btn sm" onClick={() => toggle.mutate(e)}>{e.isActive ? "Mark as left" : "Bring back"}</button></td></tr>)}
      </tbody></table>
      <form className="row" style={{ padding: 14, flexWrap: "wrap", borderTop: "1px solid var(--line)" }} onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <input className="inp" style={{ flex: 2, minWidth: 140 }} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="inp" style={{ flex: 1, minWidth: 110 }} value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value as Trade })}>
          {(Object.keys(TRADE) as Trade[]).map((t) => <option key={t} value={t}>{TRADE[t]}</option>)}</select>
        <input className="inp" style={{ flex: 1, minWidth: 110 }} placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <button className="btn pri" disabled={!form.name.trim() || add.isPending}>Add</button>
      </form>
    </div>
  );
}

function DocTypes() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["doc-types"], queryFn: () => api.get<DocumentType[]>("/api/settings/document-types") });
  const [name, setName] = useState("");
  const save = useMutation({
    mutationFn: (t: Partial<DocumentType> & { name: string }) => api.post<DocumentType[]>("/api/settings/document-types", {
      id: t.id ?? null, name: t.name, requiredInsurance: !!t.requiredInsurance, requiredPersonal: !!t.requiredPersonal, requiredMechanical: !!t.requiredMechanical,
      sortOrder: t.sortOrder ?? 50, isActive: t.isActive ?? true }),
    onSuccess: (d) => { qc.setQueryData(["doc-types"], d); setName(""); },
    onError: (e) => toast("r", (e as Error).message),
  });
  const flag = (t: DocumentType, k: "requiredInsurance" | "requiredPersonal" | "requiredMechanical" | "isActive") =>
    <input type="checkbox" checked={t[k]} onChange={() => save.mutate({ ...t, [k]: !t[k] })} aria-label={k} />;
  return (
    <div className="panel">
      <div className="hd"><h3>Job documents</h3><div className="r">Required for</div></div>
      <table className="t"><thead><tr><th>Document</th><th>Insurance</th><th>Personal</th><th>Mechanical</th><th>In use</th></tr></thead><tbody>
        {list.data?.map((t) => <tr key={t.id}><td><b>{t.name}</b></td><td>{flag(t, "requiredInsurance")}</td><td>{flag(t, "requiredPersonal")}</td><td>{flag(t, "requiredMechanical")}</td><td>{flag(t, "isActive")}</td></tr>)}
      </tbody></table>
      <form className="row" style={{ padding: 14 }} onSubmit={(e) => { e.preventDefault(); save.mutate({ name }); }}>
        <input className="inp" placeholder="New document type" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn pri" disabled={!name.trim()}>Add</button>
      </form>
    </div>
  );
}

function InventoryItems() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["inventory-items"], queryFn: () => api.get<{ id: number; name: string; isActive: boolean }[]>("/api/settings/inventory-items") });
  const [text, setText] = useState("");
  useEffect(() => { if (list.data) setText(list.data.filter((i) => i.isActive).map((i) => i.name).join("\n")); }, [list.data]);
  const save = useMutation({
    mutationFn: () => api.put("/api/settings/inventory-items", { names: text.split("\n").map((x) => x.trim()).filter(Boolean) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["inventory-items"] }); toast("g", "Check-in items saved."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel" style={{ padding: 18, display: "grid", gap: 10 }}>
      <h3 style={{ fontSize: 15 }}>Vehicle check-in items</h3>
      <div className="muted" style={{ fontSize: 12.8 }}>One item per line, in the order of your inventory sheet.</div>
      <textarea className="inp" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn pri" style={{ justifySelf: "start" }} disabled={save.isPending} onClick={() => save.mutate()}>Save items</button>
    </div>
  );
}

function BackupDevices() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["backup-devices"], queryFn: () => api.get<BackupDevice[]>("/api/settings/backup-devices") });
  const [name, setName] = useState("Office PC");
  const [key, setKey] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api.post<{ key: string }>("/api/settings/backup-devices", { name }),
    onSuccess: (d) => { setKey(d.key); qc.invalidateQueries({ queryKey: ["backup-devices"] }); },
    onError: (e) => toast("r", (e as Error).message),
  });
  const revoke = useMutation({
    mutationFn: (id: number) => api.post(`/api/settings/backup-devices/${id}/revoke`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["backup-devices"] }),
  });
  return (
    <div className="panel" id="backup">
      <div className="hd"><h3>Office PC copy</h3><div className="r">{list.data?.filter((d) => d.active).length ?? 0} active</div></div>
      <table className="t"><tbody>
        {list.data?.map((d) => <tr key={d.id}><td><b>{d.name}</b><div className="muted" style={{ fontSize: 12 }}>Last copy {d.lastCopyAt ? fmtDateTime(d.lastCopyAt) : "never"}</div></td>
          <td className="r">{d.active ? <button className="btn sm danger" onClick={() => { if (confirm(`Switch off ${d.name}? It will stop copying.`)) revoke.mutate(d.id); }}>Switch off</button> : <Chip kind="n">Switched off</Chip>}</td></tr>)}
      </tbody></table>
      {key ? (
        <div className="note a" style={{ margin: 14 }}><div><b>Copy this key now. It is shown only once.</b><br />Put it in backup-agent.json on the PC.
          <div style={{ fontFamily: "monospace", background: "#fff", padding: 8, borderRadius: 6, margin: "8px 0", wordBreak: "break-all", userSelect: "all" }}>{key}</div>
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(key); toast("g", "Key copied."); }}>Copy key</button> <button className="btn sm" onClick={() => setKey(null)}>Done</button></div></div>
      ) : (
        <form className="row" style={{ padding: 14 }} onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn pri" disabled={!name.trim() || add.isPending}>Add PC</button>
        </form>
      )}
    </div>
  );
}
