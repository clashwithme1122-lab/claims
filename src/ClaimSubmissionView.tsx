import { useState } from "react";
import { ArrowLeft, FileText, History, Pencil, X } from "lucide-react";
import { ComplianceDocuments, type ComplianceDocument } from "./ComplianceDocuments";
import { calculateAssessment, calculateClaim, formatAud, variationClaimValue, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type Props = {
  claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; history: ClaimRecord[];
  documents: ComplianceDocument[]; documentError: string; onDocumentsAdded: () => Promise<void>;
  onClose: () => void; onEdit: () => void; onSelect: (claim: ClaimRecord) => void;
  onComments: (patch: Partial<ClaimRecord>) => Promise<void>;
};
export function ClaimSubmissionView({ claim, project, variations, history, documents, documentError, onDocumentsAdded, onClose, onEdit, onSelect, onComments }: Props) {
  const [tab, setTab] = useState<"claim" | "compliance" | "retention" | "comments" | "history">("claim");
  const [reason, setReason] = useState<{ label: string; from: number; to: number; text: string; basis?: number; dollars?: boolean } | null>(null);
  const [claimant, setClaimant] = useState(claim.claimantComments || "");
  const [respondent, setRespondent] = useState(claim.respondentComments || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const calc = calculateClaim(project, claim, variations);
  const assessment = claim.status === "assessed" ? calculateAssessment(project, claim) : null;
  const withheld = assessment?.retentionWithheld ?? calc.retentionWithheld;
  const released = assessment?.retentionReleased ?? calc.retentionReleased;
  const claimed = calc.thisClaimIncGst;
  const approved = assessment?.total ?? 0;
  const lines = (claim.lockedProjectSnapshot?.contractLines ?? project.contractLines).map((line) => ({
    id: line.id, label: `${line.ref} · ${line.description}`, value: line.value,
    previous: Number(claim.previousContractProgress?.[line.id] || 0),
    claimed: Number(claim.contractProgress?.[line.id] || 0),
    approved: claim.status === "assessed" ? Number(claim.assessmentContractProgress?.[line.id] ?? claim.contractProgress?.[line.id] ?? 0) : null,
    reason: claim.assessmentReasons?.[line.id] || "",
  }));
  const save = async () => {
    setBusy(true); setMessage("");
    try { await onComments({ claimantComments: claimant, respondentComments: respondent }); setMessage("Comments saved."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Could not save comments."); }
    finally { setBusy(false); }
  };
  return <div className="business-modal-backdrop submission-backdrop"><section className="submission-view" role="dialog" aria-modal="true" aria-label="Claim submission">
    <div className="submission-top"><button className="business-back" onClick={onClose}><ArrowLeft size={16} /> Portfolio</button><button className="business-icon" onClick={onClose} aria-label="Close claim"><X size={17} /></button></div>
    <div className="submission-heading"><div><div className="business-kicker">{project.name} / {project.packageName || "Contract"}</div><h1>Claim #{claim.claimNumber}</h1><p>{claim.periodStart || "—"} to {claim.periodEnd || "—"} · <span className={`status-pill status-${claim.status}`}>{claim.status}</span></p></div><button className="outline-button" onClick={onEdit}><Pencil size={15} /> Open claim editor</button></div>
    <div className="submission-totals"><div><span>Previously certified ex GST</span><strong>{formatAud(claim.previousCertifiedAmount)}</strong></div><div><span>Claim this period inc GST</span><strong>{formatAud(claimed)}</strong></div><div><span>Approved this period inc GST</span><strong>{assessment ? formatAud(approved) : "Pending"}</strong></div></div>
    <div className="business-tabs">{([["claim", "Claim"], ["compliance", "Compliance"], ["retention", "Retention"], ["comments", "Comments"], ["history", "History"]] as const).map(([key, label]) => <button key={key} className={tab === key ? "selected" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === "claim" && <div className="submission-body">
      <h3>Original contract works</h3><div className="business-table-wrap"><table className="business-table"><thead><tr><th>Reference</th><th>When complete</th><th>Previous</th><th>Claimed to date</th><th>Approved to date</th><th /></tr></thead><tbody>{lines.map((line) => <tr key={line.id}><td>{line.label}</td><td>{formatAud(line.value)}</td><td>{line.previous.toFixed(1)}%</td><td>{line.claimed.toFixed(1)}%<small className="table-subline">{formatAud(line.value * line.claimed / 100)}</small></td><td>{line.approved === null ? "—" : `${line.approved.toFixed(1)}%`}{line.approved !== null && <small className="table-subline">{formatAud(line.value * line.approved / 100)}</small>}</td><td>{line.approved !== null && (line.approved !== line.claimed || line.reason) && <button className="text-link" onClick={() => setReason({ label: line.label, from: line.claimed, to: line.approved!, text: line.reason, basis: line.value })}>Adjustment reason</button>}</td></tr>)}</tbody></table></div>
      <h3>Variations</h3>{variations.filter((v) => claim.variationProgress?.[v.id] || claim.unapprovedVariationIds?.includes(v.id) || claim.previousUnapprovedVariationIds?.includes(v.id)).map((v) => <div className="submission-variation" key={v.id}><span>VO-{v.number} · {v.description}</span><strong>{formatAud(variationClaimValue(v))}</strong>{claim.assessmentReasons?.[v.id] && <button className="text-link" onClick={() => setReason(v.status === "approved" ? { label: v.description, from: Number(claim.variationProgress?.[v.id] ?? 100), to: Number(claim.assessmentVariationProgress?.[v.id] ?? claim.variationProgress?.[v.id] ?? 100), text: claim.assessmentReasons?.[v.id] || "", basis: variationClaimValue(v) } : { label: v.description, from: Number(claim.previousUnapprovedVariationAmounts?.[v.id] ?? v.amount), to: Number(claim.assessmentUnapprovedVariationAmounts?.[v.id] ?? 0), text: claim.assessmentReasons?.[v.id] || "", dollars: true })}>Adjustment reason</button>}</div>)}
      {!variations.some((v) => claim.variationProgress?.[v.id] || claim.unapprovedVariationIds?.includes(v.id) || claim.previousUnapprovedVariationIds?.includes(v.id)) && <p className="business-note">No variations included in this claim.</p>}
      <div className="submission-variation"><FileText size={16} /><span>Claim total inc GST</span><strong>{formatAud(claimed)}</strong></div>
    </div>}
    {tab === "compliance" && <ComplianceDocuments project={project} documents={documents} onAdded={onDocumentsAdded} loadError={documentError} />}
    {tab === "retention" && <div className="submission-body"><h3>Retention</h3><table className="business-table"><thead><tr><th>Item</th><th>Previous</th><th>To date</th><th>This claim</th></tr></thead><tbody><tr><td>Withheld</td><td>{formatAud(claim.previousRetentionWithheld || 0)}</td><td>{formatAud(withheld)}</td><td>{formatAud(withheld - (claim.previousRetentionWithheld || 0))}</td></tr><tr><td>Released</td><td>{formatAud(claim.previousRetentionReleased || 0)}</td><td>{formatAud(released)}</td><td>{formatAud(released - (claim.previousRetentionReleased || 0))}</td></tr></tbody></table><p className="business-note">Project retention rate · {project.retentionRate}%</p>{claim.assessmentReasons?.retentionRelease && <p>{claim.assessmentReasons.retentionRelease}</p>}</div>}
    {tab === "comments" && <div className="submission-body submission-comments"><label>Claimant comments<textarea value={claimant} onChange={(e) => setClaimant(e.target.value)} placeholder="Comments for the claim" /></label><label>Respondent comments<textarea value={respondent} onChange={(e) => setRespondent(e.target.value)} placeholder="Comments for the payment schedule" /></label><button className="primary-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save comments"}</button>{message && <p className="business-note">{message}</p>}</div>}
    {tab === "history" && <div className="submission-body"><h3><History size={16} /> Claim history</h3>{history.map((item) => <button className="submission-history" key={item.id} onClick={() => onSelect(item)}>Claim #{item.claimNumber} · {item.periodEnd} · {item.status}</button>)}</div>}
    {reason && <div className="business-modal-backdrop"><section className="business-modal"><div className="compliance-heading"><strong>Adjustment reason</strong><button className="business-icon" onClick={() => setReason(null)} aria-label="Close adjustment"><X size={16} /></button></div><p>{reason.label}</p><table className="business-table"><thead><tr><th>From</th><th>To</th><th>Difference</th></tr></thead><tbody><tr>{[reason.from, reason.to, reason.to - reason.from].map((value, index) => <td key={index}>{reason.dollars ? formatAud(value) : `${value.toFixed(1)}%`}{reason.basis !== undefined && <small className="table-subline">{formatAud(reason.basis * value / 100)}</small>}</td>)}</tr></tbody></table><strong>Explanation</strong><p>{reason.text || "No explanation recorded."}</p></section></div>}
  </section></div>;
}
