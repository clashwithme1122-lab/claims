import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, ChevronUp, Ellipsis, Paperclip, Plus, Search, Star, X } from "lucide-react";
import { ComplianceDocuments, type ComplianceDocument } from "./ComplianceDocuments";
import { calculateAssessment, calculateClaim, formatAud, variationClaimValue, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type Preferences = { favorites: string[]; archived: string[] };
type Props = {
  projects: ProjectRecord[]; claims: ClaimRecord[]; variations: VariationRecord[];
  documents: ComplianceDocument[]; documentError: string; onDocumentsAdded: () => Promise<void>;
  onClaim: (claim: ClaimRecord) => void; onEditClaim: (claim: ClaimRecord) => void;
  onCreate: (projectId?: string) => void; onAddProject?: () => void;
  onProjectChange?: (project: ProjectRecord | null) => void; onContractChange?: (open: boolean) => void; preferenceKey: string;
};

function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <div className="pb-menu" ref={root}>
    <button className="pb-round" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={19} /></button>
    {open && <div className="pb-menu-items">{children(() => setOpen(false))}</div>}
  </div>;
}

function values(project: ProjectRecord, claims: ClaimRecord[], variations: VariationRecord[]) {
  const approved = claims.filter(c => c.status === "assessed").sort((a, b) => b.claimNumber - a.claimNumber)[0];
  const latest = claims.slice().sort((a, b) => b.claimNumber - a.claimNumber)[0];
  const assessment = approved ? calculateAssessment(project, approved) : null;
  const approvedVariations = variations.filter(v => v.status === "approved").reduce((sum, v) => sum + variationClaimValue(v), 0);
  const total = Number(project.originalContractValue || 0) + approvedVariations;
  const gross = assessment?.grossCumulative ?? (latest ? calculateClaim(project, latest, variations).grossCumulative : 0);
  const retention = assessment ? assessment.retentionWithheld - assessment.retentionReleased : 0;
  return { approved, latest, total, gross, retention, approvedVariations, percent: total ? Math.max(0, Math.min(100, gross / total * 100)) : 0 };
}
function Ring({ value }: { value: number }) {
  return <span className="pb-ring" style={{ background: `conic-gradient(#00577c ${value}%, #cbdfe7 0)` }}><i /></span>;
}
function Metrics({ project, claims, variations }: { project: ProjectRecord; claims: ClaimRecord[]; variations: VariationRecord[] }) {
  const v = values(project, claims, variations);
  return <div className="pb-metrics">
    <div className="pb-completion"><Ring value={v.percent} /><span><b>{Math.round(v.percent)}%</b><small>Complete</small></span></div>
    {[[formatAud(v.total), "Total contract value"], [formatAud(v.approvedVariations), "Total variations"], [formatAud(v.retention), "Retention"], [String(project.contractLines.length || project.contractNumber ? 1 : 0), "Contracts"], [String(claims.filter(c => c.status === "submitted").length), "Pending claims"]].map(([amount, label]) => <div key={label}><b>{amount}</b><small>{label}</small></div>)}
  </div>;
}
function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="pb-search"><Search size={20} /><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} /></label>;
}

export function ProjectBrowser({ projects, claims, variations, documents, documentError, onDocumentsAdded, onClaim, onEditClaim, onCreate, onAddProject, onProjectChange, onContractChange, preferenceKey }: Props) {
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey) || "{}");
      return { favorites: Array.isArray(saved.favorites) ? saved.favorites : [], archived: Array.isArray(saved.archived) ? saved.archived : [] };
    } catch { return { favorites: [], archived: [] }; }
  });
  const [tab, setTab] = useState<"favorites" | "other" | "archived">(() => preferences.favorites.length ? "favorites" : "other");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [contract, setContract] = useState(false);
  const [detailTab, setDetailTab] = useState<"claims" | "compliance">("claims");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [attachments, setAttachments] = useState(false);
  const [claimSearch, setClaimSearch] = useState("");
  const toggle = (kind: keyof Preferences, id: string) => {
    const next = { ...preferences, [kind]: preferences[kind].includes(id) ? preferences[kind].filter(x => x !== id) : [...preferences[kind], id] };
    setPreferences(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); } catch { /* Keep the current session usable. */ }
  };
  const open = (p: ProjectRecord, showContract = false) => { setSelected(p.id); setContract(showContract); setDetailTab("claims"); setClaimSearch(""); onProjectChange?.(p); onContractChange?.(showContract); };
  const close = () => { setSelected(null); setContract(false); setSearch(""); onProjectChange?.(null); onContractChange?.(false); };
  const project = projects.find(p => p.id === selected);
  if (project) {
    const related = claims.filter(c => c.projectId === project.id).sort((a, b) => b.claimNumber - a.claimNumber);
    const vars = variations.filter(v => v.projectId === project.id);
    const v = values(project, related, vars);
    const draft = related.find(c => c.status === "draft");
    if (!contract) return <div className="pb-page">
      <button className="pb-back" onClick={close}><ArrowLeft size={16} /> All projects</button>
      <section className="pb-panel"><div className="pb-project-heading"><h2>{project.code ? `${project.code} - ` : ""}{project.name}</h2>
        <div className="pb-actions">{draft && <span className="pb-badge">1 DRAFT CLAIM</span>}<span className="pb-contact">{project.clientContact || "Primary contact"}<small>Primary contact</small></span>
          <Menu label="Project actions">{done => <><button onClick={() => { toggle("favorites", project.id); done(); }}>{preferences.favorites.includes(project.id) ? "Remove favourite" : "Add to favourites"}</button><button onClick={() => { toggle("archived", project.id); done(); close(); }}>{preferences.archived.includes(project.id) ? "Restore project" : "Archive in this browser"}</button><button onClick={() => { onCreate(project.id); done(); }}>New claim</button></>}</Menu></div>
      </div><Metrics project={project} claims={related} variations={vars} /></section>
      <section className="pb-panel"><div className="pb-toolbar"><SearchBox value={claimSearch} onChange={setClaimSearch} placeholder="Filter Contracts By..." /></div>
        <div className="pb-table-scroll"><table className="pb-table"><thead><tr><th>Ref</th><th>Contract</th><th>Approved</th><th>Total works</th><th>Progress</th><th>Claims</th><th /></tr></thead>
          <tbody>{`${project.contractNumber} ${project.packageName} ${project.name}`.toLowerCase().includes(claimSearch.toLowerCase()) && <tr>
            <td>{project.contractNumber || project.code || "01"}</td><td><button className="pb-link" onClick={() => open(project, true)}>{project.packageName || "Contract"}</button> {draft && <span className="pb-badge muted">DRAFT CLAIM</span>}</td>
            <td>{formatAud(v.approved ? calculateAssessment(project, v.approved).grossCumulative : 0)}</td><td>{formatAud(v.total)}</td><td>{Math.round(v.percent)}%</td><td>{related.length}</td>
            <td><div className="pb-actions"><Menu label="Contract actions">{done => <><button onClick={() => { open(project, true); done(); }}>View contract</button><button onClick={() => { onCreate(project.id); done(); }}>New claim</button>{draft && <button onClick={() => { onEditClaim(draft); done(); }}>Edit draft claim</button>}</>}</Menu>
              <button className="pb-arrow" aria-label="Open contract" onClick={() => open(project, true)}><ChevronRight size={21} /></button></div></td>
          </tr>}</tbody></table></div>
        {claimSearch && !`${project.contractNumber} ${project.packageName} ${project.name}`.toLowerCase().includes(claimSearch.toLowerCase()) && <p className="pb-empty">No matching contracts.</p>}
      </section>
    </div>;
    const shown = related.filter(c => `claim ${c.claimNumber} ${c.status}`.toLowerCase().includes(claimSearch.toLowerCase()));
    const breakdown = [
      ["Contract Works", project.originalContractValue, project.originalContractValue],
      ["Approved Variations", v.approved?.assessment?.variationsCumulative || 0, v.approvedVariations],
      ["Unapproved Variations", v.approved?.assessment?.unapprovedVariationsCumulative || 0, vars.filter(x => x.status === "submitted").reduce((s, x) => s + x.amount, 0)],
      ["Total Works", v.approved ? calculateAssessment(project, v.approved).grossCumulative : 0, v.total],
    ];
    return <div className="pb-page">
      <button className="pb-back" onClick={() => { setContract(false); setClaimSearch(""); onContractChange?.(false); }}><ArrowLeft size={16} /> All contracts</button>
      <div className="pb-summary-grid">
        <section className="pb-panel"><button className="pb-panel-title" onClick={() => setLeftOpen(!leftOpen)} aria-expanded={leftOpen}>#{project.contractNumber || project.code} &nbsp; {project.packageName || "Contract"} {leftOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</button>
          {leftOpen && <><table className="pb-table pb-breakdown"><thead><tr><th /><th>Approved to Date</th><th>When Complete</th></tr></thead><tbody>{breakdown.map(([label, approved, complete]) => <tr key={String(label)}><td>{label}</td><td>{formatAud(Number(approved))}</td><td>{formatAud(Number(complete))}</td></tr>)}</tbody></table>
            <div className="pb-summary-metrics"><span><Ring value={v.percent} /> {Math.round(v.percent)}% <small>Complete</small></span><span>{formatAud(v.total)}<small>Revised total</small></span><span>{formatAud(v.retention)}<small>Retention held</small></span></div></>}
        </section>
        <section className="pb-panel"><button className="pb-panel-title" onClick={() => setRightOpen(!rightOpen)} aria-expanded={rightOpen}>Respondent {rightOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</button>
          {rightOpen && <table className="pb-table pb-breakdown"><tbody>{[["Business Name", project.clientName], ["Representative", project.clientContact], ["Address", project.clientAddress || project.address], ["Email", project.clientEmail], ["ABN", project.clientAbn], ["Phone", project.clientPhone]].map(([label, value]) => <tr key={label}><td>{label}</td><td>{value || "—"}</td></tr>)}</tbody></table>}
        </section>
      </div>
      <section className="pb-panel"><div className="pb-toolbar pb-tabs">{(["claims", "compliance"] as const).map(t => <button key={t} className={detailTab === t ? "active" : ""} onClick={() => setDetailTab(t)}>{t === "claims" ? "Claims" : "Compliance"}</button>)}
        <button className="pb-round pb-attach" title="Claim attachments" aria-label="Claim attachments" onClick={() => setAttachments(true)}><Paperclip size={17} /></button></div>
        {detailTab === "compliance" ? <ComplianceDocuments project={project} documents={documents} onAdded={onDocumentsAdded} loadError={documentError} /> : <>
          <div className="pb-toolbar"><SearchBox value={claimSearch} onChange={setClaimSearch} placeholder="Filter Claims By..." /><button className="pb-primary" onClick={() => onCreate(project.id)}><Plus size={15} /> New claim</button></div>
          <h3 className="pb-section-label">Pending Claims</h3>
          {shown.filter(c => c.status !== "assessed").map(c => {
            const calc = calculateClaim(project, c, vars);
            const previous = Number(c.previousCertifiedAmount || 0) + Number(c.previousRetentionWithheld || 0) - Number(c.previousRetentionReleased || 0);
            const ratio = v.total ? Math.max(0, Math.min(100, previous / v.total * 100)) : 0;
            const current = v.total ? Math.max(0, Math.min(100 - ratio, (calc.grossCumulative - previous) / v.total * 100)) : 0;
            return <div className="pb-pending" key={c.id}><div className="pb-actions"><b>#{c.claimNumber}</b><span className="pb-badge muted">{c.status === "draft" ? "DRAFT CLAIM" : "SUBMITTED"}</span><button className="pb-action-end" onClick={() => c.status === "draft" ? onEditClaim(c) : onClaim(c)}>{c.status === "draft" ? "Edit" : "View"}</button></div>
              <div className="pb-bar"><i style={{ width: `${ratio}%` }} /><i style={{ width: `${current}%` }} /></div>
              <div className="pb-legend">{[["Previously Approved", previous], ["Claimed This Claim", calc.grossCumulative - previous], ["Claimed to Date", calc.grossCumulative], ["Yet to be Claimed", Math.max(0, v.total - calc.grossCumulative)]].map(([label, amount]) => <span key={String(label)}>{label}<b>{formatAud(Number(amount))}</b></span>)}</div>
            </div>;
          })}
          <h3 className="pb-section-label">Approved Claims</h3><div className="pb-table-scroll"><table className="pb-table"><thead><tr><th>Claim #</th><th>Period ending</th><th>Invoice Ref</th><th>Approved this Claim</th><th>Approved to Date</th><th /></tr></thead><tbody>
            {shown.filter(c => c.status === "assessed").map(c => { const a = calculateAssessment(project, c); return <tr key={c.id}><td>#{c.claimNumber}</td><td>{c.periodEnd}</td><td>{c.builderInvoiceNumber || "—"}</td><td>{formatAud(a.approvedAmount)}</td><td>{formatAud(a.grossCumulative)}</td><td><button className="pb-action-end" onClick={() => onClaim(c)}>View</button></td></tr>; })}
          </tbody></table></div>
          {!shown.length && <p className="pb-empty">No matching claims.</p>}
        </>}
      </section>
      {attachments && <div className="pb-overlay" onMouseDown={e => e.target === e.currentTarget && setAttachments(false)}><div className="pb-dialog" role="dialog" aria-label="Claim attachments">
        <div className="pb-project-heading"><h2>Claim attachments</h2><button className="pb-round" aria-label="Close" onClick={() => setAttachments(false)}><X size={17} /></button></div>
        {related.map(c => <div className="pb-attachment-row" key={c.id}><button className="pb-link" onClick={() => { setAttachments(false); onClaim(c); }}>Claim #{c.claimNumber}</button><span>{(c.attachmentNames || Object.values(c.attachmentNamesByGroup || {}).flat()).join(", ") || "No attachments"}</span></div>)}
        {!related.length && <p className="pb-empty">No claims yet.</p>}
      </div></div>}
    </div>;
  }
  const visible = projects.filter(p => {
    const archived = preferences.archived.includes(p.id) || p.active === false;
    const favorite = preferences.favorites.includes(p.id);
    return (tab === "archived" ? archived : !archived && (tab === "favorites" ? favorite : !favorite)) && `${p.code} ${p.name} ${p.clientName}`.toLowerCase().includes(search.toLowerCase());
  });
  return <div className="pb-page"><section className="pb-panel pb-list-toolbar"><div className="pb-tabs">{([["favorites", "Favourites"], ["other", "Other"], ["archived", "Archived"]] as const).map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
    <SearchBox value={search} onChange={setSearch} placeholder="Filter Projects By..." />{onAddProject && <button className="pb-primary pb-attach" onClick={onAddProject}>Add project</button>}</section>
    {visible.map(p => {
      const related = claims.filter(c => c.projectId === p.id);
      const vars = variations.filter(v => v.projectId === p.id);
      const drafts = related.filter(c => c.status === "draft").length;
      return <article className="pb-panel pb-card" key={p.id}><div className="pb-project-heading">
        <div className="pb-actions"><button className="pb-star" aria-label={preferences.favorites.includes(p.id) ? "Remove favourite" : "Add to favourites"} onClick={() => toggle("favorites", p.id)}><Star size={19} fill={preferences.favorites.includes(p.id) ? "#efbd19" : "none"} /></button>
          <button className="pb-link pb-name" onClick={() => open(p)}>{p.code ? `${p.code} - ` : ""}{p.name}</button></div>
        <div className="pb-actions">{drafts > 0 && <span className="pb-badge">{drafts} DRAFT {drafts === 1 ? "CLAIM" : "CLAIMS"}</span>}
          <Menu label={`Actions for ${p.name}`}>{done => <><button onClick={() => { open(p); done(); }}>View project</button><button onClick={() => { open(p, true); done(); }}>View contract</button><button onClick={() => { onCreate(p.id); done(); }}>New claim</button><button onClick={() => { toggle("favorites", p.id); done(); }}>{preferences.favorites.includes(p.id) ? "Remove favourite" : "Add to favourites"}</button>
            {p.active !== false && <button onClick={() => { toggle("archived", p.id); done(); }}>{preferences.archived.includes(p.id) ? "Restore in this browser" : "Archive in this browser"}</button>}</>}</Menu></div>
      </div><div className="pb-card-bottom"><Metrics project={p} claims={related} variations={vars} /><button className="pb-arrow" aria-label={`Open ${p.name}`} onClick={() => open(p)}><ChevronRight size={21} /></button></div></article>;
    })}
    {!visible.length && <div className="pb-panel pb-empty">No projects in this view.</div>}
  </div>;
}
