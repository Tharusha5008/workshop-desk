import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { Camera, Check, Lock, Plus, Trash2, Upload } from "lucide-react";
import { CameraCapture, uploadFile } from "./Documents";
import { api, ApiError } from "../api";
import type { AssessorCode, Decision, Estimate, Group, Insurer, Job, JobDocuments, Line, LineSuggestion, PanelWork, PartBasis, Person, Revision, Section } from "../types";
import { CODE, Chip, Field, Plate, SECTIONS, SECTION_NAME, can, fmt, fmtDate, toast, todayIso, useMe, estimateName } from "../ui";
import { Crumbs } from "../ui";
import { JobBar } from "../JobBar";
import { CarDiagram, PAINT_PANELS, panelName } from "./Panels";

type Draft = { visitDate: string; assessorName: string; pen: string; notes: string; decisions: Record<number, Decision>; groups: Group[] };

/** With estimateId the page sits inside the job page: no page header, and switching estimates stays on the job. */
export function EstimatePage({ estimateId, onPick }: { estimateId?: number; onPick?: (id: number) => void } = {}) {
  const params = useParams();
  const id = estimateId != null ? String(estimateId) : params.id;
  const embedded = estimateId != null;
  const pick = (x: number) => (onPick ? onPick(x) : undefined);
  const nav = useNavigate();
  const me = useMe();
  const qc = useQueryClient();
  const est = useQuery({ queryKey: ["estimate", id], queryFn: () => api.get<Estimate>(`/api/estimates/${id}`) });
  const job = useQuery({ queryKey: ["job", String(est.data?.jobId)], queryFn: () => api.get<Job>(`/api/jobs/${est.data!.jobId}`), enabled: !!est.data });
  const insurers = useQuery({ queryKey: ["insurers"], queryFn: () => api.get<Insurer[]>("/api/insurers") });

  const setEst = (data: Estimate) => {
    qc.setQueryData(["estimate", id], data);
    qc.invalidateQueries({ queryKey: ["job", String(data.jobId)] });
  };

  if (est.isLoading) return <div className="loading">Loading...</div>;
  if (est.error || !est.data) return <div className="note r">{(est.error as Error)?.message ?? "Estimate not found."}</div>;
  const e = est.data;
  const j = job.data;
  const open = e.revisions.find((r) => !r.isLocked) ?? null;
  const locked = e.revisions.filter((r) => r.isLocked);
  // A further claim, or a supplementary to one, is shown with that claim's insurer and number.
  const claimHead = e.isClaim ? e : e.claimEstimateId ? j?.estimates.find((x) => x.id === e.claimEstimateId) ?? null : null;

  const acts = (
    <div className="acts"><AdvisorPicker est={e} onSaved={setEst} /><button className="btn" onClick={() => nav(`/print/estimate/${e.id}`)}>Print estimate</button>{e.paidByCustomer ? null : <button className="btn" onClick={() => nav(`/print/assessor/${e.id}`)}>Print assessor sheet</button>}
      {e.summary.revisionNo != null ? <button className="btn" onClick={() => nav(`/print/amended/${e.id}`)}>Print amended estimate</button> : null}</div>);
  const switcher = j && j.estimates.length > 1 ? (
    <div className="seg-tabs">
      {j.estimates.map((x) => <button key={x.id} className={x.id === e.id ? "on" : ""} onClick={() => (embedded ? pick(x.id) : nav(`/estimates/${x.id}`))}>
        {estimateName(x)}<em>{x.paidByCustomer ? "customer pays" : x.latestRevision ? `rev ${x.latestRevision}` : "not assessed"}</em></button>)}
    </div>
  ) : null;

  return (
    <>
      {embedded ? <>
        {switcher}
        <div className="subbar"><span className="muted">{e.estimateNo}{e.paidByCustomer ? ". Work the customer asked for beyond the claim; he pays every line on his own bill." : claimHead ? `, ${insurers.data?.find((i) => i.id === claimHead.insurerId)?.name ?? ""}, claim ${claimHead.claimNo}` : ""}</span>{acts}</div>
      </> : <>
      <JobBar jobId={e.jobId} />
      <div className="ph"><div>
        <Crumbs items={[["Job cards", "/jobs"], [j ? j.jobNo : "Job", `/jobs/${e.jobId}`], [e.label === "Main" ? "Estimate" : estimateName(e)]]} />
        <div className="row" style={{ gap: 12 }}>{j ? <Plate province={j.vehicle.province} no={j.vehicle.plateNo} size="lg" /> : null}
          <div><h1>{j ? `${j.vehicle.make} ${j.vehicle.model}, ` : ""}{e.label === "Main" ? "estimate" : e.paidByCustomer ? `customer's own work ${e.label}` : e.isClaim ? `claim ${e.label}` : `supplementary ${e.label}`}</h1>
            <p>{e.estimateNo}{e.paidByCustomer ? ". Work the customer asked for beyond the insurance claim. It doesn't go to the assessor; the customer pays every line on his own bill."
              : <>{claimHead ? `, ${insurers.data?.find((i) => i.id === claimHead.insurerId)?.name ?? ""}, claim ${claimHead.claimNo}` : <>{j?.insurer ? `, ${j.insurer.name}` : ""}{j?.claimNo ? `, claim ${j.claimNo}` : ""}</>}. Each assessor visit is saved as a new revision. Nothing is overwritten.</>}</p></div></div></div>
        {acts}</div>
      {switcher}
      </>}

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) 300px", alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          {open ? <RevisionEditor key={`${open.id}-${open.version}`} est={e} rev={open} locked={locked} onSaved={setEst} />
            : <LinesTable est={e} locked={locked} onSaved={setEst} />}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <SummaryPanel est={e} />
          {j && j.jobType !== "Repaint" ? <DiagramCard job={j} /> : null}
          {(locked.length > 0 || open) && !e.paidByCustomer ? <SignedSheets jobId={e.jobId} revisions={open ? [...locked, open] : locked} /> : null}
          {!open && can(me, "RevisionsEdit") && !e.paidByCustomer ? <StartRevision est={e} last={locked[locked.length - 1]} onSaved={setEst} /> : null}
          <Legend />
        </div>
      </div>
    </>
  );
}

/**
 * The car diagram, kept with the estimate: the service advisor marks the panels while he writes it. Paint lines chosen
 * from the panel list mark it by themselves.
 */
function DiagramCard({ job: j }: { job: Job }) {
  const nav = useNavigate();
  const marks = Object.fromEntries(j.panels.map((p) => [p.panelId, p.work]));
  return (
    <div className="panel">
      <div className="hd"><h3>Car diagram</h3><div className="r"><button className="btn sm" onClick={() => nav(`/jobs/${j.id}/panels`)}>{j.panels.length ? "Change" : "Mark panels"}</button></div></div>
      <div style={{ padding: "4px 14px 12px" }}>
        {j.panels.length === 0 ? <div className="muted sm" style={{ marginBottom: 6 }}>No panels marked yet.</div> : null}
        <div style={{ height: 230 }}><CarDiagram body={j.bodyType} marks={marks} /></div>
        {j.panels.length ? <div className="muted sm" style={{ marginTop: 6 }}>{j.paintedPanels} to paint{j.panels.length > j.paintedPanels ? `, ${j.panels.length - j.paintedPanels} other marked` : ""}</div> : null}
      </div>
    </div>
  );
}

/**
 * The sealed and signed amended estimate the assessor returns, kept against the visit it belongs to.
 * Front desk attaches it with the camera or a file after typing in the revision.
 */
function SignedSheets({ jobId, revisions }: { jobId: number; revisions: Revision[] }) {
  const qc = useQueryClient();
  const docs = useQuery({ queryKey: ["documents", jobId], queryFn: () => api.get<JobDocuments>(`/api/jobs/${jobId}/documents`) });
  const [camFor, setCamFor] = useState<Revision | null>(null);
  const [fileFor, setFileFor] = useState<Revision | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const attach = async (rev: Revision, file: File) => {
    const error = await uploadFile(jobId, 3, file, { revisionId: rev.id });
    if (error) { toast("r", error); return false; }
    toast("g", `Signed sheet for revision ${rev.revisionNo} attached.`);
    qc.invalidateQueries({ queryKey: ["documents", jobId] });
    qc.invalidateQueries({ queryKey: ["job", String(jobId)] });
    return true;
  };
  return (
    <div className="panel">
      <div className="hd"><h3>Signed amendment sheets</h3></div>
      {revisions.map((r) => {
        const have = docs.data?.documents.filter((d) => d.revisionId === r.id && !d.replacedAt) ?? [];
        return (
          <div key={r.id} className="row" style={{ padding: "10px 18px", borderTop: "1px solid var(--line2)", justifyContent: "space-between", flexWrap: "wrap" }}>
            <div><b>Revision {r.revisionNo}</b>{r.isLocked ? null : <> <Chip kind="a">being entered</Chip></>}<div className="muted sm">Visit {fmtDate(r.visitDate)}{r.isLocked ? "" : ". Needed before it is saved"}</div></div>
            {have.length ? <Chip kind="g"><Check size={13} />Attached{have.length > 1 ? ` (${have.length})` : ""}</Chip> : (
              <span className="row" style={{ gap: 6 }}>
                <button className="btn sm" onClick={() => setCamFor(r)}><Camera size={14} />Scan</button>
                <button className="btn sm" onClick={() => { setFileFor(r); input.current?.click(); }}><Upload size={14} />File</button>
              </span>
            )}
          </div>
        );
      })}
      <input ref={input} type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(ev) => { const f = ev.target.files?.[0]; if (f && fileFor) void attach(fileFor, f); setFileFor(null); ev.target.value = ""; }} />
      {camFor ? <CameraCapture title={`Signed sheet, revision ${camFor.revisionNo}`} onClose={() => setCamFor(null)} onSave={(f) => attach(camFor, f)} /> : null}
    </div>
  );
}

function bySection(lines: Line[]) {
  return SECTIONS.map((s) => ({ section: s, lines: lines.filter((l) => l.section === s) })).filter((g) => g.lines.length > 0);
}

/**
 * A group amount is shown once, in one cell merged across the group's lines that sit together. Returns 0 for a line
 * whose cell is covered by the line above, otherwise how many rows the cell spans (1 when it is not in a group).
 */
function groupSpan(lines: Line[], idx: number, rev: Revision): number {
  const label = (l: Line | undefined) => { const d = l ? rev.decisions.find((x) => x.lineId === l.id) : undefined; return d?.code === "Grouped" ? d.groupLabel : null; };
  const g = label(lines[idx]);
  if (!g) return 1;
  if (idx > 0 && label(lines[idx - 1]) === g) return 0;
  let n = 1;
  while (idx + n < lines.length && label(lines[idx + n]) === g) n++;
  return n;
}

function RevCells({ lines, idx, locked }: { lines: Line[]; idx: number; locked: Revision[] }) {
  const l = lines[idx];
  return <>{locked.map((r, i) => {
    const span = groupSpan(lines, idx, r);
    if (span === 0) return null;
    return <td key={r.id} rowSpan={span > 1 ? span : undefined} className={`${i === locked.length - 1 ? "r2" : "r1"}${span > 1 ? " grpcell" : ""}`}>
      <DecisionCell d={r.decisions.find((d) => d.lineId === l.id)} line={l} rev={r} /></td>;
  })}</>;
}

function DecisionCell({ d, line, rev }: { d: Decision | undefined; line: Line; rev: Revision }) {
  if (!d) return <span className="muted">-</span>;
  const c = CODE[d.code];
  const moved = d.movedToSection && d.movedToSection !== line.section ? `${SECTION_NAME[d.movedToSection]} ` : "";
  switch (d.code) {
    case "Allowed":
      if (d.allowedAmount == null) return <span><span className="cd c-b">{d.basis !== "None" ? d.basis : "OK"}</span> <span className="muted">price to come</span></span>;
      return <span>{moved}{fmt(d.allowedAmount)}</span>;
    case "OwnersAccount": return <span>{d.customerPercent ?? 50}% <span className="cd c-a">OA</span>{d.allowedAmount != null ? ` ${fmt(d.allowedAmount)}` : ""}</span>;
    case "Grouped": {
      const g = rev.groups.find((x) => x.label === d.groupLabel);
      return <span><span className="agrp">Group {d.groupLabel}</span>{g ? fmt(g.allowedAmount) : ""}</span>;
    }
    case "Ref": return <span>ref ({d.refLineNo})</span>;
    default: return <span className={`cd c-${c.kind}`}>{c.short}</span>;
  }
}

function ApprovedCell({ est, line }: { est: Estimate; line: Line }) {
  const o = est.summary.lines.find((x) => x.lineId === line.id);
  if (!o) return null;
  switch (o.state) {
    case "Approved": return <b>{fmt(o.insurer)}{o.customer > 0 ? <div className="muted" style={{ fontSize: 11.8, fontWeight: 500 }}>customer {fmt(o.customer)}</div> : null}</b>;
    case "InGroup": return <span className="muted">in {o.group}</span>;
    case "Pending": return <Chip kind="a">Pending</Chip>;
    case "NotAllowed": return <b>0</b>;
    case "MovedToDr": return <span className="muted">In DR</span>;
    default: return <span className="muted">-</span>;
  }
}

function LinesTable({ est, locked, onSaved }: { est: Estimate; locked: Revision[]; onSaved: (e: Estimate) => void }) {
  const me = useMe();
  const editable = can(me, "EstimatesEdit");
  const del = useMutation({
    mutationFn: (lineId: number) => api.del(`/api/lines/${lineId}`),
    onSuccess: async () => { onSaved(await api.get<Estimate>(`/api/estimates/${est.id}`)); toast("g", "Line removed."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel">
      <div className="tw"><table className="t tight">
        <thead><tr><th style={{ width: 54 }}>No.</th><th>Line</th><th className="r">Estimate</th>
          {locked.map((r, i) => <th key={r.id} className={i === locked.length - 1 ? "r2h" : ""}>Rev {r.revisionNo}, {fmtDate(r.visitDate)}</th>)}
          <th className="r">Approved</th>{editable ? <th /> : null}</tr></thead>
        <tbody>
          {est.lines.length === 0 ? <tr><td colSpan={5 + locked.length} className="empty">No lines yet. Add the estimate lines below.</td></tr> : null}
          {bySection(est.lines).map((g) => (
            <Fragment key={g.section}>
              <tr className="sec"><td colSpan={2}>{SECTION_NAME[g.section]}</td><td className="r">{fmt(g.lines.reduce((a, l) => a + l.amount, 0))}</td><td colSpan={1 + locked.length + (editable ? 1 : 0)} /></tr>
              {g.lines.map((l, idx) => (
                <tr key={l.id}>
                  <td className="muted">{l.lineNo}</td>
                  <td>{l.description}{l.basis !== "None" ? <> <span className="cd c-b">{l.basis}</span></> : null}{l.report ? <> <span className="cd c-a">{l.report}</span></> : null}{l.quantity !== 1 ? <span className="muted"> x {l.quantity}</span> : null}
                    {l.movedToDr ? <div className="muted sm">Moved to the DR supplementary</div> : null}</td>
                  <td className="r muted">{l.movedToDr ? <s>{fmt(l.amount)}</s> : fmt(l.amount)}</td>
                  <RevCells lines={g.lines} idx={idx} locked={locked} />
                  <td className="r"><ApprovedCell est={est} line={l} /></td>
                  {editable ? <td className="r">{!l.locked && !l.sourceLineId ? <button className="btn sm" title="Remove line" aria-label={`Remove line ${l.lineNo}`} onClick={() => del.mutate(l.id)}><Trash2 size={14} /></button> : <Lock size={14} className="muted" />}</td> : null}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table></div>
      {est.isDr ? <div className="note b" style={{ margin: 12 }}>This is the DR supplementary. It holds the spare parts the assessor marked DR or TR. He decides them here after dismantling, in a new revision with his signed sheet.</div>
        : editable ? <AddLine est={est} onSaved={onSaved} /> : null}
      <TotalsBar est={est} />
    </div>
  );
}

function AddLine({ est, onSaved }: { est: Estimate; onSaved: (e: Estimate) => void }) {
  const [section, setSection] = useState<Section>("Parts");
  const [lineNo, setLineNo] = useState("");
  const [description, setDescription] = useState("");
  const [basis, setBasis] = useState<PartBasis>("RC");
  const [amount, setAmount] = useState("");
  const [panel, setPanel] = useState("");
  const [paintWork, setPaintWork] = useState<PanelWork>("Paint");
  const [err, setErr] = useState<string | null>(null);
  // A paint line is chosen from the panel list; its name becomes the description and the car diagram is marked.
  const panelText = (id: string, w: PanelWork) => id === "full" ? "Full paint" : `${panelName(id)}${w === "TouchUp" ? ", touch up" : ""}`;
  const choosePanel = (id: string, w: PanelWork) => { setPanel(id); setPaintWork(w); setDescription(id ? panelText(id, w) : ""); };
  const add = useMutation({
    mutationFn: () => api.post<Estimate>(`/api/estimates/${est.id}/lines`, {
      lineNo: lineNo ? Number(lineNo) : null, section, description, basis, quantity: 1, amount: Number(amount || 0),
      panelId: section === "Paint" && panel ? panel : null, panelWork: section === "Paint" && panel ? paintWork : null,
    }),
    onSuccess: (data) => { onSaved(data); setDescription(""); setAmount(""); setLineNo(""); setPanel(""); setErr(null); },
    onError: (e) => setErr((e as ApiError).message),
  });
  return (
    <form className="row" style={{ padding: "12px 14px", borderTop: "1px solid var(--line)", flexWrap: "wrap", alignItems: "flex-end" }}
      onSubmit={(ev) => { ev.preventDefault(); add.mutate(); }}>
      <div className="field" style={{ width: 80 }}><label>Line no.</label><input className="cell-in num" value={lineNo} placeholder="auto" inputMode="numeric" onChange={(e) => setLineNo(e.target.value.replace(/\D/g, ""))} /></div>
      <div className="field" style={{ width: 160 }}><label>Section</label><select className="cell-in" value={section}
        onChange={(e) => { const s = e.target.value as Section; setSection(s); setBasis(s === "Parts" ? "RC" : "None"); setPanel(""); }}>
        {SECTIONS.map((s) => <option key={s} value={s}>{SECTION_NAME[s]}</option>)}</select></div>
      {section === "Paint" ? <>
        <div className="field" style={{ width: 190 }}><label>Panel</label><select className="cell-in" value={panel} onChange={(e) => choosePanel(e.target.value, e.target.value === "full" ? "Paint" : paintWork)}>
          <option value="">Choose a panel</option><option value="full">Full paint</option>
          {PAINT_PANELS.map((p) => <option key={p} value={p}>{panelName(p)}</option>)}</select></div>
        <div className="field"><label>Work</label><div className="seg">
          {(["Paint", "TouchUp"] as PanelWork[]).map((w) => <button type="button" key={w} className={paintWork === w ? "on" : ""} disabled={panel === "full"}
            onClick={() => choosePanel(panel, w)}>{w === "Paint" ? "Paint" : "Touch up"}</button>)}</div></div>
      </> : null}
      {/* A paint line is named by its panel, and only spare parts have a basis, so those boxes show only where they mean something. */}
      {section === "Paint" ? null : <div className="field" style={{ flex: 1, minWidth: 200 }}><label>Description</label>
        <DescriptionInput value={description} section={section} onChange={setDescription}
          onPick={(x) => { setDescription(x.description); if (!amount && x.lastAmount > 0) setAmount(String(x.lastAmount)); }} /></div>}
      {section === "Parts" ? <div className="field" style={{ width: 84 }}><label>Basis</label><select className="cell-in" value={basis} onChange={(e) => setBasis(e.target.value as PartBasis)}>
        <option value="None">None</option>{(["RC", "MR", "SH", "AP"] as PartBasis[]).map((b) => <option key={b}>{b}</option>)}</select></div> : null}
      <div className="field" style={{ width: 120 }}><label>Amount</label><input className="cell-in num" value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></div>
      <button className="btn pri sm" disabled={add.isPending || !description.trim()} title={section === "Paint" && !panel ? "Choose the panel first" : undefined}><Plus size={15} />Add line</button>
      {err ? <div className="ferr" style={{ width: "100%" }}>{err}</div> : null}
    </form>
  );
}

/**
 * Description box that offers lines typed before on other estimates, after the first two letters. Arrow keys and Enter
 * pick one. The list floats over the page next to the box, so it is never cut off by the table it sits in: it opens
 * below the box, or above it when there is more room there, and is as tall as its lines need up to the room available.
 */
function DescriptionInput({ value, section, onChange, onPick }: { value: string; section: Section; onChange: (v: string) => void; onPick: (x: LineSuggestion) => void }) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(value.trim()), 180); return () => clearTimeout(t); }, [value]);
  const sug = useQuery({
    queryKey: ["estimate-suggestions", section, term],
    queryFn: () => api.get<LineSuggestion[]>(`/api/estimate-suggestions?q=${encodeURIComponent(term)}&section=${section}`),
    enabled: term.length >= 2, staleTime: 60_000,
  });
  const list = (sug.data ?? []).filter((x) => x.description.toLowerCase() !== value.trim().toLowerCase());
  const show = open && term.length >= 2 && list.length > 0;
  const choose = (x: LineSuggestion) => { onPick(x); setOpen(false); };

  useLayoutEffect(() => {
    if (!show) { setPos(null); return; }
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const gap = 4, edge = 12;
      const below = window.innerHeight - r.bottom - gap - edge;
      const above = r.top - gap - edge;
      const want = Math.min(list.length * 38 + 10, 420);
      const width = Math.min(Math.max(r.width, 380), window.innerWidth - 2 * edge);
      const left = Math.max(edge, Math.min(r.left, window.innerWidth - width - edge));
      if (below >= want || below >= above) setPos({ left, width, top: r.bottom + gap, maxHeight: Math.max(120, below) });
      else setPos({ left, width, bottom: window.innerHeight - r.top + gap, maxHeight: Math.max(120, above) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [show, list.length]);
  useEffect(() => { listRef.current?.querySelector<HTMLElement>("button.on")?.scrollIntoView({ block: "nearest" }); }, [hi]);

  return (
    <div className="sugwrap">
      <input ref={box} className="cell-in" value={value} autoComplete="off" role="combobox" aria-expanded={show} aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((hi + 1) % list.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((hi - 1 + list.length) % list.length); }
          else if (e.key === "Enter") { e.preventDefault(); choose(list[Math.min(hi, list.length - 1)]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {show && pos ? createPortal(
        <div ref={listRef} className="suglist" role="listbox" style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}>
          {list.map((x, i) => (
            <button type="button" key={x.description} role="option" aria-selected={i === hi} className={i === hi ? "on" : ""}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => choose(x)}>
              <span>{x.description}</span><em>{x.lastAmount > 0 ? fmt(x.lastAmount) : ""}{x.used > 1 ? `, used ${x.used} times` : ""}</em>
            </button>
          ))}
        </div>, document.body) : null}
    </div>
  );
}

function SummaryPanel({ est }: { est: Estimate }) {
  const s = est.summary;
  const labour = s.insurerTotal - s.insurerBySection.Parts;
  return (
    <div className="panel" style={{ padding: "14px 16px" }}>
      <div className="muted" style={{ fontSize: 12.8 }}>{s.revisionNo ? `Approved, revision ${s.revisionNo}` : "Not assessed yet"}</div>
      {SECTIONS.filter((x) => s.insurerBySection[x] > 0).map((x) => (
        <div key={x} className="row" style={{ justifyContent: "space-between", marginTop: 7, fontSize: 13.3 }}><span>{SECTION_NAME[x]}</span><b>{fmt(s.insurerBySection[x])}</b></div>
      ))}
      <div className="row" style={{ justifyContent: "space-between", marginTop: 7, fontSize: 13.3 }}><span>Labour and supplies</span><b>{fmt(labour)}</b></div>
      <div className="row" style={{ justifyContent: "space-between", marginTop: 6, fontSize: 13.3 }}><span>Customer pays (OA)</span><b>{fmt(s.customerTotal)}</b></div>
      <div className="row" style={{ justifyContent: "space-between", marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line2)" }}><b>Insurer pays</b><b style={{ fontSize: 18 }}>{fmt(s.insurerTotal)}</b></div>
      <div className="muted" style={{ fontSize: 12.3, marginTop: 4 }}>Estimated {fmt(s.estimateTotal)}. {s.pendingLines > 0 ? `${s.pendingLines} ${s.pendingLines === 1 ? "line" : "lines"} still waiting.` : "Every line is decided."}</div>
    </div>
  );
}

function Legend() {
  const items: [string, string, string][] = [["OK", "g", "Approved"], ["NA", "r", "Not approved"], ["US", "n", "Use same, the old part is kept"], ["DR", "a", "Dismantle and report, decided after dismantling"],
    ["TR", "a", "Test run report, decided after the test run"], ["OA", "a", "Owner's account"], ["RC", "b", "Reconditioned"], ["MR", "b", "Market price"],
    ["SH", "b", "Second hand"], ["AP", "b", "Agent price"]];
  return (
    <div className="panel" style={{ padding: "12px 16px" }}><b style={{ fontSize: 14 }}>Assessor codes</b>
      {items.map(([c, k, t]) => <div key={c} className="row" style={{ gap: 8, fontSize: 12.6, padding: "3px 0" }}><span className={`cd c-${k}`}>{c}</span><span>{t}</span></div>)}
      <div className="row" style={{ gap: 8, fontSize: 12.6, padding: "3px 0" }}><span className="agrp" style={{ margin: 0 }}>Group</span><span>Lines allowed together</span></div>
    </div>
  );
}

function StartRevision({ est, last, onSaved }: { est: Estimate; last?: Revision; onSaved: (e: Estimate) => void }) {
  const [visitDate, setVisitDate] = useState(todayIso());
  const start = useMutation({
    mutationFn: () => api.post<Estimate>(`/api/estimates/${est.id}/revisions`, { visitDate, assessorName: last?.assessorName ?? "", pen: "", notes: "" }),
    onSuccess: (d) => { onSaved(d); toast("g", "Revision started. Enter the assessor's marks line by line."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  return (
    <div className="panel" style={{ padding: "14px 16px", display: "grid", gap: 10 }}>
      <h3 style={{ fontSize: 15 }}>{last ? `Amendment ${last.revisionNo + 1}` : "First assessor visit"}</h3>
      <div className="muted" style={{ fontSize: 12.8 }}>{last ? "Starts from the last revision's decisions, so only the changes need typing. The signed amendment sheet is attached before it is saved." : "Enter the assessor's marks from the signed sheet, then attach the sheet."}</div>
      <Field label="Visit date"><input className="inp" type="date" value={visitDate} max={todayIso()} onChange={(e) => setVisitDate(e.target.value)} /></Field>
      <button className="btn pri" disabled={start.isPending || est.lines.length === 0} onClick={() => start.mutate()}><Plus size={16} />New revision</button>
    </div>
  );
}

/** The assessor's answers on the amendment sheet. US, NN and Deleted from older revisions still show but are no longer offered. */
const CODES: AssessorCode[] = ["Allowed", "NotApproved", "UseSame", "DismantleReport", "TestRun", "OwnersAccount", "Grouped", "Ref"];

function RevisionEditor({ est, rev, locked, onSaved }: { est: Estimate; rev: Revision; locked: Revision[]; onSaved: (e: Estimate) => void }) {
  const me = useMe();
  const editable = can(me, "RevisionsEdit");
  const initial = useMemo<Draft>(() => ({
    visitDate: rev.visitDate, assessorName: rev.assessorName, pen: rev.pen, notes: rev.notes,
    decisions: Object.fromEntries(rev.decisions.map((d) => [d.lineId, { ...d }])), groups: rev.groups.map((g) => ({ ...g })),
  }), [rev]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setDraft(initial); setDirty(false); }, [initial]);
  const docs = useQuery({ queryKey: ["documents", est.jobId], queryFn: () => api.get<JobDocuments>(`/api/jobs/${est.jobId}/documents`) });
  const hasSheet = !!docs.data?.documents.some((x) => x.revisionId === rev.id && !x.replacedAt);

  const update = (fn: (d: Draft) => Draft) => { setDraft((d) => fn(d)); setDirty(true); };
  const setDecision = (line: Line, patch: Partial<Decision>) => update((d) => {
    const cur: Decision = d.decisions[line.id] ?? { lineId: line.id, code: "Allowed", basis: line.basis, allowedAmount: null, movedToSection: null, groupLabel: null, refLineNo: null, customerPercent: null, remark: "" };
    return { ...d, decisions: { ...d.decisions, [line.id]: { ...cur, ...patch } } };
  });
  const allowAll = () => update((d) => {
    const next = { ...d.decisions };
    for (const l of est.lines) if (!next[l.id]) next[l.id] = { lineId: l.id, code: "Allowed", basis: l.basis, allowedAmount: l.section === "Parts" ? null : l.amount, movedToSection: null, groupLabel: null, refLineNo: null, customerPercent: null, remark: "" };
    return { ...d, decisions: next };
  });

  const body = () => ({
    version: rev.version,
    header: { visitDate: draft.visitDate, assessorName: draft.assessorName, pen: draft.pen, notes: draft.notes },
    decisions: Object.values(draft.decisions),
    groups: draft.groups.filter((g) => g.label.trim()),
  });
  const save = useMutation({
    mutationFn: async (lock: boolean) => {
      let data = await api.put<Estimate>(`/api/revisions/${rev.id}`, body());
      if (lock) {
        const fresh = data.revisions.find((r) => r.id === rev.id)!;
        data = await api.post<Estimate>(`/api/revisions/${rev.id}/lock`, { version: fresh.version });
      }
      return { data, lock };
    },
    onSuccess: ({ data, lock }) => { setErr(null); onSaved(data); toast("g", lock ? `Revision ${rev.revisionNo} saved and locked.` : "Draft saved."); },
    onError: async (e) => {
      setErr((e as Error).message);
      onSaved(await api.get<Estimate>(`/api/estimates/${est.id}`));
    },
  });
  const discard = useMutation({
    mutationFn: () => api.del(`/api/revisions/${rev.id}`),
    onSuccess: async () => { onSaved(await api.get<Estimate>(`/api/estimates/${est.id}`)); toast("g", "Draft revision discarded."); },
    onError: (e) => toast("r", (e as Error).message),
  });

  const groupLabels = draft.groups.map((g) => g.label).filter(Boolean);
  const nextLabel = String.fromCharCode(65 + draft.groups.length);
  const undecided = est.lines.filter((l) => !draft.decisions[l.id]).length;

  return (
    <>
      <div className="panel" style={{ padding: "14px 18px" }}>
        <div className="row" style={{ flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}>
          <b style={{ fontSize: 15, marginRight: 8 }}>Revision {rev.revisionNo}, draft</b>
          <div className="field" style={{ width: 150 }}><label>Visit date</label><input className="cell-in" type="date" value={draft.visitDate} disabled={!editable} onChange={(e) => update((d) => ({ ...d, visitDate: e.target.value }))} /></div>
          <div className="field" style={{ flex: 1, minWidth: 160 }}><label>Special notes</label><input className="cell-in" value={draft.notes} disabled={!editable} onChange={(e) => update((d) => ({ ...d, notes: e.target.value }))} /></div>
        </div>
        {editable ? (
          <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
            {undecided > 0 ? <button className="btn sm" onClick={allowAll}>Allow the {undecided} undecided lines as estimated</button> : null}
            <span style={{ flex: 1 }} />
            <button className="btn sm danger" onClick={() => { if (confirm("Discard this draft revision? Nothing in it will be kept.")) discard.mutate(); }}>Discard draft</button>
            <button className="btn sm" disabled={save.isPending || !dirty} onClick={() => save.mutate(false)}>Save draft</button>
            <button className="btn sm pri" disabled={save.isPending || !hasSheet} title={hasSheet ? "" : "Attach the signed amendment sheet first"}
              onClick={() => { if (confirm(`Save and lock revision ${rev.revisionNo}? It can't be changed afterwards.`)) save.mutate(true); }}><Lock size={14} />Save revision</button>
          </div>
        ) : null}
        {editable && !hasSheet ? <div className="note a" style={{ marginTop: 10 }}>Attach the signed amendment sheet on the right (scan or file). The revision can be saved once it is attached.</div> : null}
        {err ? <div className="note r" style={{ marginTop: 10 }}>{err}</div> : null}
      </div>

      <div className="panel">
        <div className="tw"><table className="t tight">
          <thead><tr><th style={{ width: 54 }}>No.</th><th style={{ minWidth: 170 }}>Line</th><th className="r">Estimate</th>
            {locked.map((r) => <th key={r.id}>Rev {r.revisionNo}</th>)}
            <th className="openh" style={{ minWidth: 330 }}>Rev {rev.revisionNo} (draft)</th><th className="openh grpcol">Group amount</th></tr></thead>
          <tbody>
            {bySection(est.lines).map((g) => (
              <Fragment key={g.section}>
                <tr className="sec"><td colSpan={2}>{SECTION_NAME[g.section]}</td><td className="r">{fmt(g.lines.reduce((a, l) => a + l.amount, 0))}</td><td colSpan={2 + locked.length} /></tr>
                {g.lines.map((l, idx) => {
                  const d = draft.decisions[l.id];
                  // Lines the assessor bracketed together share one amount, typed once in a cell that spans them.
                  const grp = d?.code === "Grouped" && d.groupLabel ? d.groupLabel : null;
                  const prev = idx > 0 ? draft.decisions[g.lines[idx - 1].id] : undefined;
                  const startsRun = grp && !(prev?.code === "Grouped" && prev.groupLabel === grp);
                  let span = 0;
                  if (startsRun) for (let k = idx; k < g.lines.length; k++) { const x = draft.decisions[g.lines[k].id]; if (x?.code === "Grouped" && x.groupLabel === grp) span++; else break; }
                  const group = grp ? draft.groups.find((x) => x.label === grp) : undefined;
                  return (
                    <tr key={l.id}>
                      <td className="muted">{l.lineNo}</td>
                      <td>{l.description}{l.basis !== "None" ? <> <span className="cd c-b">{l.basis}</span></> : null}{l.report ? <> <span className="cd c-a">{l.report}</span></> : null}
                        {l.movedToDr ? <div className="muted sm">Moved to the DR supplementary, decided there</div>
                          : !est.isDr && !est.paidByCustomer && l.section === "Parts" && (d?.code === "DismantleReport" || d?.code === "TestRun") ? <div className="muted sm">Goes to the DR supplementary when this revision is saved</div> : null}</td>
                      <td className="r muted">{fmt(l.amount)}</td>
                      <RevCells lines={g.lines} idx={idx} locked={locked} />
                      <td className="open">
                        <div className="row" style={{ gap: 6 }}>
                          <select className="cell-in" style={{ width: 132 }} value={d?.code ?? ""} disabled={!editable || l.movedToDr} aria-label={`Decision for line ${l.lineNo}`}
                            onChange={(e) => {
                              const code = e.target.value as AssessorCode;
                              if (code === "Grouped" && draft.groups.length === 0) update((x) => ({ ...x, groups: [{ label: "A", allowedAmount: 0 }] }));
                              setDecision(l, { code, groupLabel: code === "Grouped" ? (d?.groupLabel ?? groupLabels[0] ?? "A") : d?.groupLabel ?? null,
                                allowedAmount: code === "Allowed" && l.section !== "Parts" ? (d?.allowedAmount ?? l.amount) : d?.allowedAmount ?? null });
                            }}>
                            <option value="" disabled>Choose</option>
                            {(d && !CODES.includes(d.code) ? [d.code, ...CODES] : CODES).map((c) => <option key={c} value={c}>{CODE[c].name}</option>)}
                          </select>
                          <select className="cell-in" style={{ width: 70 }} disabled={!editable || l.movedToDr} value={d?.basis ?? l.basis} title="RC, MR, SH or AP" aria-label={`Basis for line ${l.lineNo}`}
                            onChange={(e) => setDecision(l, { basis: e.target.value as PartBasis })}>
                            <option value="None">-</option>{(["RC", "MR", "SH", "AP"] as PartBasis[]).map((b) => <option key={b}>{b}</option>)}</select>
                          {/* Spare parts are only marked at the visit. Their price comes from the parts quotation he checks later. */}
                          {d?.code === "Allowed" && (d.movedToSection ?? l.section) === "Parts" ? (
                            <span className="muted sm" style={{ width: 100 }}>{d.allowedAmount != null ? <b style={{ color: "var(--ink)" }}>{fmt(d.allowedAmount)}</b> : "price from the quotation"}</span>
                          ) : d?.code === "Allowed" || d?.code === "OwnersAccount" ? (
                            <input className="cell-in num" style={{ width: 100 }} inputMode="decimal" disabled={!editable}
                              placeholder={d.code === "OwnersAccount" ? fmt(l.amount) : l.section === "Parts" ? "price later" : ""}
                              value={d.allowedAmount ?? ""} aria-label={`Amount for line ${l.lineNo}`}
                              onChange={(e) => setDecision(l, { allowedAmount: e.target.value === "" ? null : Number(e.target.value.replace(/[^0-9.]/g, "")) })} />
                          ) : null}
                          {d?.code === "OwnersAccount" ? (
                            <><input className="cell-in num" style={{ width: 56 }} inputMode="decimal" disabled={!editable} value={d.customerPercent ?? est.defaultCustomerPercent}
                              aria-label="Customer share percent" onChange={(e) => setDecision(l, { customerPercent: e.target.value === "" ? null : Number(e.target.value) })} /><span className="muted">%</span></>
                          ) : null}
                          {d?.code === "Grouped" ? (
                            <select className="cell-in" style={{ width: 90 }} disabled={!editable} value={d.groupLabel ?? ""} onChange={(e) => setDecision(l, { groupLabel: e.target.value })}>
                              <option value="">Group</option>{groupLabels.map((x) => <option key={x} value={x}>Group {x}</option>)}</select>
                          ) : null}
                          {d?.code === "Ref" ? (
                            <><span className="muted">ref line</span><input className="cell-in num" style={{ width: 60 }} inputMode="numeric" disabled={!editable} value={d.refLineNo ?? ""}
                              onChange={(e) => setDecision(l, { refLineNo: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} /></>
                          ) : null}
                          {d?.code === "Allowed" && l.section === "Parts" ? (
                            <select className="cell-in" style={{ width: 120 }} disabled={!editable} value={d.movedToSection ?? ""} title="Move to another section"
                              onChange={(e) => setDecision(l, { movedToSection: (e.target.value || null) as Section | null })}>
                              <option value="">Keep section</option>{SECTIONS.filter((s) => s !== l.section).map((s) => <option key={s} value={s}>to {SECTION_NAME[s]}</option>)}</select>
                          ) : null}
                        </div>
                      </td>
                      {grp ? (startsRun ? (
                        <td className="grpcell" rowSpan={span}>
                          <div><span className="agrp">Group {grp}</span>
                            <input className="cell-in num" style={{ width: 110 }} inputMode="decimal" disabled={!editable || !group} aria-label={`Amount for group ${grp}`}
                              value={group?.allowedAmount || ""} placeholder="amount"
                              onChange={(e) => update((x) => ({ ...x, groups: x.groups.map((gg) => (gg.label === grp ? { ...gg, allowedAmount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 } : gg)) }))} /></div>
                        </td>) : null) : <td className="grpcol" />}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table></div>
        <DraftTotals est={est} draft={draft} />
      </div>

      <div className="panel" style={{ padding: "14px 18px" }}>
        <div className="row" style={{ justifyContent: "space-between" }}><h3 style={{ fontSize: 15 }}>Groups in this revision</h3>
          {editable ? <button className="btn sm" onClick={() => update((d) => ({ ...d, groups: [...d.groups, { label: nextLabel, allowedAmount: 0 }] }))}><Plus size={14} />Add group {nextLabel}</button> : null}</div>
        <div className="muted" style={{ fontSize: 12.8, margin: "4px 0 10px" }}>When the assessor brackets lines and writes one amount, set those lines to "In a group". The amount is typed once, in the cell beside the lines.</div>
        {draft.groups.length === 0 ? <div className="muted">No groups.</div> : draft.groups.map((g, i) => (
          <div key={i} className="row" style={{ marginBottom: 8 }}>
            <span className="agrp">Group</span>
            <input className="cell-in" style={{ width: 70 }} value={g.label} disabled={!editable} aria-label="Group name"
              onChange={(e) => update((d) => ({ ...d, groups: d.groups.map((x, k) => (k === i ? { ...x, label: e.target.value.toUpperCase().slice(0, 10) } : x)) }))} />
            <input className="cell-in num" style={{ width: 120 }} inputMode="decimal" value={g.allowedAmount} disabled={!editable} aria-label="Group amount"
              onChange={(e) => update((d) => ({ ...d, groups: d.groups.map((x, k) => (k === i ? { ...x, allowedAmount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 } : x)) }))} />
            <span className="muted">lines {est.lines.filter((l) => draft.decisions[l.id]?.code === "Grouped" && draft.decisions[l.id]?.groupLabel === g.label).map((l) => l.lineNo).join(", ") || "none yet"}</span>
            {editable ? <button className="btn sm" aria-label="Remove group" onClick={() => update((d) => ({ ...d, groups: d.groups.filter((_, k) => k !== i) }))}><Trash2 size={14} /></button> : null}
          </div>
        ))}
      </div>
    </>
  );
}

/** The service advisor who wrote the estimate. Chosen here, not when the job is opened. */
function AdvisorPicker({ est, onSaved }: { est: Estimate; onSaved: (e: Estimate) => void }) {
  const me = useMe();
  const people = useQuery({ queryKey: ["people"], queryFn: () => api.get<Person[]>("/api/people") });
  const save = useMutation({
    mutationFn: (advisorId: number | null) => api.put<Estimate>(`/api/estimates/${est.id}/advisor`, { advisorId }),
    onSuccess: (d) => { onSaved(d); toast("g", "Service advisor saved."); },
    onError: (e) => toast("r", (e as Error).message),
  });
  const list = (people.data ?? []).filter((p) => p.role === "ServiceAdvisor" || p.id === est.advisorId);
  return (
    <label className="advpick"><span>Service advisor</span>
      <select className="inp" value={est.advisorId ?? ""} disabled={!can(me, "EstimatesEdit") || save.isPending}
        onChange={(e) => save.mutate(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Not chosen</option>
        {(list.length ? list : people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
  );
}

function TotalRow({ items }: { items: [string, number, boolean?][] }) {
  return (
    <div className="totbar">{items.map(([label, value, strong]) => <div key={label} className={strong ? "strong" : ""}><span>{label}</span><b>{fmt(value)}</b></div>)}</div>
  );
}

/** Always in view at the foot of the estimate: what has been entered so far. */
function TotalsBar({ est }: { est: Estimate }) {
  const total = est.lines.reduce((a, l) => a + l.amount, 0);
  const parts = est.lines.filter((l) => l.section === "Parts").reduce((a, l) => a + l.amount, 0);
  const s = est.summary;
  return <TotalRow items={[
    [`${est.lines.length} ${est.lines.length === 1 ? "line" : "lines"}, parts`, parts], ["Labour and paint", total - parts], ["Estimate total", total, true],
    ...(s.revisionNo != null ? [["Approved", s.insurerTotal + s.customerTotal, true] as [string, number, boolean]] : []),
  ]} />;
}

/** The amendment being entered, added up as it is typed. */
function DraftTotals({ est, draft }: { est: Estimate; draft: Draft }) {
  let insurer = 0, customer = 0;
  for (const l of est.lines) {
    const d = draft.decisions[l.id];
    if (!d) continue;
    if (d.code === "Allowed" && d.allowedAmount != null) insurer += d.allowedAmount;
    if (d.code === "OwnersAccount") {
      const amt = d.allowedAmount ?? l.amount;
      const pct = d.customerPercent ?? est.defaultCustomerPercent;
      const c = Math.round(amt * pct) / 100;
      customer += c; insurer += amt - c;
    }
  }
  insurer += draft.groups.reduce((a, g) => a + (g.allowedAmount || 0), 0);
  const total = est.lines.reduce((a, l) => a + l.amount, 0);
  const open = est.lines.filter((l) => !draft.decisions[l.id] || ["DismantleReport", "TestRun"].includes(draft.decisions[l.id].code)
    || (draft.decisions[l.id].code === "Allowed" && draft.decisions[l.id].allowedAmount == null)).length;
  return <TotalRow items={[["Estimate total", total], ["Customer (OA)", customer], [`Approved so far${open ? `, ${open} open` : ""}`, insurer + customer, true]]} />;
}
