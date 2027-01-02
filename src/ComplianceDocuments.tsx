import { useState, type FormEvent } from "react";
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, FileText, Link2, Plus, X } from "lucide-react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import type { ProjectRecord } from "./claim-model";

export type ComplianceDocument = {
  id: string;
  projectId: string;
  category: string;
  fileName: string;
  url: string;
  uploadedDate: string;
  expiryDate?: string;
  resourceType: string;
  pages?: number;
  kind: "compliance";
};

const categories = ["Subcontractor statement", "Public liability insurance", "Workers compensation insurance", "Other"];
const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "forclaims";
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "";

function expiryState(date?: string) {
  if (!date) return { label: "No expiry date", state: "compliance-status" };
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return { label: "Expiry date not set", state: "compliance-status" };
  const expiryDay = Date.UTC(year, month - 1, day) / 86400000;
  const now = new Date();
  const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const days = Math.round(expiryDay - todayDay);
  if (days < 0) return { label: "Expired", state: "compliance-expired" };
  if (days <= 30) return { label: days === 0 ? "Expires today" : `Expires in ${days} days`, state: "compliance-expiring" };
  return { label: `Expires ${new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`, state: "compliance-status" };
}

export function ComplianceDocuments({ project, documents, onAdded, loadError }: { project: ProjectRecord; documents: ComplianceDocument[]; onAdded: () => Promise<void>; loadError: string }) {
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<ComplianceDocument | null>(null);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState(categories[0]);
  const [expiry, setExpiry] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const related = documents.filter((item) => item.projectId === project.id);
  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !uploadPreset) return;
    setBusy(true); setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("upload_preset", uploadPreset);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`, { method: "POST", body });
      const result = await response.json() as { secure_url?: string; resource_type?: string; pages?: number; error?: { message?: string } };
      if (!response.ok || !result.secure_url) throw new Error(result.error?.message || "Cloudinary could not upload this file.");
      await addDoc(collection(db, "documents"), {
        kind: "compliance", projectId: project.id, projectName: project.name, assignedUserIds: project.assignedUserIds,
        category, fileName: file.name, url: result.secure_url, resourceType: result.resource_type || "raw", ...(result.pages ? { pages: result.pages } : {}),
        uploadedDate: new Date().toISOString().slice(0, 10), expiryDate: expiry, createdAt: serverTimestamp(),
      });
      setAdding(false); setFile(null); setExpiry(""); await onAdded();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the document."); }
    finally { setBusy(false); }
  };
  return <div className="compliance-content">
    <div className="compliance-heading"><div><strong>Compliance documents</strong><p>Project statements and insurance certificates.</p></div><button className="outline-button" onClick={() => { setError(""); setAdding(true); }}><Plus size={15} /> Add document</button></div>
    {loadError && <p className="business-note">{loadError}</p>}
    <div className="compliance-grid">{categories.slice(0, 3).concat(related.some((item) => item.category === "Other") ? ["Other"] : []).map((name) => {
      const files = related.filter((item) => item.category === name).sort((a, b) => b.uploadedDate.localeCompare(a.uploadedDate));
      const item = files[0];
      const expiry = expiryState(item?.expiryDate);
      const title = name.replace(/\b\w/g, (letter) => letter.toUpperCase());
      return <article className="compliance-card" key={name}><div className="compliance-card-title"><strong>{title}</strong><ChevronDown size={17} /></div>
        <span className={item ? expiry.state : "compliance-status"}>{item ? <><CheckCircle2 size={15} /> {expiry.label}</> : "No document added"}</span>
        <div className="compliance-card-actions"><button className="primary-button" onClick={() => { if (item) { setPage(1); setPreview(item); } else { setCategory(name); setError(""); setAdding(true); } }}>{item ? "View" : "Add"}</button>
          {item && <button className="compliance-add" title="Add another document" aria-label={`Add ${name}`} onClick={() => { setCategory(name); setError(""); setAdding(true); }}><Plus size={16} /></button>}</div>
      </article>;
    })}</div>
    {adding && <div className="business-modal-backdrop"><form className="business-modal" onSubmit={upload}><div className="compliance-heading"><strong>Add compliance document</strong><button type="button" className="business-icon" aria-label="Close" onClick={() => setAdding(false)} disabled={busy}><X size={16} /></button></div>
      {!uploadPreset && <p className="business-note">Set VITE_CLOUDINARY_UPLOAD_PRESET to your Cloudinary upload preset to enable uploads.</p>}
      <label>Document type<select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Expiry date (optional)<input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
      <label>PDF or image<input type="file" accept="application/pdf,image/*" required onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
      {error && <p className="form-message error-message">{error}</p>}
      <button className="primary-button" disabled={busy || !file || !uploadPreset}>{busy ? "Uploading…" : "Upload document"}</button>
    </form></div>}
    {preview && <div className="ref-document-overlay">
      <div className="ref-document-stage"><div className="ref-document-name"><FileText size={17} /> {preview.fileName}</div>
        <div className="ref-document-canvas">{preview.fileName.toLowerCase().endsWith(".pdf") ? <iframe title={preview.fileName} src={`${preview.url}#page=${page}&toolbar=0&navpanes=0`} /> : <img src={preview.url} alt={preview.fileName} />}</div>
        {preview.fileName.toLowerCase().endsWith(".pdf") && <div className="ref-document-pages"><button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={17} /></button><span>Page {page}{preview.pages ? ` of ${preview.pages}` : ""}</span><button disabled={!!preview.pages && page >= preview.pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={17} /></button></div>}
      </div>
      <aside className="ref-document-side"><div><h2>{preview.category}</h2><button className="ref-reason-close" aria-label="Close preview" onClick={() => setPreview(null)}><X size={19} /></button></div>
        <section><span>File Attachment</span><a href={preview.url} target="_blank" rel="noreferrer"><Link2 size={16} /> {preview.fileName}</a></section>
        <section><span>Upload Details</span><p>{preview.uploadedDate}</p></section>
      </aside>
    </div>}
  </div>;
}
