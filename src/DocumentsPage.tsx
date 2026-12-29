import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { FileText, Printer, Search, ShieldCheck } from "lucide-react";
import { db } from "./firebase";
import type { AppRole } from "./auth/AuthContext";
import { ClaimPdfPreview } from "./ClaimPdf";
import { calculateAssessment, calculateClaim, formatAud, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type Session = { user: { uid: string; email: string | null }; displayName: string; role: AppRole };
const claimLabel = (claim: ClaimRecord) => `PC-${String(claim.claimNumber).padStart(3, "0")}`;
const friendly = (error: unknown) => {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "permission-denied") return "Firestore blocked a claim or project read. Check the claims, projects and variations rules in Firebase Console.";
  return error instanceof Error ? error.message : "Could not load claims.";
};

export function DocumentsPage({ session }: { session: Session }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<{ id: string; type: "payment" | "assessment" | "invoice" } | null>(null);
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const makeQuery = (name: string) => session.role === "admin" ? collection(db, name) : query(collection(db, name), where("assignedUserIds", "array-contains", session.user.uid));
      const [projectSnapshot, claimSnapshot, variationSnapshot] = await Promise.all([getDocs(makeQuery("projects")), getDocs(makeQuery("claims")), getDocs(makeQuery("variations"))]);
      setProjects(projectSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)));
      setClaims(claimSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ClaimRecord)).sort((a, b) => b.claimNumber - a.claimNumber));
      setVariations(variationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as VariationRecord)));
    } catch (loadError) { setError(friendly(loadError)); }
    finally { setLoading(false); }
  }, [session.role, session.user.uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  const filtered = useMemo(() => claims.filter((claim) => `${claimLabel(claim)} ${claim.projectName} ${claim.projectCode} ${claim.status} ${claim.periodStart} ${claim.periodEnd}`.toLowerCase().includes(search.toLowerCase())), [claims, search]);
  const selectedClaim = selected && claims.find((claim) => claim.id === selected.id);
  const selectedProject = selectedClaim && projects.find((project) => project.id === selectedClaim.projectId);
  const ready = claims.filter((claim) => projects.some((project) => project.id === claim.projectId)).length;
  const drafts = claims.filter((claim) => claim.status === "draft").length;

  if (selected && selectedClaim && selectedProject) return <ClaimPdfPreview claim={selectedClaim} project={selectedProject} variations={variations.filter((item) => item.projectId === selectedClaim.projectId)} documentType={selected.type} onClose={() => setSelected(null)} />;

  return <div className="content-wrap workspace-page">
    <div className="welcome-row workspace-heading"><div><div className="eyebrow">WORKSPACE <span className="eyebrow-dot" /> CLAIM EXPORTS</div><h1>Documents<span className="wave">.</span></h1><p className="lede">Generate the payment claim PDF from the project and claim data entered in this app.</p></div></div>
    <div className="claim-metrics"><div><span>Saved claims</span><strong>{claims.length}</strong></div><div><span>Ready to generate</span><strong>{ready}</strong></div><div><span>Draft claims</span><strong>{drafts}</strong></div></div>
    <div className="workspace-toolbar"><div className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search claims, projects or status" /></div><div className="workspace-count">{filtered.length} claims</div></div>
    {error && <div className="form-message error-message">{error}</div>}
    <section className="panel data-panel"><div className="table-scroll"><table className="workspace-table documents-table"><thead><tr><th>CLAIM</th><th>PROJECT / PERIOD</th><th>STATUS</th><th>AMOUNT INC GST</th><th /></tr></thead><tbody>
      {loading ? <tr><td className="empty-cell" colSpan={5}><div className="spinner spinner-small" /> Loading claims…</td></tr> : filtered.length ? filtered.map((claim) => {
        const project = projects.find((item) => item.id === claim.projectId);
        const projectVariations = variations.filter((item) => item.projectId === claim.projectId);
        const amount = project ? claim.status === "assessed" ? calculateAssessment(project, claim).total : calculateClaim(project, claim, projectVariations).thisClaimIncGst : 0;
        return <tr key={claim.id}><td><strong>{claimLabel(claim)}</strong><span className="table-subline">{claim.projectCode || "Project claim"}</span></td><td>{claim.projectName}<span className="table-subline">{claim.periodStart || "—"} to {claim.periodEnd || "—"}</span></td><td><span className={`status-pill status-${claim.status}`}>{claim.status}</span></td><td>{formatAud(amount)}</td><td><div className="document-action-group"><button className="action-link" disabled={!project} onClick={() => setSelected({ id: claim.id, type: "payment" })}><Printer size={14} /> Payment claim</button><button className="action-link" disabled={!project || claim.status !== "assessed"} title={claim.status !== "assessed" ? "Available after assessment" : "Print assessment record"} onClick={() => setSelected({ id: claim.id, type: "assessment" })}><FileText size={14} /> Assessment</button><button className="action-link" disabled={!project || claim.status !== "assessed"} title={claim.status !== "assessed" ? "Available after assessment" : "Print invoice record"} onClick={() => setSelected({ id: claim.id, type: "invoice" })}><FileText size={14} /> Invoice record</button></div></td></tr>;
      }) : <tr><td className="empty-cell" colSpan={5}>{claims.length ? "No matching claims." : "Create a project and progress claim first. Its PDF will be generated from those entered values here."}</td></tr>}
    </tbody></table></div><div className="table-footer"><span>Nothing is uploaded. Print / Save PDF creates a local PDF from the data shown in the claim.</span><span><i className="live-dot" /> Firestore data</span></div></section>
    <div className="workspace-help"><ShieldCheck size={15} /><span>Drafts are marked as drafts on the PDF. Submitted claims use the Precise Way payment claim layout, including the cumulative summary and line by line breakdown.</span></div>
    {!loading && claims.length > 0 && <div className="workspace-help"><FileText size={15} /><span>The generated document is a payment claim. It does not create an RCTI or a builder’s payment schedule.</span></div>}
  </div>;
}
