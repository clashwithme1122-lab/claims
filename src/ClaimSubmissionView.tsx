import { useState } from "react";
import { ChevronDown, ChevronRight, History, MessageSquareText, MoreHorizontal, Pencil, Printer, Filter, SquareMinus, SquarePlus, X, MessagesSquare } from "lucide-react";
import { ComplianceDocuments, type ComplianceDocument } from "./ComplianceDocuments";
import { ClaimPdfPreview } from "./ClaimPdf";
import { calculateAssessment, calculateClaim, formatAud, variationClaimValue, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";
import { LineSupportingInformation } from "./LineSupportingInformation";

type Props = {
  claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; history: ClaimRecord[];
  documents: ComplianceDocument[]; documentError: string; onDocumentsAdded: () => Promise<void>;
  onClose: () => void; onEdit: () => void; onSelect: (claim: ClaimRecord) => void;
  onComments: (patch: Partial<ClaimRecord>) => Promise<void>;
  authorName: string;
};
const dateLabel = (value?: string) => {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return day ? `${day}/${month}/${year}` : value;
};
const percent = (value: number) => `${Number(value || 0).toFixed(2)}%`;

export function ClaimSubmissionView({ claim, project, variations, history, documents, documentError, onDocumentsAdded, onClose, onEdit, onSelect, onComments, authorName }: Props) {
  const [tab, setTab] = useState<"claim" | "compliance" | "retention" | "comments" | "history">("claim");
  const [reason, setReason] = useState<{ label: string; from: number; to: number; prior: number; complete: number; text: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [showZero, setShowZero] = useState(true);
  const [worksOpen, setWorksOpen] = useState(true);
  const [variationsOpen, setVariationsOpen] = useState(true);
  const [pdf, setPdf] = useState(false);
  const [pdfType, setPdfType] = useState<"payment" | "schedule">("payment");
  const [claimant, setClaimant] = useState(claim.claimantComments || "");
  const [respondent, setRespondent] = useState(claim.respondentComments || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [supporting, setSupporting] = useState<{ id: string; ref: string; description: string } | null>(null);
  const [variationSearch, setVariationSearch] = useState("");
  const calc = calculateClaim(project, claim, variations);
  const assessment = claim.status === "assessed" ? calculateAssessment(project, claim) : null;
  const previous = assessment?.previousGrossApproved ?? (Number(claim.previousCertifiedAmount || 0) + Number(claim.previousRetentionWithheld || 0) - Number(claim.previousRetentionReleased || 0));
  const approved = assessment?.approvedAmount ?? 0;
  const approvedToDate = assessment?.grossCumulative ?? previous;
  const difference = assessment ? approvedToDate - calc.grossCumulative : 0;
  const lines = (claim.lockedProjectSnapshot?.contractLines ?? project.contractLines).map((line) => {
    const prior = Number(claim.previousContractProgress?.[line.id] ?? line.openingPercent ?? 0);
    const claimed = Number(claim.contractProgress?.[line.id] ?? prior);
    const assessed = assessment ? Number(claim.assessmentContractProgress?.[line.id] ?? claimed) : null;
    return { id: line.id, ref: line.ref, description: line.description, value: line.value, prior, claimed, assessed, reason: claim.assessmentReasons?.[line.id] || "" };
  }).filter((line) => showZero || line.claimed !== 0 || line.prior !== 0);
  const variationRows = (claim.lockedVariationsSnapshot || variations).filter((v) => v.status === "approved" || claim.unapprovedVariationIds?.includes(v.id) || claim.previousUnapprovedVariationIds?.includes(v.id)).map((v) => {
    const value = variationClaimValue(v);
    const prior = v.status === "submitted" ? Number(claim.previousUnapprovedVariationAmounts?.[v.id] || 0) : value * Number(claim.previousVariationProgress?.[v.id] ?? v.openingProgressPercent ?? 0) / 100;
    const claimed = v.status === "submitted" ? prior + (claim.unapprovedVariationIds?.includes(v.id) ? Number(v.amount) : 0) : value * Number(claim.variationProgress?.[v.id] ?? 100) / 100;
    const assessed = assessment ? v.status === "submitted" ? Number(claim.assessmentUnapprovedVariationAmounts?.[v.id] ?? claimed) : value * Number(claim.assessmentVariationProgress?.[v.id] ?? claim.variationProgress?.[v.id] ?? 100) / 100 : null;
    return { id: v.id, ref: String(v.number).padStart(3, "0"), description: v.description, value, prior, claimed, assessed, reason: claim.assessmentReasons?.[v.id] || "" };
  }).filter((line) => showZero || line.claimed !== 0 || line.prior !== 0);
  const contractTotal = Number(claim.lockedProjectSnapshot?.originalContractValue ?? project.originalContractValue) + variationRows.reduce((sum, row) => sum + row.value, 0);
  const remaining = Math.max(0, contractTotal - approvedToDate);
  const disputed = assessment ? Math.max(0, -difference) : 0;
  const barTotal = Math.max(1, previous + Math.max(0, approved) + disputed + Math.max(0, remaining - disputed));
  const withheld = assessment?.retentionWithheld ?? calc.retentionWithheld;
  const released = assessment?.retentionReleased ?? calc.retentionReleased;
  const previousWithheld = Number(claim.previousRetentionWithheld || 0);
  const previousReleased = Number(claim.previousRetentionReleased || 0);
  const save = async () => {
    setBusy(true); setMessage("");
    try { await onComments({ claimantComments: claimant, respondentComments: respondent }); setMessage("Comments saved."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Could not save comments."); }
    finally { setBusy(false); }
  };
  const sectionHeading = (label: string, open: boolean, toggle: () => void) => <button className="ref-section-heading" onClick={toggle} aria-expanded={open}>{open ? <SquareMinus size={21} /> : <SquarePlus size={21} />}{label}</button>;
  const progressBar = (value: number, tone = "green") => <span className={`ref-track ${tone}`}><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>;
  const lineActions = (line: { id: string; ref: string; description: string; value: number; prior: number; claimed: number; assessed: number | null; reason: string }, isContract: boolean) => {
    const factor = isContract ? line.value / 100 : 1;
    const hasInfo = Boolean(claim.lineSupportingInformation?.[line.id]?.length);
    return <div className="ref-line-actions">
      <button className={`ref-comment-button ${hasInfo ? "has-info" : ""}`} title="Supporting information" aria-label={`Supporting information for ${line.ref}`} onClick={() => setSupporting(line)}><MessagesSquare size={18} /></button>
      <button className="ref-comment-button" title={assessment ? "Adjustment details" : "Edit claim"} aria-label={assessment ? `Adjustment details for ${line.ref}` : `Edit claim line ${line.ref}`} onClick={() => assessment && line.assessed !== null ? setReason({ label: `${line.ref} ${line.description}`, from: line.claimed * factor, to: line.assessed * factor, prior: line.prior * factor, complete: line.value, text: line.reason }) : onEdit()}><Pencil size={17} /></button>
    </div>;
  };
  return <div className="ref-claim-page" role="dialog" aria-label="Claim submission">
    <div className="reference-crumb ref-claim-crumb"><div><button onClick={onClose}>My Projects</button><span>›</span><button onClick={onClose}>{project.name}</button><span>›</span><button onClick={onClose}>{project.packageName || "Contract"}</button><span>›</span><strong>Claim #{claim.claimNumber}</strong></div></div>
    <div className="ref-claim-container">
      <section className="ref-claim-summary">
        <div className="ref-claim-title"><strong>CLAIM #{claim.claimNumber}</strong><div className="ref-title-actions">
          <button className="ref-round" title="Claim history" aria-label="Claim history" onClick={() => setTab("history")}><History size={19} /></button>
          <div className="ref-menu-wrap"><button className="ref-round" title="Claim actions" aria-label="Claim actions" onClick={() => setMenu(!menu)}><MoreHorizontal size={20} /></button>
            {menu && <div className="ref-popover"><button onClick={() => { setMenu(false); onEdit(); }}><Pencil size={15} /> Open claim editor</button><button onClick={() => { setMenu(false); setPdfType("payment"); setPdf(true); }}><Printer size={15} /> View claim PDF</button>{claim.status === "assessed" && <button onClick={() => { setMenu(false); setPdfType("schedule"); setPdf(true); }}><Printer size={15} /> View payment schedule</button>}<button onClick={() => { setMenu(false); setTab("history"); }}><History size={15} /> Claim history</button><button onClick={onClose}><X size={15} /> Close claim</button></div>}
          </div>
        </div></div>
        <div className="ref-summary-bar"><i style={{ width: `${Math.max(0, previous) / barTotal * 100}%` }} /><i style={{ width: `${Math.max(0, approved) / barTotal * 100}%` }} /><i style={{ width: `${disputed / barTotal * 100}%` }} /></div>
        <div className="ref-legend">{[
          ["Previously Approved", previous, "blue"], ["Approved This Claim", approved, "green"], ["Approved to Date", approvedToDate, "green"],
          ["Difference to Claimed", difference, difference < 0 ? "red" : "green"], ["Yet to be Approved", remaining, "grey"],
        ].map(([label, amount, tone]) => <div key={String(label)}><span><i className={`ref-dot ${tone}`} />{label}</span><strong>{formatAud(Number(amount))}</strong></div>)}</div>
      </section>
      <section className="ref-claim-content">
        <div className="ref-claim-tabs-row"><div className="ref-claim-tabs">{([["claim", "Claim"], ["compliance", "Compliance"], ["retention", "Retention"], ["comments", "Comments"], ...(tab === "history" ? [["history", "History"] as const] : [])] as const).map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
          <div className="ref-period"><span>Claim period</span><b>{dateLabel(claim.periodStart)}</b><ChevronRight size={17} /><b>{dateLabel(claim.periodEnd)}</b>
            <div className="ref-menu-wrap"><button className="ref-filter" onClick={() => setFilterOpen(!filterOpen)}><Filter size={15} /> Filter</button>{filterOpen && <div className="ref-popover"><label><input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} /> Show zero-value lines</label><button onClick={() => setFilterOpen(false)}>Done</button></div>}</div>
          </div>
        </div>
        {tab === "claim" && <div className="ref-claim-body">
          <div className="ref-data-section">{sectionHeading("Original Contract Works", worksOpen, () => setWorksOpen(!worksOpen))}
            {worksOpen && <div className="ref-table-scroll"><table className="ref-claim-table"><thead><tr><th>Ref</th><th>Description</th><th>When complete</th><th>Prev. approved</th><th>Progress of work</th><th>Claimed to date</th><th>Approved to date</th><th /></tr></thead>
              <tbody>{lines.map((line) => <tr key={line.id}><td>{line.ref}</td><td>{line.description}</td><td>{formatAud(line.value)}</td><td>{formatAud(line.value * line.prior / 100)}</td><td><div className="ref-progress-cell">{progressBar(line.claimed)}<span>{percent(line.claimed)}</span></div></td><td>{formatAud(line.value * line.claimed / 100)}</td><td>{line.assessed === null ? "—" : <>{percent(line.assessed)}<small>{formatAud(line.value * line.assessed / 100)}</small></>}</td><td>{lineActions(line, true)}</td></tr>)}
                {lines.length > 0 && <tr className="ref-total-row"><td colSpan={2}>Total</td><td>{formatAud(lines.reduce((s, l) => s + l.value, 0))}</td><td>{formatAud(lines.reduce((s, l) => s + l.value * l.prior / 100, 0))}</td><td /><td>{formatAud(lines.reduce((s, l) => s + l.value * l.claimed / 100, 0))}</td><td>{assessment ? formatAud(lines.reduce((s, l) => s + l.value * (l.assessed || 0) / 100, 0)) : "—"}</td><td /></tr>}
              </tbody></table></div>}
          </div>
          <div className="ref-data-section"><div className="ref-section-toolbar">{sectionHeading("Variations", variationsOpen, () => setVariationsOpen(!variationsOpen))}<input aria-label="Search variations" placeholder="Search variations..." value={variationSearch} onChange={e => setVariationSearch(e.target.value)} /></div>
            {variationsOpen && (variationRows.length ? <div className="ref-table-scroll"><table className="ref-claim-table"><thead><tr><th>Ref</th><th>Description</th><th>When complete</th><th>Prev. approved</th><th>Progress of work</th><th>Claimed to date</th><th>Approved to date</th><th /></tr></thead><tbody>{variationRows.filter(line => `${line.ref} ${line.description}`.toLowerCase().includes(variationSearch.toLowerCase())).map((line) => <tr key={line.id}><td>{line.ref}</td><td>{line.description}</td><td>{formatAud(line.value)}</td><td>{formatAud(line.prior)}</td><td><div className="ref-progress-cell">{progressBar(line.value ? line.claimed / line.value * 100 : 0)}<span>{percent(line.value ? line.claimed / line.value * 100 : 0)}</span></div></td><td>{formatAud(line.claimed)}</td><td>{line.assessed === null ? "—" : formatAud(line.assessed)}</td><td>{lineActions(line, false)}</td></tr>)}</tbody></table></div> : <p className="ref-empty">Variations</p>)}
          </div>
          <div className="ref-claim-total"><strong>Total this Claim:</strong><b>{formatAud(assessment?.approvedAmount ?? calc.grossCumulative - previous)}</b></div>
        </div>}
        {tab === "compliance" && <div className="ref-claim-body"><ComplianceDocuments project={project} documents={documents} onAdded={onDocumentsAdded} loadError={documentError} /></div>}
        {tab === "retention" && <div className="ref-claim-body">
          <div className="ref-data-section"><h3 className="ref-section-heading">Retention</h3><div className="ref-table-scroll"><table className="ref-claim-table"><thead><tr><th /><th>When complete</th><th>Prev. approved</th><th>Progress of retention</th><th>To date</th><th>This claim</th></tr></thead><tbody>
            {[{ name: "Withheld", prior: previousWithheld, total: withheld, tone: "green" }, { name: "Released", prior: previousReleased, total: released, tone: "red" }].map((row) => <tr key={row.name}><td>{row.name}</td><td>{formatAud(withheld)}</td><td>{formatAud(row.prior)}</td><td>{progressBar(withheld ? row.total / withheld * 100 : 0, row.tone)}</td><td>{formatAud(row.total)}</td><td>{formatAud(row.total - row.prior)}</td></tr>)}
            <tr className="ref-total-row"><td>Net retention</td><td /><td>{formatAud(previousWithheld - previousReleased)}</td><td /><td>{formatAud(withheld - released)}</td><td>{formatAud(withheld - released - previousWithheld + previousReleased)}</td></tr>
          </tbody></table></div></div>
          <div className="ref-data-section"><h3 className="ref-section-heading">Calculations &amp; Contract Settings</h3><div className="ref-table-scroll"><table className="ref-claim-table"><thead><tr><th>Calculations</th><th>When complete</th><th>Previously approved</th><th>Basis</th><th>Retention rate</th></tr></thead><tbody><tr><td>Original works</td><td>{formatAud(project.originalContractValue)}</td><td>{formatAud(previous)}</td><td>{project.retentionBasis}</td><td>{percent(project.retentionRate)}</td></tr><tr><td>Variations</td><td>{formatAud(variationRows.reduce((s, v) => s + v.value, 0))}</td><td>{formatAud(variationRows.reduce((s, v) => s + v.prior, 0))}</td><td /><td /></tr><tr className="ref-total-row"><td>Total retention</td><td>{formatAud(withheld)}</td><td /><td /><td /></tr></tbody></table></div></div>
        </div>}
        {tab === "comments" && <div className="ref-claim-body ref-comments"><label>Claimant Comments <small>Comments here will appear on the Claim</small><textarea value={claimant} onChange={(e) => setClaimant(e.target.value)} placeholder="No comment was added to this Claim." /></label><label>Respondent Comments <small>Comments here will appear on the Payment Schedule</small><textarea value={respondent} onChange={(e) => setRespondent(e.target.value)} placeholder="No comment was added to this Payment Schedule." /></label><button className="ref-primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save comments"}</button>{message && <p>{message}</p>}</div>}
        {tab === "history" && <div className="ref-claim-body"><h3 className="ref-section-heading">Claim history</h3><table className="ref-claim-table"><thead><tr><th>Claim</th><th>Period ending</th><th>Status</th><th /></tr></thead><tbody>{history.map((item) => <tr key={item.id}><td>Claim #{item.claimNumber}</td><td>{dateLabel(item.periodEnd)}</td><td>{item.status}</td><td><button className="ref-filter" onClick={() => onSelect(item)}>View <ChevronDown size={14} /></button></td></tr>)}</tbody></table></div>}
      </section>
    </div>
    {reason && <div className="ref-reason-backdrop"><section className="ref-reason"><button className="ref-reason-close" aria-label="Close adjustment" onClick={() => setReason(null)}><X size={19} /></button><h2><MessageSquareText size={23} /> Adjustment Reason</h2><p>Ref {reason.label}</p>
      <table className="ref-claim-table"><thead><tr><th /><th>From</th><th>To</th><th>Difference</th></tr></thead><tbody><tr><td>When complete</td><td>{formatAud(reason.complete)}</td><td>{formatAud(reason.complete)}</td><td>{formatAud(0)}</td></tr><tr><td>This Claim</td><td>{formatAud(reason.from - reason.prior)}</td><td>{formatAud(reason.to - reason.prior)}</td><td>{formatAud(reason.to - reason.from)}</td></tr><tr><td>Total approved</td><td>{formatAud(reason.from)}</td><td>{formatAud(reason.to)}</td><td>{formatAud(reason.to - reason.from)}</td></tr><tr><td>Status</td><td><i className="ref-status-dot pending" /> PENDING</td><td><i className="ref-status-dot approved" /> APPROVED</td><td /></tr></tbody></table>
      <div className="ref-reason-fields"><label>Modification reason<select disabled value="Other"><option>Other</option></select></label><label>Explanation<textarea readOnly value={reason.text || "No explanation recorded."} /></label></div>
    </section></div>}
    {supporting && <LineSupportingInformation key={supporting.id} refNumber={supporting.ref} description={supporting.description} claimNumber={claim.claimNumber}
      entries={claim.lineSupportingInformation?.[supporting.id] || []} authorName={authorName} onClose={() => setSupporting(null)}
      onSave={entries => onComments({ lineSupportingInformation: { ...claim.lineSupportingInformation, [supporting.id]: entries } })} />}    {pdf && <ClaimPdfPreview claim={claim} project={project} variations={variations} documentType={pdfType} onClose={() => setPdf(false)} />}
  </div>;
}
