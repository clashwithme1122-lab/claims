import { ArrowLeft, Printer } from "lucide-react";
import { calculateVariationAmount, formatAud, variationClaimValue, variationLineTotal, variationStatusLabels, type VariationLine, type VariationRecord } from "./claim-model";

const dateText = (value: string) => value ? new Intl.DateTimeFormat("en-AU", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "—";
const daysOutstanding = (date: string) => !date ? 0 : Math.max(0, Math.floor((new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`).getTime() - new Date(`${date}T00:00:00Z`).getTime()) / 86400000));
const legacyLine = (item: VariationRecord): VariationLine[] => item.lines?.length ? item.lines : [{ id: `${item.id}-legacy`, description: item.description, quantity: 1, unit: "item", rate: Number(item.amount || 0), section: "add" }];

export function VariationPdfPreview({ item, items, onClose }: { item?: VariationRecord; items?: VariationRecord[]; onClose: () => void }) {
  const data = items || [];
  const total = item ? calculateVariationAmount(legacyLine(item)) : 0;
  const statuses = [...new Set(data.map((entry) => entry.status))];
  return <div className="variation-pdf-screen">
    <div className="claim-print-controls"><button className="outline-button" onClick={onClose}><ArrowLeft size={15} /> Back to variations</button><div><span>Browser generated · no file upload</span><button className="primary-button" onClick={() => window.print()}><Printer size={15} /> Print / Save PDF</button></div></div>
    <main className="variation-pdf-document">
      {item ? <section className="variation-pdf-page">
        <div className="variation-pdf-brand"><img src="/precise-way-logo.png" alt="Precise Way Engineering" /><span>VARIATION QUOTE</span></div>
        <div className="variation-pdf-heading"><div><div className="claim-pdf-kicker">{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</div><h1>{item.description}</h1><p>{item.projectName}</p></div><span className={`status-pill status-${item.status}`}>{variationStatusLabels[item.status]}</span></div>
        <div className="variation-pdf-meta"><div><span>Project</span><strong>{item.projectName}</strong></div><div><span>Variation number</span><strong>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</strong></div><div><span>Date submitted</span><strong>{dateText(item.submittedDate)}</strong></div><div><span>Approval reference</span><strong>{item.approvalReference || "Pending"}</strong></div></div>
        {(["omit", "add"] as const).map((section) => { const rows = legacyLine(item).filter((line) => line.section === section); const subtotal = rows.reduce((sum, line) => sum + variationLineTotal(line), 0); return <section className="variation-pdf-lines-section" key={section}><h2>{section === "omit" ? "Omit / Deduct" : "Add"}</h2><table className="claim-pdf-table"><thead><tr><th>Description</th><th>Quantity</th><th>Unit</th><th>Rate ex GST</th><th>Item total</th></tr></thead><tbody>{rows.length ? rows.map((line) => <tr key={line.id}><td>{line.description}</td><td>{line.quantity}</td><td>{line.unit}</td><td>{formatAud(line.rate)}</td><td>{formatAud(variationLineTotal(line))}</td></tr>) : <tr><td colSpan={5}>No lines in this section</td></tr>}<tr className="claim-pdf-subtotal-row"><td colSpan={4}>{section === "omit" ? "Deduction subtotal" : "Addition subtotal"}</td><td>{formatAud(subtotal)}</td></tr></tbody></table></section>; })}
        <div className="variation-pdf-total"><span>Total variation value · ex GST</span><strong>{formatAud(total)}</strong></div>
        {item.status === "approved" && item.approvedAmount !== undefined && item.approvedAmount !== null && <div className="variation-pdf-total"><span>Approved amount · ex GST</span><strong>{formatAud(item.approvedAmount)}</strong></div>}
        <p className="variation-pdf-request">Please review this variation quote, approve it and return a signed copy within 7 days of the submission date.</p>
        <div className="variation-signature-grid"><div><strong>Client approval</strong><span>Signature</span><i /><span>Name / position</span><i /><span>Date</span><i /></div><div><strong>Submitted by</strong><span>Precise Way Engineering representative</span><i /><span>Name / position</span><i /><span>Date</span><i /></div></div>
        <span className="claim-pdf-page-number">Generated from variation data entered in Precise Way Progress Claims</span>
      </section> : <section className="variation-pdf-page variation-register-page">
        <div className="variation-pdf-brand"><img src="/precise-way-logo.png" alt="Precise Way Engineering" /><span>VARIATION REGISTER</span></div><div className="variation-pdf-heading"><div><h1>Variation register</h1><p>Generated {dateText(new Date().toISOString().slice(0, 10))}</p></div></div>
        <table className="claim-pdf-table variation-register-pdf-table"><thead><tr><th>VO reference</th><th>Project / description</th><th>Submitted</th><th>Days outstanding</th><th>Status</th><th>Approval reference</th><th>Approved amount</th><th>Quote amount</th></tr></thead><tbody>{data.length ? data.map((entry) => <tr key={entry.id} className={entry.status === "submitted" && daysOutstanding(entry.submittedDate) >= 21 ? "variation-pdf-overdue" : ""}><td>{entry.projectCode}-VO-{String(entry.number).padStart(3, "0")}</td><td>{entry.projectName}<br />{entry.description}</td><td>{dateText(entry.submittedDate)}</td><td>{entry.status === "submitted" ? daysOutstanding(entry.submittedDate) : "—"}</td><td>{variationStatusLabels[entry.status]}</td><td>{entry.approvalReference || "—"}</td><td>{entry.approvedAmount === undefined || entry.approvedAmount === null ? "—" : formatAud(entry.approvedAmount)}</td><td>{formatAud(entry.amount)}</td></tr>) : <tr><td colSpan={8}>No variations to list.</td></tr>}</tbody></table>
        <div className="variation-register-totals"><h2>Totals by status</h2>{statuses.length ? statuses.map((status) => { const rows = data.filter((entry) => entry.status === status); const amount = rows.reduce((sum, entry) => sum + (entry.status === "approved" ? variationClaimValue(entry) : entry.status === "noCost" ? 0 : Number(entry.amount || 0)), 0); return <div key={status}><span>{variationStatusLabels[status]} · {rows.length}</span><strong>{formatAud(amount)}</strong></div>; }) : <p>No status totals yet.</p>}</div>
        <span className="claim-pdf-page-number">Pending means status is Submitted. Items at 21 days or more are highlighted.</span>
      </section>}
    </main>
  </div>;
}
