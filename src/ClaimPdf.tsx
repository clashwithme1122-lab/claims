import { ArrowLeft, Printer } from "lucide-react";
import { calculateClaim, formatAud, variationClaimValue, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

const CLAIMANT = "Precise Way Engineering";
const CLAIMANT_ABN = "65 609 625 578";
const dateText = (value: string) => value ? new Intl.DateTimeFormat("en-AU", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "—";

export function ClaimPdfPreview({ claim, project: liveProject, variations: liveVariations, onClose }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; onClose: () => void }) {
  const project: ProjectRecord = claim.lockedProjectSnapshot ? { ...liveProject, ...claim.lockedProjectSnapshot } : liveProject;
  const variations = claim.lockedVariationsSnapshot || liveVariations;
  const calc = calculateClaim(project, claim, variations);
  const contractRows = (project.contractLines || []).map((line) => {
    const previousPercent = Number(claim.previousContractProgress?.[line.id] ?? 0);
    const cumulativePercent = Number(claim.contractProgress?.[line.id] ?? previousPercent);
    const previous = line.value * previousPercent / 100;
    const cumulative = line.value * cumulativePercent / 100;
    return { ref: line.ref, description: line.description, value: line.value, previousPercent, cumulativePercent, previous, cumulative, period: cumulative - previous, remaining: line.value - cumulative };
  });
  const approvedRows = variations.filter((item) => item.status === "approved").map((item) => {
    const previousPercent = Number(claim.previousVariationProgress?.[item.id] ?? 0);
    const defaultPercent = claim.previousVariationProgress?.[item.id] === undefined ? 100 : previousPercent;
    const cumulativePercent = Number(claim.variationProgress?.[item.id] ?? defaultPercent);
    const amount = variationClaimValue(item);
    const previous = amount * previousPercent / 100;
    const cumulative = amount * cumulativePercent / 100;
    return { item, amount, previousPercent, cumulativePercent, previous, cumulative, period: cumulative - previous, remaining: amount - cumulative };
  });
  const selectedUnapproved = variations.filter((item) => item.status === "submitted" && (claim.unapprovedVariationIds || []).includes(item.id));
  const notClaimed = variations.filter((item) => item.status !== "approved" && !(item.status === "submitted" && (claim.unapprovedVariationIds || []).includes(item.id)));
  const prevWorks = contractRows.reduce((sum, row) => sum + row.previous, 0);
  const prevApproved = approvedRows.reduce((sum, row) => sum + row.previous, 0);
  const currentWorks = contractRows.reduce((sum, row) => sum + row.cumulative, 0);
  const currentApproved = approvedRows.reduce((sum, row) => sum + row.cumulative, 0);
  const currentUnapproved = calc.unapprovedVariationsThisClaim;
  const currentE = calc.grossCumulative;
  const rows = [
    ["A", "Original contract works", currentWorks, prevWorks, currentWorks - prevWorks, Math.max(0, project.originalContractValue - currentWorks)],
    ["B", "Approved variations", currentApproved, prevApproved, currentApproved - prevApproved, Math.max(0, approvedRows.reduce((sum, row) => sum + row.amount, 0) - currentApproved)],
    ["C", "Revised contract works (A + B)", currentWorks + currentApproved, prevWorks + prevApproved, currentWorks + currentApproved - prevWorks - prevApproved, ""],
    ["D", "Unapproved variations selected for this claim", currentUnapproved, 0, currentUnapproved, 0],
    ["E", "Revised works and selected variations (C + D)", currentE, "", currentE - prevWorks - prevApproved, ""],
    ["F", `Retention withheld (${project.retentionRate || 0}%)`, calc.retentionWithheld, "", "", ""],
    ["G", "Retention released", "", "", calc.retentionReleased, ""],
    ["H", "Cumulative net amount (E - F + G)", calc.cumulativeNet, "", "", ""],
    ["", "Less previously certified", "", calc.previousCertified, "", ""],
    ["I", `GST on this claim (${project.gstRate ?? 10}%)`, "", "", calc.gst, ""],
    ["J", "Payment claim total including GST", "", "", calc.thisClaimIncGst, ""],
  ] as const;
  const renderRows = (items: typeof contractRows) => items.length ? items.map((row) => <tr key={row.ref + row.description}><td>{row.ref}</td><td>{row.description || "—"}</td><td>{formatAud(row.value)}</td><td>{row.previousPercent.toFixed(1)}%</td><td>{formatAud(row.previous)}</td><td>{row.cumulativePercent.toFixed(1)}%</td><td>{formatAud(row.cumulative)}</td><td>{formatAud(row.period)}</td><td>{formatAud(row.remaining)}</td></tr>) : <tr><td colSpan={9} className="claim-pdf-empty">No contract lines entered.</td></tr>;
  return <div className="claim-print-screen">
    <div className="claim-print-controls"><button className="outline-button" onClick={onClose}><ArrowLeft size={15} /> Back to documents</button><div><span>Generated from saved claim data · no upload or storage</span><button className="primary-button" onClick={() => window.print()}><Printer size={15} /> Print / Save PDF</button></div></div>
    <main className="claim-print-document">
      <section className="claim-print-page claim-print-cover">
        <div className="claim-pdf-brand"><img src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
        <div className="claim-pdf-title"><div><div className="claim-pdf-kicker">PAYMENT CLAIM</div><h1>Progress claim</h1><p>{project.name}{project.packageName ? ` · ${project.packageName}` : ""}</p></div><span className={`status-pill status-${claim.status}`}>{claim.status === "draft" ? "DRAFT" : "PAYMENT CLAIM"}</span></div>
        {claim.status === "draft" && <div className="claim-pdf-draft-note">DRAFT · Review and submit this claim before issuing it.</div>}
        <div className="claim-pdf-total-grid"><div><span>Gross amount claimed · ex GST</span><strong>{formatAud(calc.thisClaimExGst)}</strong></div><div><span>GST</span><strong>{formatAud(calc.gst)}</strong></div><div className="claim-pdf-total"><span>Net payment claimed · inc GST</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div></div>
        <div className="claim-pdf-two-col"><section className="claim-pdf-card"><h2>Payment claim</h2><dl><dt>Claim number</dt><dd>PC-{String(claim.claimNumber).padStart(3, "0")}</dd><dt>Claim date</dt><dd>{dateText(claim.claimDate || claim.periodEnd || claim.periodStart)}</dd><dt>Claim period</dt><dd>{dateText(claim.periodStart)} to {dateText(claim.periodEnd)}</dd><dt>Contract / order</dt><dd>{project.contractNumber || project.code || "—"}</dd><dt>Package</dt><dd>{project.packageName || "—"}</dd><dt>Site</dt><dd>{project.address || "—"}</dd></dl></section><section className="claim-pdf-card"><h2>Respondent details</h2><dl><dt>Entity name</dt><dd>{project.clientName || "—"}</dd><dt>ABN</dt><dd>{project.clientAbn || "—"}</dd><dt>Address</dt><dd>{project.clientAddress || "—"}</dd><dt>Representative</dt><dd>{project.clientContact || "—"}</dd><dt>Email</dt><dd>{project.clientEmail || "—"}</dd><dt>Phone</dt><dd>{project.clientPhone || "—"}</dd></dl></section></div>
        <section className="claim-pdf-card claim-pdf-claimant"><h2>Claimant details</h2><div className="claim-pdf-claimant-grid"><div><strong>{CLAIMANT}</strong><span>ABN {CLAIMANT_ABN}</span><span>{project.claimantAddress || "Business address not entered"}</span></div><div><span>Representative · {project.claimantContact || "Not entered"}</span><span>Email · {project.claimantEmail || "Not entered"}</span><span>Phone · {project.claimantPhone || "Not entered"}</span></div></div></section>
        <div className="claim-pdf-payment-summary"><div><span>Cumulative net amount (H)</span><strong>{formatAud(calc.cumulativeNet)}</strong></div><div><span>Less previously certified</span><strong>−{formatAud(calc.previousCertified)}</strong></div><div><span>This claim · ex GST</span><strong>{formatAud(calc.thisClaimExGst)}</strong></div><div><span>GST</span><strong>{formatAud(calc.gst)}</strong></div><div className="claim-pdf-payable"><span>Payment claim total</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div></div>
        <p className="claim-pdf-act">This payment claim is made under the Building and Construction Industry Security of Payment Act 1999 (NSW).</p><span className="claim-pdf-page-number">Page 1</span>
      </section>

      <section className="claim-print-page">
        <div className="claim-pdf-page-heading"><div><div className="claim-pdf-kicker">PC-{String(claim.claimNumber).padStart(3, "0")} · {project.code || project.contractNumber || "PROJECT"}</div><h1>Claimed contract summary</h1><p>{project.name} · Claim period {dateText(claim.periodStart)} to {dateText(claim.periodEnd)}</p></div><img className="claim-pdf-small-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
        <table className="claim-pdf-table claim-pdf-summary"><thead><tr><th>Ref</th><th>Calculation</th><th>Cumulative to date</th><th>Previous / reference</th><th>This claim</th><th>Remaining</th></tr></thead><tbody>{rows.map((row) => <tr key={row[0] + row[1]} className={row[0] === "J" ? "claim-pdf-grand-row" : ["C", "E", "H"].includes(row[0]) ? "claim-pdf-subtotal-row" : ""}><td>{row[0]}</td><td>{row[1]}</td><td>{typeof row[2] === "number" ? formatAud(row[2]) : row[2]}</td><td>{typeof row[3] === "number" ? formatAud(row[3]) : row[3]}</td><td>{typeof row[4] === "number" ? formatAud(row[4]) : row[4]}</td><td>{typeof row[5] === "number" ? formatAud(row[5]) : row[5]}</td></tr>)}</tbody></table>
        <div className="claim-pdf-summary-foot"><div><span>Retention basis</span><strong>{project.retentionBasis === "workCompleted" ? "Completed works and approved variations" : "Completed works, approved variations and selected unapproved variations"}</strong></div><div><span>Retention rate</span><strong>{project.retentionRate || 0}%</strong></div><div><span>GST rate</span><strong>{project.gstRate ?? 10}%</strong></div></div>
        <div className="claim-pdf-note"><strong>Calculation note</strong><span>Current claim = cumulative net amount less previously certified. GST is applied to this claim at the project GST rate.</span></div><span className="claim-pdf-page-number">Page 2</span>
      </section>

      <section className="claim-print-page claim-pdf-lines-page">
        <div className="claim-pdf-page-heading"><div><div className="claim-pdf-kicker">PC-{String(claim.claimNumber).padStart(3, "0")} · LINE ITEMS</div><h1>Work and variations</h1><p>Amounts in AUD, excluding GST unless stated</p></div><img className="claim-pdf-small-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
        <h2 className="claim-pdf-section-title">Original contract works</h2><table className="claim-pdf-table claim-pdf-lines"><thead><tr><th>Ref</th><th>Description</th><th>Contract value</th><th>Previous %</th><th>Previous $</th><th>Cumulative %</th><th>Cumulative $</th><th>This period $</th><th>Remaining $</th></tr></thead><tbody>{renderRows(contractRows)}<tr className="claim-pdf-subtotal-row"><td colSpan={2}>Original contract works total</td><td>{formatAud(project.originalContractValue)}</td><td></td><td>{formatAud(prevWorks)}</td><td></td><td>{formatAud(currentWorks)}</td><td>{formatAud(currentWorks - prevWorks)}</td><td>{formatAud(Math.max(0, project.originalContractValue - currentWorks))}</td></tr></tbody></table>
        <h2 className="claim-pdf-section-title">Approved variations</h2>{approvedRows.length ? <table className="claim-pdf-table claim-pdf-lines"><thead><tr><th>Reference</th><th>Description</th><th>Variation value</th><th>Previous %</th><th>Previous $</th><th>Cumulative %</th><th>Cumulative $</th><th>This period $</th><th>Remaining $</th></tr></thead><tbody>{approvedRows.map(({ item, amount, previousPercent, cumulativePercent, previous, cumulative, period, remaining }) => <tr key={item.id}><td>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</td><td>{item.description}</td><td>{formatAud(amount)}</td><td>{previousPercent.toFixed(1)}%</td><td>{formatAud(previous)}</td><td>{cumulativePercent.toFixed(1)}%</td><td>{formatAud(cumulative)}</td><td>{formatAud(period)}</td><td>{formatAud(remaining)}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No approved variations included.</p>}
        <h2 className="claim-pdf-section-title">Unapproved variations claimed</h2>{selectedUnapproved.length ? <table className="claim-pdf-table claim-pdf-variation-list"><thead><tr><th>Reference</th><th>Description</th><th>Submitted value</th><th>Claimed this period</th></tr></thead><tbody>{selectedUnapproved.map((item) => <tr key={item.id}><td>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</td><td>{item.description}</td><td>{formatAud(item.amount)}</td><td>{formatAud(item.amount)}</td></tr>)}</tbody></table> : <p className="claim-pdf-empty-block">No unapproved variations selected for this claim.</p>}
        {notClaimed.length > 0 && <div className="claim-pdf-not-claimed"><strong>Variations not included in this claim:</strong> {notClaimed.map((item) => `${item.projectCode}-VO-${String(item.number).padStart(3, "0")} (${item.status})`).join(" · ")}</div>}
        {claim.attachmentNames?.length ? <section className="claim-pdf-attachments"><h2 className="claim-pdf-section-title">Attachments listed with this claim</h2><ol>{claim.attachmentNames.map((name, index) => <li key={`${index}-${name}`}>{name}</li>)}</ol></section> : null}
        {claim.status === "assessed" && claim.assessment ? <section className="claim-pdf-assessment-record"><h2 className="claim-pdf-section-title">Assessment and payment record</h2><div><span>Builder invoice</span><strong>{claim.builderInvoiceNumber || "Not entered"}</strong><span>Payment date</span><strong>{claim.paymentDate ? dateText(claim.paymentDate) : "Not entered"}</strong><span>Amount paid</span><strong>{formatAud(Number(claim.amountPaid || 0))}</strong><span>Certified cumulative · ex GST</span><strong>{formatAud(Number(claim.certifiedAmount || 0))}</strong></div>{Object.entries(claim.assessmentReasons || {}).filter(([, reason]) => reason.trim()).length > 0 && <ul>{Object.entries(claim.assessmentReasons || {}).filter(([, reason]) => reason.trim()).map(([id, reason]) => <li key={id}><strong>{project.contractLines.find((line) => line.id === id)?.ref || variations.find((item) => item.id === id)?.projectCode || id}</strong> — {reason}</li>)}</ul>}</section> : null}
        <div className="claim-pdf-lines-total"><span>Payment claim total including GST</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div><span className="claim-pdf-page-number">Page 3</span>
      </section>
    </main>
  </div>;
}
