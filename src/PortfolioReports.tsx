import { useMemo, useState, type FormEvent } from "react";
import "./business.css";
import { ComplianceDocuments, type ComplianceDocument } from "./ComplianceDocuments";
import { ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, BriefcaseBusiness, FolderOpen, Star, Building2, Mail, Phone, ClipboardCheck, Clock3, CircleAlert, FileText, X } from "lucide-react";
import { calculateAssessment, calculateClaim, formatAud, variationClaimValue, variationStatusLabels, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type Records = { projects: ProjectRecord[]; claims: ClaimRecord[]; variations: VariationRecord[] };
type PortfolioProps = Records & { documents: ComplianceDocument[]; onDocumentsAdded: () => Promise<void>; documentError: string; onClaim: (claim: ClaimRecord) => void; onCreate: () => void; onProjectChange?: (project: ProjectRecord | null) => void; preferenceKey: string };
type Preferences = { favorites: string[]; archived: string[] };
const emptyPreferences: Preferences = { favorites: [], archived: [] };
function readPreferences(key: string): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null") as Partial<Preferences> | null;
    return { favorites: Array.isArray(value?.favorites) ? value.favorites : [], archived: Array.isArray(value?.archived) ? value.archived : [] };
  } catch { return emptyPreferences; }
}
function claimAmount(project: ProjectRecord, claim: ClaimRecord, variations: VariationRecord[]) {
  return claim.status === "assessed" ? calculateAssessment(project, claim).total : calculateClaim(project, claim, variations).thisClaimIncGst;
}
function latestClaim(claims: ClaimRecord[]) {
  return [...claims].sort((a, b) => b.claimNumber - a.claimNumber)[0];
}
function progress(project: ProjectRecord, claim?: ClaimRecord) {
  if (!claim || !project.originalContractValue) return 0;
  const completed = project.contractLines.reduce((sum, line) => sum + line.value * (Number(claim.contractProgress?.[line.id]) || 0) / 100, 0);
  return Math.min(100, Math.max(0, completed / project.originalContractValue * 100));
}
function dateText(value?: string) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export function PortfolioView({ projects, claims, variations, documents, onDocumentsAdded, documentError, onClaim, onCreate, onProjectChange, preferenceKey }: PortfolioProps) {
  const [preferences, setPreferences] = useState(() => readPreferences(preferenceKey));
  const [tab, setTab] = useState<"all" | "favorites" | "archived">("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"contract" | "claims" | "variations" | "compliance">("contract");
  const openProject = (item: ProjectRecord) => { setSelected(item.id); setDetailTab("contract"); onProjectChange?.(item); };
  const closeProject = () => { setSelected(null); onProjectChange?.(null); };
  const savePreference = (kind: keyof Preferences, id: string) => {
    const next = { ...preferences, [kind]: preferences[kind].includes(id) ? preferences[kind].filter((item) => item !== id) : [...preferences[kind], id] };
    setPreferences(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); } catch { /* Preferences remain available for this visit. */ }
  };
  const project = projects.find((item) => item.id === selected);
  const visible = projects.filter((item) => {
    const archived = preferences.archived.includes(item.id) || item.active === false;
    return (tab === "archived" ? archived : !archived && (tab !== "favorites" || preferences.favorites.includes(item.id))) && `${item.name} ${item.code} ${item.clientName} ${item.contractNumber}`.toLowerCase().includes(search.toLowerCase());
  });
  if (project) {
    const projectClaims = claims.filter((item) => item.projectId === project.id).sort((a, b) => b.claimNumber - a.claimNumber);
    const projectVariations = variations.filter((item) => item.projectId === project.id);
    return <div className="content-wrap business-page">
      <button className="business-back" onClick={closeProject}><ArrowLeft size={16} /> All projects</button>
      <div className="business-heading"><div><div className="business-kicker">PROJECT / {project.code || project.contractNumber || "REGISTER"}</div><h1>{project.name}</h1><p>{project.packageName || "Contract details"} · {project.clientName || "Client not set"}</p></div><button className="outline-button" onClick={() => savePreference("favorites", project.id)}><Star size={16} fill={preferences.favorites.includes(project.id) ? "currentColor" : "none"} /> Favorite</button></div>
      <div className="business-stats"><Stat label="Original contract" value={formatAud(project.originalContractValue)} /><Stat label="Claims" value={String(projectClaims.length)} /><Stat label="Variations" value={String(projectVariations.length)} /><Stat label="Contract progress" value={`${progress(project, latestClaim(projectClaims)).toFixed(1)}%`} /></div>
      <section className="business-panel"><div className="business-tabs">{([['contract', 'Contract works'], ['claims', 'Progress claims'], ['variations', 'Variations'], ['compliance', 'Compliance']] as const).map(([key, label]) => <button className={detailTab === key ? "selected" : ""} key={key} onClick={() => setDetailTab(key)}>{label}</button>)}</div>
        {detailTab === "compliance" ? <ComplianceDocuments project={project} documents={documents} onAdded={onDocumentsAdded} loadError={documentError} /> : <div className="business-table-wrap">{detailTab === "contract" ? <table className="business-table"><thead><tr><th>Ref</th><th>Description</th><th>When complete</th></tr></thead><tbody>{project.contractLines.map((line) => <tr key={line.id}><td>{line.ref}</td><td>{line.description}</td><td>{formatAud(line.value)}</td></tr>)}</tbody></table> : detailTab === "claims" ? <table className="business-table"><thead><tr><th>Claim</th><th>Period ending</th><th>Status</th><th>Amount inc GST</th><th /></tr></thead><tbody>{projectClaims.map((claim) => <tr key={claim.id}><td>PC-{String(claim.claimNumber).padStart(3, "0")}</td><td>{dateText(claim.periodEnd)}</td><td><span className={`status-pill status-${claim.status}`}>{claim.status}</span></td><td>{formatAud(claimAmount(project, claim, projectVariations))}</td><td><button className="text-link" onClick={() => onClaim(claim)}>View <ArrowRight size={14} /></button></td></tr>)}</tbody></table> : <table className="business-table"><thead><tr><th>Ref</th><th>Description</th><th>Status</th><th>Value</th></tr></thead><tbody>{projectVariations.map((item) => <tr key={item.id}><td>VO-{item.number}</td><td>{item.description}</td><td>{variationStatusLabels[item.status]}</td><td>{formatAud(variationClaimValue(item))}</td></tr>)}</tbody></table>}</div>}
        {((detailTab === "contract" && !project.contractLines.length) || (detailTab === "claims" && !projectClaims.length) || (detailTab === "variations" && !projectVariations.length)) && <p className="business-empty">No records in this section yet.</p>}
      </section>
      {project.active !== false && <div className="business-footer-actions"><button className="outline-button" onClick={() => { savePreference("archived", project.id); closeProject(); }}>{preferences.archived.includes(project.id) ? "Remove from local archive" : "Archive in this browser"}</button></div>}
    </div>;
  }
  return <div className="content-wrap business-page">
    <div className="business-heading"><div><h1>My Projects</h1></div><button className="primary-button" onClick={onCreate}>New claim <ArrowRight size={16} /></button></div>
    <div className="business-stats"><Stat label="Projects" value={String(projects.length)} /><Stat label="Contract value" value={formatAud(projects.reduce((sum, item) => sum + (item.originalContractValue || 0), 0))} /><Stat label="Progress claims" value={String(claims.length)} /><Stat label="Variations" value={String(variations.length)} /></div>
    <section className="business-panel"><div className="business-tabs">{([['all', 'Projects'], ['favorites', 'Favorites'], ['archived', 'Archive']] as const).map(([key, label]) => <button className={tab === key ? "selected" : ""} key={key} onClick={() => setTab(key)}>{label}</button>)}</div>
      <div className="business-filter"><input placeholder="Search projects or clients" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="business-project-list">{visible.map((item) => {
        const related = claims.filter((claim) => claim.projectId === item.id);
        const percent = progress(item, latestClaim(related));
        return <article className="business-project" key={item.id}><div className="business-project-icon"><BriefcaseBusiness size={20} /></div><div className="business-project-main"><button className="business-project-title" onClick={() => openProject(item)}>{item.name}</button><p>{item.packageName || item.contractNumber || "Contract"} · {item.clientName || "Client not set"}</p><div className="business-progress"><span style={{ width: `${percent}%` }} /></div><small>{percent.toFixed(1)}% of original works claimed</small></div><div className="business-project-value"><strong>{formatAud(item.originalContractValue)}</strong><small>{related.length} claims</small></div><button className="business-icon" aria-label={`${preferences.favorites.includes(item.id) ? "Remove favorite" : "Favorite"} ${item.name}`} onClick={() => savePreference("favorites", item.id)}><Star size={18} fill={preferences.favorites.includes(item.id) ? "currentColor" : "none"} /></button><button className="business-icon" aria-label={`Open ${item.name}`} onClick={() => openProject(item)}><ArrowRight size={18} /></button></article>;
      })}</div>{!visible.length && <div className="business-empty"><FolderOpen size={24} /><p>No projects in this view.</p></div>}
    </section>
    <p className="business-note">Favorites and archive selections are saved in this browser.</p>
  </div>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="business-stat"><span>{label}</span><strong>{value}</strong></div>;
}

export function CounterpartyView({ projects }: { projects: ProjectRecord[] }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const groups = useMemo(() => {
    const result = new Map<string, ProjectRecord[]>();
    for (const project of projects) {
      if (!project.clientName?.trim()) continue;
      const key = project.clientAbn?.trim() || project.clientName.trim().toLowerCase();
      result.set(key, [...(result.get(key) || []), project]);
    }
    return [...result.entries()].sort((a, b) => a[1][0].clientName.localeCompare(b[1][0].clientName));
  }, [projects]);
  const active = groups.find(([key]) => key === selected);
  const filtered = groups.filter(([, items]) => items.some((p) => `${p.clientName} ${p.clientAbn || ""} ${p.clientContact || ""}`.toLowerCase().includes(search.toLowerCase())));
  return <div className="content-wrap business-page">
    <div className="business-heading"><div><div className="business-kicker">WORKSPACE / DIRECTORY</div><h1>Counterparties</h1><p>Respondents and contacts from your project register.</p></div></div>
    <div className="business-stats"><Stat label="Counterparties" value={String(groups.length)} /><Stat label="Linked projects" value={String(groups.reduce((sum, [, items]) => sum + items.length, 0))} /></div>
    <section className="business-panel"><div className="business-filter"><input placeholder="Search company, ABN or contact" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      {active ? <div className="compliance-content"><button className="business-back" onClick={() => setSelected("")}><ArrowLeft size={15} /> Directory</button><h2>{active[1][0].clientName}</h2><p className="business-note">ABN {active[1][0].clientAbn || "not recorded"}</p>
        {active[1].map((p) => <article className="business-project" key={p.id}><div className="business-project-icon"><Building2 size={19} /></div><div className="business-project-main"><strong>{p.name}</strong><p>{p.clientContact || "Contact not recorded"}</p>{p.clientEmail && <p><Mail size={13} /> {p.clientEmail}</p>}{p.clientPhone && <p><Phone size={13} /> {p.clientPhone}</p>}<small>{p.clientAddress || "Address not recorded"}</small></div><strong>{formatAud(p.originalContractValue)}</strong></article>)}
      </div> : <div>{filtered.map(([key, items]) => <article className="business-project" key={key}><div className="business-project-icon"><Building2 size={19} /></div><div className="business-project-main"><button className="business-project-title" onClick={() => setSelected(key)}>{items[0].clientName}</button><p>{items[0].clientAbn ? `ABN ${items[0].clientAbn}` : "ABN not recorded"}</p></div><div className="business-project-value"><strong>{formatAud(items.reduce((sum, p) => sum + (p.originalContractValue || 0), 0))}</strong><small>{items.length} projects</small></div><button className="business-icon" aria-label={`Open ${items[0].clientName}`} onClick={() => setSelected(key)}><ArrowRight size={17} /></button></article>)}</div>}
      {!active && !filtered.length && <p className="business-empty">No matching counterparties.</p>}
    </section>
  </div>;
}

export function PaymentsView({ projects, claims, onRequestEarlyPayment }: Pick<Records, "projects" | "claims"> & { onRequestEarlyPayment: (claim: ClaimRecord, request: { requestedAmount: number; note: string }) => Promise<void> }) {
  const [projectId, setProjectId] = useState("");
  const [requestTarget, setRequestTarget] = useState<ClaimRecord | null>(null);
  const [requestAmount, setRequestAmount] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requestError, setRequestError] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const records = claims.filter((c) => c.status === "assessed" && (!projectId || c.projectId === projectId)).sort((a, b) => (b.paymentDate || b.periodEnd).localeCompare(a.paymentDate || a.periodEnd));
  const paid = records.reduce((sum, c) => sum + Number(c.amountPaid || 0), 0);
  const certified = records.reduce((sum, c) => sum + Math.max(0, Number(c.certifiedAmount || 0) - Number(c.previousCertifiedAmount || 0)), 0);
  const outstanding = (claim: ClaimRecord) => { const project = projects.find((item) => item.id === claim.projectId); return Math.max(0, project ? calculateAssessment(project, claim).thisPayment - Number(claim.amountPaid || 0) : 0); };
  const openRequest = (claim: ClaimRecord) => { setRequestTarget(claim); setRequestAmount(outstanding(claim).toFixed(2)); setRequestNote(""); setRequestError(""); };
  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (!requestTarget) return;
    const amount = Number(requestAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding(requestTarget) + 0.005) { setRequestError("Enter an amount above zero and no more than the unpaid assessed balance."); return; }
    setRequestBusy(true); setRequestError("");
    try { await onRequestEarlyPayment(requestTarget, { requestedAmount: amount, note: requestNote.trim() }); setRequestTarget(null); }
    catch (error) { setRequestError(error instanceof Error ? error.message : "Could not record the early payment request."); }
    finally { setRequestBusy(false); }
  };
  return <div className="content-wrap business-page"><div className="business-heading"><div><div className="business-kicker">WORKSPACE / PAYMENTS</div><h1>Payment tracking</h1><p>Track recorded payments against assessed claims, excluding GST.</p></div></div>
    <div className="business-stats"><Stat label="Assessed claims" value={String(records.length)} /><Stat label="Certified this period" value={formatAud(certified)} /><Stat label="Recorded paid" value={formatAud(paid)} /><Stat label="Balance" value={formatAud(certified - paid)} /></div>
    <section className="business-panel"><div className="business-report-filters"><label>Project<select value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
      <div className="business-table-wrap"><table className="business-table"><thead><tr><th>Project</th><th>Claim</th><th>Invoice</th><th>Payment date</th><th>Paid ex GST</th><th>Outstanding ex GST</th><th>Early payment</th></tr></thead><tbody>{records.map((c) => <tr key={c.id}><td>{c.projectName}</td><td>PC-{String(c.claimNumber).padStart(3, "0")}</td><td>{c.builderInvoiceNumber || "—"}</td><td>{dateText(c.paymentDate)}</td><td>{formatAud(c.amountPaid || 0)}</td><td>{formatAud(outstanding(c))}</td><td>{c.earlyPaymentRequest ? <span className="status-pill status-submitted">Requested · {formatAud(c.earlyPaymentRequest.requestedAmount)}</span> : outstanding(c) > 0 ? <button className="text-link" onClick={() => openRequest(c)}>Request early payment <ArrowRight size={14} /></button> : "No balance"}</td></tr>)}</tbody></table></div>
      {!records.length && <p className="business-empty">No assessed claims match this view.</p>}
    </section>
    <p className="business-note">Requests are recorded for follow-up only. Eligibility, offer terms, fees and any transfer are handled outside this workspace.</p>
    {requestTarget && <div className="business-modal-backdrop"><form className="business-modal" onSubmit={submitRequest}><div className="compliance-heading"><strong>Request early payment</strong><button type="button" className="business-icon" aria-label="Close" onClick={() => setRequestTarget(null)} disabled={requestBusy}><X size={16} /></button></div><p>PC-{String(requestTarget.claimNumber).padStart(3, "0")} · {requestTarget.projectName}</p><label>Requested amount (ex GST)<input type="number" min="0.01" max={outstanding(requestTarget)} step="0.01" required value={requestAmount} onChange={(event) => setRequestAmount(event.target.value)} /><small>Unpaid assessed balance: {formatAud(outstanding(requestTarget))}</small></label><label>Note (optional)<textarea rows={3} maxLength={500} value={requestNote} onChange={(event) => setRequestNote(event.target.value)} /></label>{requestError && <p className="form-message error-message">{requestError}</p>}<button className="primary-button" disabled={requestBusy}>{requestBusy ? "Recording…" : "Record request"}</button></form></div>}
  </div>;
}

type TodoItem = { key: string; title: string; detail: string; date: string; tone: "urgent" | "waiting" | "draft"; action: string; run: () => void };
export function TodosView({ projects, claims, variations, documents, documentError, onClaim, onVariations, onDocuments }: Records & { documents: ComplianceDocument[]; documentError: string; onClaim: (claim: ClaimRecord) => void; onVariations: () => void; onDocuments: () => void }) {
  const items: TodoItem[] = [];
  for (const claim of claims) {
    if (claim.status === "draft") items.push({ key: `claim-draft-${claim.id}`, title: `Finish draft claim PC-${String(claim.claimNumber).padStart(3, "0")}`, detail: `${claim.projectName} · period ending ${dateText(claim.periodEnd)}`, date: claim.periodEnd || "", tone: "draft", action: "Open claim", run: () => onClaim(claim) });
    if (claim.status === "submitted") items.push({ key: `claim-review-${claim.id}`, title: `Assess submitted claim PC-${String(claim.claimNumber).padStart(3, "0")}`, detail: `${claim.projectName} · period ending ${dateText(claim.periodEnd)}`, date: claim.periodEnd || "", tone: "waiting", action: "Open claim", run: () => onClaim(claim) });
  }
  for (const variation of variations) {
    const days = ageDays(variation.submittedDate || "");
    if (variation.status === "submitted" && days >= 21) items.push({ key: `variation-${variation.id}`, title: `Variation awaiting decision for ${days} days`, detail: `${variation.projectName} · VO-${variation.number} · ${variation.description}`, date: variation.submittedDate || "", tone: "urgent", action: "Open variations", run: onVariations });
  }
  for (const document of documents) {
    const remaining = document.expiryDate ? daysUntil(document.expiryDate) : null;
    if (remaining !== null && remaining <= 30) items.push({ key: `document-${document.id}`, title: remaining < 0 ? `${document.category} has expired` : remaining === 0 ? `${document.category} expires today` : `${document.category} expires in ${remaining} days`, detail: `${projects.find((project) => project.id === document.projectId)?.name || "Project"} · ${document.fileName}`, date: document.expiryDate || "", tone: remaining < 0 ? "urgent" : "waiting", action: "Open documents", run: onDocuments });
  }
  items.sort((a, b) => ({ urgent: 0, waiting: 1, draft: 2 }[a.tone] - { urgent: 0, waiting: 1, draft: 2 }[b.tone]) || a.date.localeCompare(b.date));
  const urgent = items.filter((item) => item.tone === "urgent").length;
  return <div className="content-wrap business-page">
    <div className="business-heading"><div><div className="business-kicker">WORKSPACE / ACTIONS</div><h1>To-do’s</h1><p>Claims, variations and compliance items that need attention.</p></div></div>
    <div className="business-stats"><Stat label="Open items" value={String(items.length)} /><Stat label="Urgent" value={String(urgent)} /><Stat label="Claims" value={String(items.filter((item) => item.key.startsWith("claim-")).length)} /><Stat label="Compliance alerts" value={String(items.filter((item) => item.key.startsWith("document-")).length)} /></div>
    {documentError && <p className="business-note">{documentError}</p>}
    <section className="business-panel todo-panel">{items.length ? items.map((item) => <article className={`todo-item todo-${item.tone}`} key={item.key}><span className="todo-icon">{item.tone === "urgent" ? <CircleAlert size={18} /> : item.tone === "draft" ? <FileText size={18} /> : <Clock3 size={18} />}</span><div className="todo-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><span className="todo-date">{item.date ? dateText(item.date) : ""}</span><button className="text-link" onClick={item.run}>{item.action}<ArrowRight size={14} /></button></article>) : <div className="business-empty"><ClipboardCheck size={24} /><p>Everything is up to date. No open items need attention.</p></div>}</section>
    <p className="business-note">Items are derived from current workspace records. Variation reminders use the existing 21-day threshold; compliance reminders appear within 30 days of expiry.</p>
  </div>;
}

type ReportKind = "contracts" | "claims" | "claimsByProject" | "variations" | "variationsByProject" | "compliance" | "retention" | "retentionAge" | "aging";
const reportLabels: Record<ReportKind, string> = { contracts: "Contract summary", claims: "Claims", claimsByProject: "Claims by project", variations: "Variations", variationsByProject: "Variations by project", compliance: "Compliance", retention: "Retention", retentionAge: "Retention aging", aging: "Claim aging" };
type ReportRow = { projectId: string; project: string; reference: string; description: string; status: string; date: string; value: number };
function ageDays(date: string) {
  const value = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  const now = Date.now();
  return Number.isFinite(value) ? Math.max(0, Math.floor((now - value) / 86400000)) : 0;
}
function daysUntil(date: string) {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;
  const dateDay = Date.UTC(year, month - 1, day) / 86400000;
  const now = new Date();
  return Math.round(dateDay - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}
function expiryStatus(date: string) {
  if (!date) return "No expiry";
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "Date not set";
  const expiryDay = Date.UTC(year, month - 1, day) / 86400000;
  const now = new Date();
  const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const days = Math.round(expiryDay - todayDay);
  return days < 0 ? "Expired" : days <= 30 ? `Expiring in ${days} days` : "Current";
}
function exportCsv(rows: ReportRow[], kind: ReportKind) {
  const csvCell = (value: string | number) => {
    const raw = String(value);
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [["Project", "Reference", "Description", "Status", "Date", kind === "compliance" ? "Documents" : "Value (AUD)"], ...rows.map((r) => [r.project, r.reference, r.description, r.status, r.date, r.value])].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `${kind}-report.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportsView({ projects, claims, variations, documents, documentError }: Records & { documents: ComplianceDocument[]; documentError: string }) {
  const [kind, setKind] = useState<ReportKind>("contracts");
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const allRows = useMemo<ReportRow[]>(() => {
    if (kind === "contracts") return projects.map((p) => ({ projectId: p.id, project: p.name, reference: p.contractNumber || p.code, description: p.packageName || "Original contract", status: p.active === false ? "Archived" : "Active", date: p.startDate || "", value: p.originalContractValue || 0 }));
    if (kind === "variations") return variations.map((v) => ({ projectId: v.projectId, project: v.projectName, reference: `VO-${v.number}`, description: v.description, status: variationStatusLabels[v.status], date: v.submittedDate || "", value: variationClaimValue(v) }));
    if (kind === "compliance") return documents.map((d) => ({ projectId: d.projectId, project: projects.find((p) => p.id === d.projectId)?.name || "Unknown project", reference: d.fileName, description: d.category, status: expiryStatus(d.expiryDate || ""), date: d.expiryDate || "", value: 1 }));
    if (kind === "claimsByProject") return projects.flatMap((project) => {
      const projectClaims = claims.filter((claim) => claim.projectId === project.id);
      if (!projectClaims.length) return [];
      const relatedVariations = variations.filter((variation) => variation.projectId === project.id);
      const assessed = projectClaims.filter((claim) => claim.status === "assessed").length;
      const submitted = projectClaims.filter((claim) => claim.status === "submitted").length;
      const drafts = projectClaims.filter((claim) => claim.status === "draft").length;
      const latestDate = projectClaims.reduce((latest, claim) => claim.periodEnd > latest ? claim.periodEnd : latest, "");
      return [{ projectId: project.id, project: project.name, reference: `${projectClaims.length} claims`, description: `${assessed} assessed · ${submitted} awaiting assessment · ${drafts} drafts`, status: "Project total", date: latestDate, value: projectClaims.reduce((sum, claim) => sum + claimAmount(project, claim, relatedVariations), 0) }];
    });
    if (kind === "variationsByProject") return projects.flatMap((project) => {
      const projectVariations = variations.filter((variation) => variation.projectId === project.id);
      if (!projectVariations.length) return [];
      const counts = new Map<string, number>();
      for (const variation of projectVariations) counts.set(variationStatusLabels[variation.status], (counts.get(variationStatusLabels[variation.status]) || 0) + 1);
      const latestDate = projectVariations.reduce((latest, variation) => variation.submittedDate > latest ? variation.submittedDate : latest, "");
      return [{ projectId: project.id, project: project.name, reference: `${projectVariations.length} variations`, description: [...counts].map(([label, count]) => `${count} ${label.toLowerCase()}`).join(" · "), status: "Project total", date: latestDate, value: projectVariations.reduce((sum, variation) => sum + variationClaimValue(variation), 0) }];
    });
    if (kind === "retention") {
      const latestByProject = new Map<string, ClaimRecord>();
      for (const claim of claims) {
        const current = latestByProject.get(claim.projectId);
        if (!current || claim.claimNumber > current.claimNumber) latestByProject.set(claim.projectId, claim);
      }
      return [...latestByProject.values()].flatMap((claim) => {
        const project = projects.find((item) => item.id === claim.projectId);
        if (!project) return [];
        const relatedVariations = variations.filter((item) => item.projectId === project.id);
        const calc = calculateClaim(project, claim, relatedVariations);
        const assessed = claim.status === "assessed" ? calculateAssessment(project, claim) : null;
        const withheld = assessed?.retentionWithheld ?? calc.retentionWithheld;
        const released = assessed?.retentionReleased ?? calc.retentionReleased;
        return [{ projectId: claim.projectId, project: claim.projectName, reference: `PC-${String(claim.claimNumber).padStart(3, "0")}`, description: "Outstanding retention at latest claim", status: claim.status, date: claim.periodEnd || "", value: Math.max(0, withheld - released) }];
      });
    }
    if (kind === "retentionAge") {
      const latestAssessedByProject = new Map<string, ClaimRecord>();
      for (const claim of claims.filter((item) => item.status === "assessed")) {
        const current = latestAssessedByProject.get(claim.projectId);
        if (!current || claim.claimNumber > current.claimNumber) latestAssessedByProject.set(claim.projectId, claim);
      }
      return [...latestAssessedByProject.values()].flatMap((claim) => {
        const project = projects.find((item) => item.id === claim.projectId);
        if (!project) return [];
        const calculation = calculateAssessment(project, claim);
        return [{ projectId: claim.projectId, project: claim.projectName, reference: `PC-${String(claim.claimNumber).padStart(3, "0")}`, description: `${ageDays(claim.periodEnd)} days since latest assessed claim`, status: "Assessed", date: claim.periodEnd || "", value: Math.max(0, calculation.retentionWithheld - calculation.retentionReleased) }];
      });
    }
    return claims.flatMap((c) => {
      const p = projects.find((item) => item.id === c.projectId);
      if (!p) return [];
      const ref = `PC-${String(c.claimNumber).padStart(3, "0")}`;
      if (kind === "aging" && c.status === "assessed") return [];
      return [{ projectId: c.projectId, project: c.projectName, reference: ref, description: kind === "aging" ? `${ageDays(c.periodEnd)} days since period end` : "Progress claim", status: c.status, date: c.periodEnd || "", value: claimAmount(p, c, variations.filter((v) => v.projectId === p.id)) }];
    });
  }, [kind, projects, claims, variations, documents]);
  const statuses = [...new Set(allRows.map((r) => r.status))].sort();
  const rows = allRows.filter((r) => (!projectId || r.projectId === projectId) && (!status || r.status === status) && (!from || (r.date && r.date >= from)) && (!to || (r.date && r.date <= to)));
  return <div className="content-wrap business-page">
    <div className="business-heading"><div><div className="business-kicker">WORKSPACE / REPORTING</div><h1>Reports</h1><p>Review contract and claim activity across your projects.</p></div><button className="primary-button" disabled={!rows.length} onClick={() => exportCsv(rows, kind)}><ArrowDownToLine size={16} /> Export CSV</button></div>
    <section className="business-panel"><div className="business-tabs business-report-tabs">{(Object.keys(reportLabels) as ReportKind[]).map((key) => <button key={key} className={kind === key ? "selected" : ""} onClick={() => { setKind(key); setStatus(""); }}>{reportLabels[key]}</button>)}</div>
      {kind === "compliance" && documentError && <p className="business-note">{documentError}</p>}
      <div className="business-report-filters"><label>Project<select value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select></label><label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label><button className="text-link" onClick={() => { setProjectId(""); setStatus(""); setFrom(""); setTo(""); }}>Clear filters</button></div>
      <div className="business-report-summary"><BarChart3 size={19} /><span>{rows.length} records</span><strong>{kind === "compliance" ? `${rows.length} documents` : formatAud(rows.reduce((sum, r) => sum + r.value, 0))}</strong></div>
      <div className="business-table-wrap"><table className="business-table"><thead><tr><th>Project</th><th>Reference</th><th>Description</th><th>Status</th><th>{kind === "compliance" ? "Expiry" : "Date"}</th><th>{kind === "compliance" ? "Documents" : "Value"}</th></tr></thead><tbody>{rows.map((r, i) => <tr key={`${r.reference}-${i}`}><td>{r.project}</td><td>{r.reference}</td><td>{r.description}</td><td>{r.status}</td><td>{dateText(r.date)}</td><td>{kind === "compliance" ? r.value : formatAud(r.value)}</td></tr>)}</tbody></table></div>
      {!rows.length && <p className="business-empty">No records match these filters.</p>}
    </section>
    <p className="business-note">Retention shows the outstanding balance from each project’s latest claim. Retention aging measures the days since its latest assessed claim; it does not split balances into separate retention tranches. Claim aging uses the period end date; compliance records warn when a document expires within 30 days.</p>
  </div>;
}
