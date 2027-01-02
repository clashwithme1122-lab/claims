import { useState, type FormEvent } from "react";
import { FileText, X } from "lucide-react";
import type { LineSupportingEntry } from "./claim-model";

export function LineSupportingInformation({ refNumber, description, claimNumber, entries, authorName, onClose, onSave }: {
  refNumber: string; description: string; claimNumber: number; entries: LineSupportingEntry[]; authorName: string;
  onClose: () => void; onSave: (entries: LineSupportingEntry[]) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() && !file) return;
    setBusy(true); setError("");
    try {
      let attachment: LineSupportingEntry["attachment"];
      if (file) {
        const preset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
        if (!preset) throw new Error("File uploads require the configured Cloudinary upload preset.");
        const cloud = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "forclaims";
        const body = new FormData();
        body.append("file", file);
        body.append("upload_preset", preset);
        const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/auto/upload`, { method: "POST", body });
        const result = await response.json() as { secure_url?: string; error?: { message?: string } };
        if (!response.ok || !result.secure_url) throw new Error(result.error?.message || "File upload failed.");
        attachment = { name: file.name, url: result.secure_url };
      }
      await onSave([...entries, { text: text.trim(), authorName, createdAt: new Date().toISOString(), ...(attachment ? { attachment } : {}) }]);
      setText(""); setFile(null); setAdding(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save supporting information."); }
    finally { setBusy(false); }
  };
  return <div className="pb-overlay" onMouseDown={e => e.target === e.currentTarget && !busy && onClose()}>
    <section className="pb-dialog pb-support" role="dialog" aria-modal="true" aria-label={`Supporting information for line ${refNumber}`}>
      <div className="pb-project-heading"><div><h2>Supporting Information for Line Ref {refNumber}</h2><small>{description}</small></div>
        <button className="pb-round" aria-label="Close" disabled={busy} onClick={onClose}><X size={18} /></button></div>
      <div className="pb-support-list">{entries.length ? entries.map((entry, index) => <article key={index}>
        <strong>Claim #{claimNumber}: Supporting Information</strong><p>{entry.text || "See attached file"}</p>
        <small>{entry.authorName} · {new Date(entry.createdAt).toLocaleDateString("en-AU")}</small>
        {entry.attachment && <a href={entry.attachment.url} target="_blank" rel="noreferrer"><FileText size={15} /> {entry.attachment.name}</a>}
      </article>) : <p className="pb-empty">No supporting information recorded for this line.</p>}</div>
      {adding ? <form className="pb-support-form" onSubmit={save}>
        <label>Comment<textarea value={text} onChange={e => setText(e.target.value)} placeholder="Add supporting information" /></label>
        <label>Attachment<input type="file" onChange={e => setFile(e.target.files?.[0] || null)} /></label>
        {error && <p role="alert">{error}</p>}
        <div className="pb-actions"><button type="button" className="pb-action-end" disabled={busy} onClick={() => setAdding(false)}>Cancel</button>
          <button className="pb-primary" disabled={busy || (!text.trim() && !file)}>{busy ? "Saving…" : "Save"}</button></div>
      </form> : <div className="pb-support-form"><button className="pb-primary" onClick={() => setAdding(true)}>Add supporting information</button></div>}
    </section>
  </div>;
}
