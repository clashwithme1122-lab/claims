import { useState, type FormEvent } from "react";
import { ExternalLink, FileText, Plus, X } from "lucide-react";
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
  kind: "compliance";
};

const categories = ["Subcontractor statement", "Public liability insurance", "Workers compensation insurance", "Other"];
const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "forclaims";
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "";

export function ComplianceDocuments({ project, documents, onAdded, loadError }: { project: ProjectRecord; documents: ComplianceDocument[]; onAdded: () => Promise<void>; loadError: string }) {
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<ComplianceDocument | null>(null);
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
      const result = await response.json() as { secure_url?: string; resource_type?: string; error?: { message?: string } };
      if (!response.ok || !result.secure_url) throw new Error(result.error?.message || "Cloudinary could not upload this file.");
      await addDoc(collection(db, "documents"), {
        kind: "compliance", projectId: project.id, projectName: project.name, assignedUserIds: project.assignedUserIds,
        category, fileName: file.name, url: result.secure_url, resourceType: result.resource_type || "raw",
        uploadedDate: new Date().toISOString().slice(0, 10), expiryDate: expiry, createdAt: serverTimestamp(),
      });
      setAdding(false); setFile(null); setExpiry(""); await onAdded();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the document."); }
    finally { setBusy(false); }
  };
  return <div className="compliance-content">
    <div className="compliance-heading"><div><strong>Compliance documents</strong><p>Project statements and insurance certificates.</p></div><button className="outline-button" onClick={() => { setError(""); setAdding(true); }}><Plus size={15} /> Add document</button></div>
    {loadError && <p className="business-note">{loadError}</p>}
    <div className="compliance-grid">{related.map((item) => {
      const expired = !!item.expiryDate && item.expiryDate < new Date().toISOString().slice(0, 10);
      return <article className="compliance-card" key={item.id}><FileText size={21} /><strong>{item.category}</strong><span>{item.fileName}</span><small className={expired ? "compliance-expired" : ""}>{expired ? "Expired" : item.expiryDate ? `Expires ${item.expiryDate}` : "No expiry recorded"}</small><button className="outline-button" onClick={() => setPreview(item)}>View document</button></article>;
    })}</div>
    {!related.length && !loadError && <p className="business-empty">No compliance documents added for this project.</p>}
    {adding && <div className="business-modal-backdrop"><form className="business-modal" onSubmit={upload}><div className="compliance-heading"><strong>Add compliance document</strong><button type="button" className="business-icon" aria-label="Close" onClick={() => setAdding(false)} disabled={busy}><X size={16} /></button></div>
      {!uploadPreset && <p className="business-note">Set VITE_CLOUDINARY_UPLOAD_PRESET to your Cloudinary upload preset to enable uploads.</p>}
      <label>Document type<select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Expiry date (optional)<input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
      <label>PDF or image<input type="file" accept="application/pdf,image/*" required onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
      {error && <p className="form-message error-message">{error}</p>}
      <button className="primary-button" disabled={busy || !file || !uploadPreset}>{busy ? "Uploading…" : "Upload document"}</button>
    </form></div>}
    {preview && <div className="business-modal-backdrop"><section className="business-preview"><div className="compliance-heading"><strong>{preview.fileName}</strong><div className="compliance-actions"><a className="business-icon" href={preview.url} target="_blank" rel="noreferrer" aria-label="Open document in new tab"><ExternalLink size={16} /></a><button className="business-icon" aria-label="Close preview" onClick={() => setPreview(null)}><X size={16} /></button></div></div>
      {preview.fileName.toLowerCase().endsWith(".pdf") ? <iframe title={preview.fileName} src={preview.url} /> : <img src={preview.url} alt={preview.fileName} />}
    </section></div>}
  </div>;
}
