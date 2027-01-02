import { ArrowLeft, Printer } from "lucide-react";
import { calculateAssessment, calculateClaim, formatAud, variationClaimValue, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type DocumentType = "payment" | "assessment" | "schedule" | "invoice";
const CLAIMANT = "Precise Way Engineering";
const CLAIMANT_ABN = "65 609 625 578";
const dateText = (value?: string) => value ? new Intl.DateTimeFormat("en-AU", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "—";
const claimRef = (claim: ClaimRecord) => `PC-${String(claim.claimNumber).padStart(3, "0")}`;
const display = (value?: string) => value?.trim() || "—";
const groupedAttachments = (claim: ClaimRecord) => claim.attachmentNamesByGroup || { contract: [], claim: claim.attachmentNames || [], variation: [] };

export function ClaimPdfPreview({ claim, project: liveProject, variations: liveVariations, documentType = "payment", onClose }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; documentType?: DocumentType; onClose: () => void }) {
  const project: ProjectRecord = claim.lockedProjectSnapshot ? { ...liveProject, ...claim.lockedProjectSnapshot } : liveProject;
  const variations = claim.lockedVariationsSnapshot || liveVariations;
  const calc = calculateClaim(project, claim, variations);
  const contractRows = (project.contractLines || []).map((line) => {
    const previousPercent = Number(claim.previousContractProgress?.[line.id] ?? line.openingPercent ?? 0);
    const submittedPercent = Number(claim.contractProgress?.[line.id] ?? previousPercent);
    const assessedPercent = claim.status === "assessed" ? Number(claim.assessmentContractProgress?.[line.id] ?? submittedPercent) : submittedPercent;
    return { id: line.id, ref: line.ref, description: line.description, value: Number(line.value || 0), previousPercent, submittedPercent, assessedPercent };
  });
  const variationRows = variations.map((item) => {
    const previousPercent = Number(claim.previousVariationProgress?.[item.id] ?? item.openingProgressPercent ?? 0);
    const submittedPercent = Number(claim.variationProgress?.[item.id] ?? (item.status === "approved" && claim.previousVariationProgress?.[item.id] === undefined ? 100 : previousPercent));
    const assessedPercent = Number(claim.assessmentVariationProgress?.[item.id] ?? submittedPercent);
    const value = variationClaimValue(item);
    const previousAmount = item.status === "submitted" ? Number(claim.previousUnapprovedVariationAmounts?.[item.id] || 0) : value * previousPercent / 100;
    const claimedToDate = item.status === "submitted" ? Number(claim.previousUnapprovedVariationAmounts?.[item.id] || 0) + ((claim.unapprovedVariationIds || []).includes(item.id) ? Number(item.amount || 0) : 0) : value * submittedPercent / 100;
    const assessedToDate = item.status === "submitted" ? Number(claim.assessmentUnapprovedVariationAmounts?.[item.id] ?? claimedToDate) : value * assessedPercent / 100;
    return { item, value, previousPercent, submittedPercent, assessedPercent, previousAmount, claimedToDate, assessedToDate };
  });
  const approvedRows = variationRows.filter(({ item }) => item.status === "approved");
  const selectedUnapproved = variationRows.filter(({ item }) => item.status === "submitted" && ((claim.unapprovedVariationIds || []).includes(item.id) || (claim.previousUnapprovedVariationIds || []).includes(item.id)));
  const rejectedRows = variationRows.filter(({ item }) => ["withdrawn", "noted", "reserved", "assessing"].includes(item.status));
  const previousWorks = contractRows.reduce((sum, row) => sum + row.value * row.previousPercent / 100, 0);
  const currentWorks = contractRows.reduce((sum, row) => sum + row.value * row.submittedPercent / 100, 0);
  const approvedPotential = approvedRows.reduce((sum, row) => sum + row.value, 0);
  const approvedPrevious = approvedRows.reduce((sum, row) => sum + row.value * row.previousPercent / 100, 0);
  const approvedCurrent = approvedRows.reduce((sum, row) => sum + row.value * row.submittedPercent / 100, 0);
  const attachments = groupedAttachments(claim);
  const pageHeading = (kicker: string, title: string, subtitle: string) => <header className="claim-pdf-page-heading"><div><div className="claim-pdf-kicker">{kicker}</div><h1>{title}</h1><p>{subtitle}</p></div><img className="claim-pdf-small-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></header>;
  const tableRows = (rows: Array<{ id: string; ref: string; description: string; value: number; previousPercent: number; submittedPercent: number }>) => rows.length ? rows.map((row) => {
    const previous = row.value * row.previousPercent / 100;
    const cumulative = row.value * row.submittedPercent / 100;
    return <tr key={row.id}><td>{row.ref}</td><td>{row.description || "—"}</td><td>{formatAud(row.value)}</td><td>{row.previousPercent.toFixed(1)}%</td><td>{formatAud(previous)}</td><td>{row.submittedPercent.toFixed(1)}%</td><td>{formatAud(cumulative)}</td><td>{formatAud(cumulative - previous)}</td><td>{formatAud(Math.max(0, row.value - cumulative))}</td></tr>;
  }) : <tr><td colSpan={9} className="claim-pdf-empty">No items recorded.</td></tr>;

  if (documentType === "assessment") return <AssessmentDocument claim={claim} project={project} variations={variations} contractRows={contractRows} variationRows={variationRows} onClose={onClose} />;
  if (documentType === "schedule") return <PaymentScheduleDocument claim={claim} project={project} variations={variations} onClose={onClose} />;
  if (documentType === "invoice") return <InvoiceDocument claim={claim} project={project} variations={variations} onClose={onClose} />;

  const summaryRows: Array<[string, string, number | null, number | null, number | null, number | null]> = [
    ["A", "Original contract works", project.originalContractValue, previousWorks, currentWorks, currentWorks - previousWorks],
    ["B", "Approved variations", approvedPotential, approvedPrevious, approvedCurrent, approvedCurrent - approvedPrevious],
    ["C", "Revised contract works (A + B)", Number(project.originalContractValue || 0) + approvedPotential, previousWorks + approvedPrevious, currentWorks + approvedCurrent, currentWorks + approvedCurrent - previousWorks - approvedPrevious],
    ["D", "Unapproved variations claimed", selectedUnapproved.reduce((sum, row) => sum + row.value, 0), selectedUnapproved.reduce((sum, row) => sum + row.previousAmount, 0), calc.unapprovedVariationsThisClaim, calc.unapprovedVariationsThisClaim - selectedUnapproved.reduce((sum, row) => sum + row.previousAmount, 0)],
    ["E", "Gross work and variations", calc.grossCumulative, null, calc.grossCumulative, null],
    ["F", "Retention withheld", null, null, calc.retentionWithheld, null],
    ["G", "Retention released (cumulative)", null, null, calc.retentionReleased, null],
    ["H", "Cumulative net amount", null, null, calc.cumulativeNet, null],
    ["", "Less previously certified", null, calc.previousCertified, null, null],
    ["I", `GST (${project.gstRate ?? 10}%)`, null, null, calc.gst, null],
    ["J", "Payment claim total including GST", null, null, calc.thisClaimIncGst, null],
  ];
  const fmt = (value: number | null) => value === null ? "—" : formatAud(value);

  return <PrintShell claim={claim} project={project} kind="payment" onClose={onClose}>
    <section className="claim-print-page">
      <div className="claim-pdf-brand"><img src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
      <div className="doc-blue-bar">PAYMENT CLAIM · {claimRef(claim)}</div>
      <div className="claim-pdf-title"><div><h1>Progress claim</h1><p>{project.name}{project.packageName ? ` · ${project.packageName}` : ""}</p></div><span className={`status-pill status-${claim.status}`}>{claim.status === "draft" ? "DRAFT" : claim.status.toUpperCase()}</span></div>
      {claim.status === "draft" && <div className="claim-pdf-draft-note">DRAFT · Review and submit this claim before issuing it.</div>}
      <div className="doc-amount-boxes"><div><span>Gross amount claimed · ex GST</span><strong>{formatAud(calc.thisClaimExGst)}</strong></div><div><span>GST</span><strong>{formatAud(calc.gst)}</strong></div><div><span>Net amount claimed · incl GST</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div></div>
      <div className="claim-pdf-two-col">
        <section className="claim-pdf-card"><h2>Claimant · Precise Way</h2><dl><dt>Entity</dt><dd>{CLAIMANT}</dd><dt>ABN</dt><dd>{CLAIMANT_ABN}</dd><dt>Address</dt><dd>{display(project.claimantAddress)}</dd><dt>Representative</dt><dd>{display(project.claimantContact)}</dd><dt>Email / phone</dt><dd>{display(project.claimantEmail)} · {display(project.claimantPhone)}</dd></dl></section>
        <section className="claim-pdf-card"><h2>Respondent · builder</h2><dl><dt>Entity</dt><dd>{display(project.clientName)}</dd><dt>ABN</dt><dd>{display(project.clientAbn)}</dd><dt>Address</dt><dd>{display(project.clientAddress)}</dd><dt>Representative</dt><dd>{display(project.clientContact)}</dd><dt>Email / phone</dt><dd>{display(project.clientEmail)} · {display(project.clientPhone)}</dd></dl></section>
      </div>
      <section className="claim-pdf-card claim-pdf-claimant"><h2>Project and claim details</h2><dl><dt>Project</dt><dd>{project.name}</dd><dt>Project / contract code</dt><dd>{display(project.code || project.contractNumber)}</dd><dt>Contract / order</dt><dd>{display(project.contractNumber)}</dd><dt>Package / site</dt><dd>{display(project.packageName)} · {display(project.address)}</dd><dt>Claim number / date</dt><dd>{claimRef(claim)} · {dateText(claim.claimDate || claim.periodEnd)}</dd><dt>Claim period</dt><dd>{dateText(claim.periodStart)} to {dateText(claim.periodEnd)}</dd></dl></section>
      <div className="claim-pdf-act">This payment claim is made under the Building and Construction Industry Security of Payment Act 1999 (NSW).</div>
      <div className="claim-pdf-signature-row"><span>Claimant representative: {display(project.claimantContact)}</span><span>Date: {dateText(claim.claimDate || claim.periodEnd)}</span></div>
    </section>
    <section className="claim-print-page">
      {pageHeading(`${claimRef(claim)} · CLAIM SUMMARY`, "Progress claim summary", `${project.name} · ${dateText(claim.periodStart)} to ${dateText(claim.periodEnd)}`)}
      <table className="claim-pdf-table claim-pdf-summary"><thead><tr><th>Ref</th><th>Description</th><th>When complete</th><th>Previously approved</th><th>Now claimed to date</th><th>Completed this period</th><th>Remaining</th></tr></thead><tbody>{summaryRows.map(([ref, label, base, previous, cumulative, period]) => <tr key={`${ref}-${label}`} className={ref === "J" ? "claim-pdf-grand-row" : ["C", "E", "H"].includes(ref) ? "claim-pdf-subtotal-row" : ""}><td>{ref || "—"}</td><td>{label}</td><td>{fmt(base)}</td><td>{fmt(previous)}</td><td>{fmt(cumulative)}</td><td>{fmt(period)}</td><td>{ref === "A" ? formatAud(Math.max(0, project.originalContractValue - currentWorks)) : ref === "B" ? formatAud(Math.max(0, approvedPotential - approvedCurrent)) : "—"}</td></tr>)}</tbody></table>
      <div className="claim-pdf-summary-foot"><div><span>Retention basis</span><strong>{project.retentionBasis === "contractValue" ? "Contract value incl. full variations" : project.retentionBasis === "workCompleted" ? "Completed works and approved variations" : "Revised contract value"}</strong></div><div><span>Retention rate</span><strong>{project.retentionRate || 0}%</strong></div><div><span>GST rate</span><strong>{project.gstRate ?? 10}%</strong></div></div>
      <div className="claim-pdf-payment-summary"><div><span>Gross this claim · ex GST</span><strong>{formatAud(calc.thisClaimExGst)}</strong></div><div><span>GST</span><strong>{formatAud(calc.gst)}</strong></div><div className="claim-pdf-payable"><span>Claim total · inc GST</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div></div>
    </section>
    <section className="claim-print-page claim-pdf-lines-page">
      {pageHeading(`${claimRef(claim)} · WORK BREAKDOWN`, "Original works and variations", "Values and progress are cumulative · amounts exclude GST")}
      <h2 className="doc-blue-bar">Original contract works</h2>
      <table className="claim-pdf-table claim-pdf-lines"><thead><tr><th>Ref</th><th>Description</th><th>Contract value</th><th>Previous %</th><th>Previously approved $</th><th>Now claimed %</th><th>Now claimed to date $</th><th>This period $</th><th>Remaining $</th></tr></thead><tbody>{tableRows(contractRows)}<tr className="claim-pdf-subtotal-row"><td colSpan={2}>Original works total</td><td>{formatAud(project.originalContractValue)}</td><td>—</td><td>{formatAud(previousWorks)}</td><td>—</td><td>{formatAud(currentWorks)}</td><td>{formatAud(currentWorks - previousWorks)}</td><td>{formatAud(Math.max(0, project.originalContractValue - currentWorks))}</td></tr></tbody></table>
      <h2 className="doc-blue-bar">Approved variations</h2>
      {approvedRows.length ? <table className="claim-pdf-table claim-pdf-lines"><thead><tr><th>VO reference</th><th>Description</th><th>VO value</th><th>Previous %</th><th>Previously approved $</th><th>Now claimed %</th><th>Now claimed to date $</th><th>This period $</th><th>Remaining $</th></tr></thead><tbody>{approvedRows.map(({ item, value, previousPercent, submittedPercent }) => <tr key={item.id}><td>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</td><td>{item.description}</td><td>{formatAud(value)}</td><td>{previousPercent.toFixed(1)}%</td><td>{formatAud(value * previousPercent / 100)}</td><td>{submittedPercent.toFixed(1)}%</td><td>{formatAud(value * submittedPercent / 100)}</td><td>{formatAud(value * (submittedPercent - previousPercent) / 100)}</td><td>{formatAud(Math.max(0, value * (1 - submittedPercent / 100)))}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No approved variations.</p>}
      <h2 className="doc-blue-bar">Unapproved variations claimed</h2>
      {selectedUnapproved.length ? <table className="claim-pdf-table claim-pdf-variation-list"><thead><tr><th>VO reference</th><th>Description</th><th>Submitted value</th><th>Claimed %</th><th>Previously claimed</th><th>Claimed to date</th><th>This period</th></tr></thead><tbody>{selectedUnapproved.map(({ item, value, previousAmount, claimedToDate }) => <tr key={item.id}><td>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</td><td>{item.description}</td><td>{formatAud(value)}</td><td>{item.amount ? `${(claimedToDate / Number(item.amount) * 100).toFixed(1)}%` : "—"}</td><td>{formatAud(previousAmount)}</td><td>{formatAud(claimedToDate)}</td><td>{formatAud(claimedToDate - previousAmount)}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No unapproved variations selected.</p>}
      <h2 className="doc-blue-bar">Rejected / withdrawn / not included</h2>
      {rejectedRows.length ? <table className="claim-pdf-table claim-pdf-variation-list"><thead><tr><th>VO reference</th><th>Description</th><th>Quoted value</th><th>Progress %</th><th>Status</th><th>Assessment reason</th><th>Claimed this period</th></tr></thead><tbody>{rejectedRows.map(({ item }) => <tr key={item.id}><td>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</td><td>{item.description}</td><td>{formatAud(item.amount)}</td><td>0.0%</td><td>{item.status}</td><td>{display(claim.assessmentReasons?.[item.id])}</td><td>{formatAud(0)}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No rejected or withdrawn variations.</p>}
    </section>
    <section className="claim-print-page">
      {pageHeading(`${claimRef(claim)} · ATTACHMENT INDEX`, "Typed attachment names", "Names only · the app does not upload or store files")}
      {([ ["Contract", attachments.contract], ["Claim", attachments.claim], ["Variation", attachments.variation] ] as const).map(([group, names]) => <section className="doc-attachment-group" key={group}><h2 className="doc-blue-bar">{group} attachments</h2>{names.length ? <ol>{names.map((name, index) => <li key={`${group}-${index}-${name}`}>{name}</li>)}</ol> : <p className="claim-pdf-empty-block">No {group.toLowerCase()} attachment names entered.</p>}</section>)}
      <div className="claim-pdf-act">This index records typed document names only. Attach documents separately when issuing the payment claim.</div>
    </section>
  </PrintShell>;
}

function PrintShell({ claim, project, kind, onClose, children, printDisabled = false }: { claim: ClaimRecord; project: ProjectRecord; kind: DocumentType; onClose: () => void; children: React.ReactNode; printDisabled?: boolean }) {
  const labels = { payment: "Payment claim", assessment: "Assessment record", schedule: "Payment schedule", invoice: "Invoice record" };
  return <div className="claim-print-screen"><div className="claim-print-controls"><button className="outline-button" onClick={onClose}><ArrowLeft size={15} /> Back to documents</button><div><span>{labels[kind]} · {claimRef(claim)} · {project.name}</span><button className="primary-button" disabled={printDisabled} onClick={() => window.print()}><Printer size={15} /> Print / Save PDF</button></div></div><main className={`claim-print-document claim-doc-${kind}`}>{children}</main></div>;
}

function PaymentScheduleDocument({ claim, project, variations, onClose }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; onClose: () => void }) {
  const claimed = calculateClaim(project, claim, variations);
  const scheduled = calculateAssessment(project, claim);
  const difference = Math.max(0, claimed.thisClaimIncGst - scheduled.total);
  const reasonEntries = Object.entries(claim.assessmentReasons || {}).filter(([key, reason]) => key !== "retentionRelease" && reason.trim()).map(([key, reason]) => ({
    reference: project.contractLines.find((line) => line.id === key)?.ref || variations.find((variation) => variation.id === key)?.projectCode || key,
    reason,
  }));
  const generalReason = claim.respondentComments?.trim() || "";
  const retentionReason = scheduled.retentionThisClaim > 0.005 ? `Retention withheld this claim under the contract settings: ${formatAud(scheduled.retentionThisClaim)} ex GST.` : "";
  const hasReducedWork = scheduled.grossCumulative + 0.01 < claimed.grossCumulative;
  const hasReason = difference <= 0.01 || Boolean(generalReason || reasonEntries.length || (retentionReason && !hasReducedWork));
  const issuedOn = new Date().toLocaleDateString("en-AU", { day: "2-digit", month: "long", year: "numeric" });
  return <PrintShell claim={claim} project={project} kind="schedule" onClose={onClose} printDisabled={!hasReason}>
    <section className="claim-print-page">
      <div className="claim-pdf-brand"><img src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
      <div className="doc-blue-bar">PAYMENT SCHEDULE · {claimRef(claim)}</div>
      <div className="claim-pdf-title"><div><h1>Payment schedule</h1><p>Response to payment claim {claimRef(claim)}</p></div><span className="status-pill status-assessed">ASSESSED</span></div>
      <div className="claim-pdf-two-col">
        <section className="claim-pdf-card"><h2>Claimant</h2><dl><dt>Entity</dt><dd>{CLAIMANT}</dd><dt>ABN</dt><dd>{CLAIMANT_ABN}</dd><dt>Representative</dt><dd>{display(project.claimantContact)}</dd><dt>Email / phone</dt><dd>{display(project.claimantEmail)} · {display(project.claimantPhone)}</dd></dl></section>
        <section className="claim-pdf-card"><h2>Respondent</h2><dl><dt>Entity</dt><dd>{display(project.clientName)}</dd><dt>ABN</dt><dd>{display(project.clientAbn)}</dd><dt>Representative</dt><dd>{display(project.clientContact)}</dd><dt>Email / phone</dt><dd>{display(project.clientEmail)} · {display(project.clientPhone)}</dd></dl></section>
      </div>
      <section className="claim-pdf-card claim-pdf-claimant"><h2>Payment claim identification</h2><dl><dt>Project</dt><dd>{project.name}</dd><dt>Contract / order</dt><dd>{display(project.contractNumber)}</dd><dt>Package</dt><dd>{display(project.packageName)}</dd><dt>Claim reference</dt><dd>{claimRef(claim)}</dd><dt>Claim period</dt><dd>{dateText(claim.periodStart)} to {dateText(claim.periodEnd)}</dd><dt>Schedule issued</dt><dd>{issuedOn}</dd><dt>Payment due date</dt><dd>As stated in the construction contract</dd></dl></section>
      <div className="doc-assessment-totals"><div><span>Amount claimed · ex GST</span><strong>{formatAud(claimed.thisClaimExGst)}</strong></div><div><span>Scheduled amount · ex GST</span><strong>{formatAud(scheduled.thisPayment)}</strong></div><div><span>GST scheduled</span><strong>{formatAud(scheduled.gst)}</strong></div><div className="doc-total-emphasis"><span>Scheduled amount · inc GST</span><strong>{formatAud(scheduled.total)}</strong></div></div>
      {difference > 0.01 ? <><h2 className="doc-blue-bar">Reasons for scheduled amount being less than claimed</h2>
        {!hasReason && <p className="doc-internal-note">Add a respondent comment or line-specific assessment reason before printing this schedule.</p>}
        {generalReason && <div className="doc-assessment-reason"><span>Respondent’s explanation</span><p>{generalReason}</p></div>}
        {reasonEntries.length > 0 && <table className="claim-pdf-table"><thead><tr><th>Line / variation</th><th>Reason for difference</th></tr></thead><tbody>{reasonEntries.map((entry, index) => <tr key={`${entry.reference}-${index}`}><td>{entry.reference}</td><td>{entry.reason}</td></tr>)}</tbody></table>}
        {retentionReason && <div className="doc-assessment-reason"><span>Retention adjustment</span><p>{retentionReason}</p></div>}
      </> : <p className="doc-assessment-reason">The scheduled amount is not less than the amount claimed.</p>}
      <p className="doc-internal-note">Review the applicable contract terms and serve this schedule within the required timeframe. This document records the assessment and does not send or serve the schedule.</p>
    </section>
  </PrintShell>;
}

function AssessmentDocument({ claim, project, variations, contractRows, variationRows, onClose }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; contractRows: Array<{ id: string; ref: string; description: string; value: number; previousPercent: number; submittedPercent: number; assessedPercent: number }>; variationRows: Array<{ item: VariationRecord; value: number; previousPercent: number; submittedPercent: number; assessedPercent: number; previousAmount: number; claimedToDate: number; assessedToDate: number }>; onClose: () => void }) {
  const total = calculateAssessment(project, claim);
  const grossThisClaim = total.approvedAmount;
  const reasonEntries = Object.entries(claim.assessmentReasons || {}).filter(([, reason]) => reason.trim());
  const pageHead = (title: string, subtitle: string) => <header className="claim-pdf-page-heading"><div><div className="claim-pdf-kicker">ASSESSMENT RECORD · {claimRef(claim)}</div><h1>{title}</h1><p>{subtitle}</p></div><img className="claim-pdf-small-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></header>;
  const rows = [
    ...contractRows.map((row) => ({ id: row.id, ref: row.ref, description: row.description, value: row.value, previous: row.value * row.previousPercent / 100, claimed: row.value * row.submittedPercent / 100, assessment: row.value * row.assessedPercent / 100, approved: row.value * (row.assessedPercent - row.previousPercent) / 100 })),
    ...variationRows.filter(({ item }) => item.status === "approved" || item.status === "submitted").map((row) => ({ id: row.item.id, ref: `${row.item.projectCode}-VO-${String(row.item.number).padStart(3, "0")}`, description: row.item.description, value: row.value, previous: row.previousAmount, claimed: row.claimedToDate, assessment: row.assessedToDate, approved: row.assessedToDate - row.previousAmount })),
  ];
  return <PrintShell claim={claim} project={project} kind="assessment" onClose={onClose}>
    <section className="claim-print-page">
      {pageHead("Claim assessment", `${project.name} · ${dateText(claim.periodStart)} to ${dateText(claim.periodEnd)}`)}
      <div className="doc-internal-banner">Internal assessment record</div>
      <div className="doc-assessment-totals"><div><span>Gross approved this claim · ex GST</span><strong>{formatAud(grossThisClaim)}</strong></div><div><span>Less retention this claim</span><strong>{formatAud(total.retentionThisClaim)}</strong></div><div><span>Net approved · ex GST</span><strong>{formatAud(total.thisPayment)}</strong></div><div><span>GST</span><strong>{formatAud(total.gst)}</strong></div><div className="doc-total-emphasis"><span>Total approved · inc GST</span><strong>{formatAud(total.total)}</strong></div></div>
      <div className="claim-pdf-two-col"><section className="claim-pdf-card"><h2>Project details</h2><dl><dt>Project</dt><dd>{project.name}</dd><dt>Respondent</dt><dd>{display(project.clientName)}</dd><dt>Contract</dt><dd>{display(project.contractNumber)}</dd></dl></section><section className="claim-pdf-card"><h2>Assessment details</h2><dl><dt>Claim number</dt><dd>{claimRef(claim)}</dd><dt>Assessment date</dt><dd>{dateText(typeof claim.assessedAt === "string" ? claim.assessedAt : claim.claimDate || claim.periodEnd)}</dd><dt>Assessed by</dt><dd>{display(claim.assessedBy)}</dd></dl></section></div>
      <div className="claim-pdf-payment-summary"><div><span>Previously certified · net ex GST</span><strong>{formatAud(total.previousPayments)}</strong></div><div><span>Retention held · cumulative</span><strong>{formatAud(total.retentionWithheld)}</strong></div><div><span>Retention released · cumulative</span><strong>{formatAud(total.retentionReleased)}</strong></div></div>
    </section>
    <section className="claim-print-page">
      {pageHead("Assessment by line", "Submitted and assessed cumulative values · amounts exclude GST")}
      <table className="claim-pdf-table doc-assessment-table"><thead><tr><th>Ref / description</th><th>Subcontract value</th><th>Previously approved</th><th>Claimed to date</th><th>Assessment</th><th>Variance</th><th>Approved this claim</th></tr></thead><tbody>{rows.length ? rows.map((row) => <tr key={row.id}><td>{row.ref} · {row.description}{Math.abs(row.assessment - row.claimed) > 0.009 ? <strong className="doc-difference-mark"> *</strong> : null}</td><td>{formatAud(row.value)}</td><td>{formatAud(row.previous)}</td><td>{formatAud(row.claimed)}</td><td>{formatAud(row.assessment)}</td><td>{formatAud(row.assessment - row.claimed)}</td><td>{formatAud(row.approved)}</td></tr>) : <tr><td colSpan={7} className="claim-pdf-empty">No assessed items entered.</td></tr>}</tbody></table>
      <div className="doc-assessment-summary-row"><span>Gross approved this claim</span><strong>{formatAud(total.approvedAmount)}</strong><span>Retention adjustment</span><strong>{formatAud(total.retentionThisClaim)}</strong><span>Net approved this claim</span><strong>{formatAud(total.thisPayment)}</strong></div>
      <h2 className="doc-blue-bar">Retention release and adjustment</h2><div className="doc-assessment-reason"><span>Retention released this claim</span><strong>{formatAud(Number(claim.assessment?.retentionReleased || 0) - Number(claim.previousRetentionReleased || 0))}</strong><p>{display(claim.assessmentReasons?.retentionRelease)}</p></div>
    </section>
    <section className="claim-print-page">
      {pageHead("Assessment reasons and payment record", "Differences are marked with an asterisk on the previous page")}
      <h2 className="doc-blue-bar">Reasons for difference</h2>{reasonEntries.filter(([key]) => key !== "retentionRelease").length ? <table className="claim-pdf-table"><thead><tr><th>Line / variation</th><th>Reason recorded by assessor</th></tr></thead><tbody>{reasonEntries.filter(([key]) => key !== "retentionRelease").map(([id, reason]) => <tr key={id}><td>{project.contractLines.find((line) => line.id === id)?.ref || variations.find((item) => item.id === id)?.projectCode || id}</td><td>{reason}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No line or variation differences were recorded.</p>}
      <h2 className="doc-blue-bar">Payment record</h2><div className="doc-meta-grid"><span>Builder invoice number</span><strong>{display(claim.builderInvoiceNumber)}</strong><span>Payment date</span><strong>{dateText(claim.paymentDate)}</strong><span>Amount paid · ex GST</span><strong>{formatAud(Number(claim.amountPaid || 0))}</strong><span>Net approved · ex GST</span><strong>{formatAud(total.thisPayment)}</strong></div>
      <p className="doc-internal-note">Internal record for Precise Way claim administration. This document does not issue or replace a builder payment schedule.</p>
    </section>
  </PrintShell>;
}

function InvoiceDocument({ claim, project, variations: _variations, onClose }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; onClose: () => void }) {
  const total = calculateAssessment(project, claim);
  const previousPaid = Number(claim.previousCertifiedAmount || 0);
  const pageHead = <header className="claim-pdf-page-heading"><div><div className="claim-pdf-kicker">INVOICE RECORD · {claimRef(claim)}</div><h1>Progress payment record</h1><p>{project.name} · {dateText(claim.periodStart)} to {dateText(claim.periodEnd)}</p></div><img className="claim-pdf-small-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></header>;
  return <PrintShell claim={claim} project={project} kind="invoice" onClose={onClose}>
    <section className="claim-print-page">
      {pageHead}
      <div className="doc-internal-banner">Internal record - not issued by the builder <span>Not a tax invoice</span></div>
      <div className="doc-invoice-meta"><div><span>Builder invoice number</span><strong>{display(claim.builderInvoiceNumber)}</strong></div><div><span>Invoice date</span><strong>{dateText(claim.builderInvoiceDate)}</strong></div><div><span>Vendor reference</span><strong>{display(claim.builderVendorReference)}</strong></div><div><span>Agreement number</span><strong>{display(claim.builderAgreementNumber || project.contractNumber)}</strong></div><div><span>Approver</span><strong>{display(claim.builderApproverName)}</strong></div><div><span>Payment date</span><strong>{dateText(claim.paymentDate)}</strong></div></div>
      <div className="claim-pdf-two-col"><section className="claim-pdf-card"><h2>Claimant</h2><dl><dt>Entity</dt><dd>{CLAIMANT}</dd><dt>ABN</dt><dd>{CLAIMANT_ABN}</dd><dt>Address</dt><dd>{display(project.claimantAddress)}</dd></dl></section><section className="claim-pdf-card"><h2>Respondent / builder</h2><dl><dt>Entity</dt><dd>{display(project.clientName)}</dd><dt>Project</dt><dd>{project.name}</dd><dt>Contract</dt><dd>{display(project.contractNumber)}</dd></dl></section></div>
      <h2 className="doc-blue-bar">Payment breakdown · AUD ex GST unless stated</h2>
      <table className="claim-pdf-table doc-invoice-table"><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody><tr><td>Revised contract value (original works and approved variations)</td><td>{formatAud(Number(project.originalContractValue || 0) + (claim.lockedVariationsSnapshot || _variations).filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item), 0))}</td></tr><tr><td>Progress approved to date · gross ex GST</td><td>{formatAud(total.grossCumulative)}</td></tr><tr><td>Less retention withheld to date</td><td>{formatAud(total.retentionWithheld)}</td></tr><tr><td>Add retention released to date</td><td>{formatAud(total.retentionReleased)}</td></tr><tr><td>Net payable to date · ex GST</td><td>{formatAud(total.netPayable)}</td></tr><tr><td>Less previous payments / certified to date</td><td>{formatAud(previousPaid)}</td></tr><tr className="claim-pdf-subtotal-row"><td>This payment · ex GST</td><td>{formatAud(total.thisPayment)}</td></tr><tr><td>GST ({project.gstRate ?? 10}%)</td><td>{formatAud(total.gst)}</td></tr><tr className="claim-pdf-grand-row"><td>Total approved this claim · inc GST</td><td>{formatAud(total.total)}</td></tr></tbody></table>
      <div className="doc-invoice-footer"><span>Paid amount recorded: {formatAud(Number(claim.amountPaid || 0))}</span><span>Payment date: {dateText(claim.paymentDate)}</span></div>
      <p className="doc-internal-note">Internal record - not issued by the builder. Not a tax invoice. No builder logo is reproduced.</p>
    </section>
  </PrintShell>;
}
