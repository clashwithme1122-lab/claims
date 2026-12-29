import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { collection, doc, getDocs, runTransaction, serverTimestamp, updateDoc, where, query } from "firebase/firestore";
import { ArrowRight, Check, Plus, Printer, Search, X } from "lucide-react";
import { db } from "./firebase";
import type { AppRole } from "./auth/AuthContext";
import { calculateVariationAmount, formatAud, variationClaimValue, variationLineTotal, variationStatusLabels, type ProjectRecord, type VariationLine, type VariationRecord, type VariationStatus } from "./claim-model";
import { VariationPdfPreview } from "./VariationPdf";

type Session = { user: { uid: string; email: string | null }; displayName: string; role: AppRole };
const statuses: VariationStatus[] = ["submitted", "approved", "noCost", "noted", "assessing", "reserved", "withdrawn"];
const today = () => new Date().toISOString().slice(0, 10);
const errorMessage = (error: unknown) => {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "permission-denied") return "Firestore rules blocked this request. Publish the updated firestore.rules in Firebase Console.";
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
};
const daysOutstanding = (date: string) => !date ? 0 : Math.max(0, Math.floor((new Date(`${today()}T00:00:00Z`).getTime() - new Date(`${date}T00:00:00Z`).getTime()) / 86400000));
const newLine = (section: VariationLine["section"]): VariationLine => ({ id: crypto.randomUUID(), description: "", quantity: 1, unit: "ea", rate: 0, section });

export function VariationsPage({ session, openCreate = 0, onCreateHandled }: { session: Session; openCreate?: number; onCreateHandled?: () => void }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [printTarget, setPrintTarget] = useState<VariationRecord | "register" | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const projectQuery = session.role === "admin" ? collection(db, "projects") : query(collection(db, "projects"), where("assignedUserIds", "array-contains", session.user.uid));
      const variationQuery = session.role === "admin" ? collection(db, "variations") : query(collection(db, "variations"), where("assignedUserIds", "array-contains", session.user.uid));
      const [projectSnapshot, variationSnapshot] = await Promise.all([getDocs(projectQuery), getDocs(variationQuery)]);
      setProjects(projectSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)));
      setVariations(variationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as VariationRecord)).sort((a, b) => b.number - a.number));
    } catch (loadError) { setError(errorMessage(loadError)); }
    finally { setLoading(false); }
  }, [session.role, session.user.uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (openCreate) { setShowNew(true); onCreateHandled?.(); } }, [openCreate, onCreateHandled]);
  const filtered = useMemo(() => variations.filter((item) => `${item.description} ${item.projectName} ${item.projectCode} ${variationStatusLabels[item.status]}`.toLowerCase().includes(search.toLowerCase())), [variations, search]);

  const createVariation = async (project: ProjectRecord, description: string, lines: VariationLine[], submittedDate: string) => {
    const projectRef = doc(db, "projects", project.id);
    const variationRef = doc(collection(db, "variations"));
    const amount = calculateVariationAmount(lines);
    await runTransaction(db, async (transaction) => {
      const fresh = await transaction.get(projectRef);
      if (!fresh.exists()) throw new Error("This project was removed. Refresh and try again.");
      const number = Number(fresh.data().lastVariationNumber || 0) + 1;
      transaction.update(projectRef, { lastVariationNumber: number, updatedAt: serverTimestamp() });
      transaction.set(variationRef, { projectId: project.id, projectName: project.name, projectCode: project.code || project.contractNumber || "PROJECT", assignedUserIds: project.assignedUserIds, number, description, amount, lines, status: "submitted", submittedDate, createdByUid: session.user.uid, createdAt: serverTimestamp() });
    });
    setNotice("Variation quote saved and added to the register."); setShowNew(false); await refresh();
  };
  const save = async (item: VariationRecord, patch: { status?: VariationStatus; approvalReference?: string; approvedAmount?: number | null; openingProgressPercent?: number }, message: string) => {
    try { await updateDoc(doc(db, "variations", item.id), patch); setNotice(message); await refresh(); }
    catch (saveError) { setError(errorMessage(saveError)); }
  };
  const approved = variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item), 0);
  const awaiting = variations.filter((item) => item.status === "submitted").length;
  const overdue = variations.filter((item) => item.status === "submitted" && daysOutstanding(item.submittedDate) >= 21);
  const totals = statuses.map((status) => ({ status, count: variations.filter((item) => item.status === status).length, amount: variations.filter((item) => item.status === status).reduce((sum, item) => sum + (item.status === "approved" ? variationClaimValue(item) : item.status === "noCost" ? 0 : Number(item.amount || 0)), 0) })).filter((item) => item.count);

  return <div className="content-wrap workspace-page">
    <div className="welcome-row workspace-heading"><div><div className="eyebrow">WORKSPACE <span className="eyebrow-dot" /> VARIATION REGISTER</div><h1>Variations<span className="wave">.</span></h1><p className="lede">Prepare add and deduct quotes, track decisions and carry approved values into claims.</p></div><button className="primary-button" onClick={() => setShowNew(true)} disabled={!projects.length}><Plus size={16} /> Add variation</button></div>
    <div className="claim-metrics"><div><span>Variations recorded</span><strong>{variations.length}</strong></div><div><span>Approved value</span><strong>{formatAud(approved)}</strong></div><div><span>Awaiting approval</span><strong>{awaiting}</strong></div><div className={overdue.length ? "metric-alert" : ""}><span>Pending 21+ days</span><strong>{overdue.length}</strong></div></div>
    <div className="variation-status-totals">{totals.map((item) => <span key={item.status}><b>{variationStatusLabels[item.status]}</b> {item.count} · {formatAud(item.amount)}</span>)}</div>
    <div className="workspace-toolbar"><div className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search variations" /></div><div className="workspace-count">{filtered.length} records</div></div>
    {notice && <div className="workspace-notice"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}{error && <div className="form-message error-message">{error}</div>}
    <div className="variation-register-actions"><button className="outline-button" onClick={() => setPrintTarget("register")}><Printer size={14} /> Print register PDF</button></div>
    <section className="panel data-panel"><div className="table-scroll"><table className="workspace-table variations-table"><thead><tr><th>VARIATION</th><th>PROJECT</th><th>QUOTE / APPROVED VALUE</th><th>STATUS</th><th>SUBMITTED</th><th>OUTSTANDING</th>{session.role === "admin" && <><th>APPROVAL REF</th><th>APPROVED AMOUNT</th><th>OPENING %</th><th>STATUS</th></>}<th>PDF</th></tr></thead><tbody>
      {loading ? <tr><td className="empty-cell" colSpan={session.role === "admin" ? 11 : 7}><div className="spinner spinner-small" /> Loading variations…</td></tr> : filtered.length ? filtered.map((item) => {
        const days = item.status === "submitted" ? daysOutstanding(item.submittedDate) : null;
        return <tr key={item.id} className={days !== null && days >= 21 ? "variation-overdue" : ""}>
          <td><strong>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</strong><span className="table-subline">{item.description}</span></td><td>{item.projectName}</td>
          <td>{formatAud(item.amount)}{item.status === "approved" && item.approvedAmount !== undefined && item.approvedAmount !== null && <span className="table-subline">Approved: {formatAud(item.approvedAmount)}</span>}</td>
          <td><span className={`status-pill status-${item.status}`}>{variationStatusLabels[item.status]}</span></td><td>{item.submittedDate || "—"}</td><td>{days === null ? "—" : `${days} days`}</td>
          {session.role === "admin" && <><td><input className="register-inline-input" defaultValue={item.approvalReference || ""} aria-label={`${item.projectCode} approval reference`} onBlur={(event) => event.target.value !== (item.approvalReference || "") && void save(item, { approvalReference: event.target.value.trim() }, "Approval reference saved.")} placeholder="Reference" /></td><td><input className="register-inline-input" type="number" step="0.01" defaultValue={item.approvedAmount ?? ""} aria-label={`${item.projectCode} approved amount`} onBlur={(event) => void save(item, { approvedAmount: event.target.value === "" ? null : Number(event.target.value) }, "Approved amount saved; claims will use this value.")} placeholder="Use quote" /></td><td><input className="opening-progress-input" type="number" min="0" max="100" step="0.1" defaultValue={item.openingProgressPercent ?? (item.status === "approved" ? 100 : 0)} aria-label={`${item.projectCode} VO ${item.number} opening progress`} onBlur={(event) => void save(item, { openingProgressPercent: Math.min(100, Math.max(0, Number(event.target.value) || 0)) }, "Opening cumulative percentage saved.")} /></td><td><select className="status-select" value={item.status} onChange={(event) => void save(item, { status: event.target.value as VariationStatus }, `${item.projectCode}-VO-${String(item.number).padStart(3, "0")} status updated.`)}>{statuses.map((status) => <option key={status} value={status}>{variationStatusLabels[status]}</option>)}</select></td></>}
          <td><button className="action-link" onClick={() => setPrintTarget(item)}>Print quote <ArrowRight size={12} /></button></td>
        </tr>;
      }) : <tr><td className="empty-cell" colSpan={session.role === "admin" ? 11 : 7}>{projects.length ? "No variations yet. Add one to make it available to claims." : "Add a project before recording a variation."}</td></tr>}
    </tbody></table></div><div className="table-footer"><span>Submitted VOs can be claimed explicitly. No-cost VOs do not increase claim values.</span><span><i className="live-dot" /> Firestore</span></div></section>
    {showNew && <VariationModal projects={projects} session={session} onClose={() => setShowNew(false)} onSave={createVariation} />}
    {printTarget && <VariationPdfPreview item={printTarget === "register" ? undefined : printTarget} items={printTarget === "register" ? filtered : undefined} onClose={() => setPrintTarget(null)} />}
  </div>;
}

function VariationModal({ projects, session, onClose, onSave }: { projects: ProjectRecord[]; session: Session; onClose: () => void; onSave: (project: ProjectRecord, description: string, lines: VariationLine[], date: string) => Promise<void> }) {
  const [projectId, setProjectId] = useState(projects[0]?.id || "");
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<VariationLine[]>([newLine("add")]);
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = calculateVariationAmount(lines);
  const setLine = (id: string, patch: Partial<VariationLine>) => setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); const project = projects.find((item) => item.id === projectId); if (!project) return;
    if (!lines.some((line) => line.description.trim() && Number(line.quantity) > 0)) { setError("Add at least one line with a description and quantity."); return; }
    setBusy(true); setError("");
    try { await onSave(project, description.trim(), lines.map((line) => ({ ...line, description: line.description.trim(), quantity: Number(line.quantity) || 0, rate: Number(line.rate) || 0, unit: line.unit.trim() })), date); }
    catch (saveError) { setError(errorMessage(saveError)); } finally { setBusy(false); }
  };
  const group = (section: VariationLine["section"], title: string) => <section className="vo-entry-section"><div className="vo-entry-heading"><div><h3>{title}</h3><span>{section === "omit" ? "Deducted from the variation total" : "Added to the variation total"}</span></div><button type="button" className="outline-button" onClick={() => setLines((current) => [...current, newLine(section)])}><Plus size={13} /> Add line</button></div><div className="vo-line-head"><span>Description</span><span>Qty</span><span>Unit</span><span>Rate ex GST</span><span>Item total</span><span /></div>{lines.filter((line) => line.section === section).map((line) => <div className="vo-line-edit" key={line.id}><input required placeholder="Work description" value={line.description} onChange={(event) => setLine(line.id, { description: event.target.value })} /><input required type="number" min="0" step="0.001" value={line.quantity} onChange={(event) => setLine(line.id, { quantity: Number(event.target.value) })} /><input required value={line.unit} onChange={(event) => setLine(line.id, { unit: event.target.value })} placeholder="m²" /><input required type="number" min="0" step="0.01" value={line.rate} onChange={(event) => setLine(line.id, { rate: Number(event.target.value) })} /><strong>{formatAud(variationLineTotal(line))}</strong><button type="button" className="icon-button" aria-label="Remove quote line" disabled={lines.filter((entry) => entry.section === section).length === 1} onClick={() => setLines((current) => current.filter((entry) => entry.id !== line.id))}><X size={14} /></button></div>)}</section>;
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card vo-modal"><div className="modal-header"><div><div className="section-kicker">VARIATION QUOTE</div><h2>Prepare a variation</h2><p>Enter omissions and additions. Omit/Deduct lines reduce the variation value.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form className="modal-form workspace-form" onSubmit={submit}><div className="form-grid"><label>Project<select required value={projectId} onChange={(event) => setProjectId(event.target.value)}>{projects.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Variation title<input required maxLength={200} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the requested change" /></label><label>Date submitted<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label></div>{group("omit", "Omit / Deduct")}{group("add", "Add")}<div className="vo-total-row"><span>Variation total · ex GST</span><strong>{formatAud(amount)}</strong></div>{error && <div className="form-message error-message">{error}</div>}<div className="modal-actions"><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : session.role === "admin" ? "Save variation quote" : "Submit variation quote"}</button></div></div></form></div></div>;
}
