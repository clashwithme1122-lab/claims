import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { arrayUnion, collection, doc, getDocs, runTransaction, serverTimestamp, updateDoc, where, query } from "firebase/firestore";
import { ArrowRight, Check, ClipboardCheck, FileText, Plus, Search, ShieldCheck, X } from "lucide-react";
import { db } from "./firebase";
import { CounterpartyView, PaymentsView, ReportsView, TodosView } from "./PortfolioReports";
import { ProjectBrowser } from "./ProjectBrowser";
import { type ComplianceDocument } from "./ComplianceDocuments";
import { ClaimSubmissionView } from "./ClaimSubmissionView";
import type { AppRole } from "./auth/AuthContext";
import { buildClaimCarryForward, calculateClaim, formatAud, money, variationClaimValue, variationStatusLabels, type ClaimAttachmentNames, type ClaimRecord, type ProjectRecord, type VariationRecord, type VariationStatus } from "./claim-model";

type WorkspaceSession = { user: { uid: string; email: string | null }; displayName: string; role: AppRole };
const statuses: VariationStatus[] = ["submitted", "approved", "noted", "assessing", "reserved", "withdrawn"];
const today = () => new Date().toISOString().slice(0, 10);
const errorMessage = (error: unknown) => {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "permission-denied") return "Firestore rules blocked this request. Publish the updated firestore.rules in Firebase Console to enable project and claim access.";
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
};
const claimSort = (a: ClaimRecord, b: ClaimRecord) => (b.claimNumber || 0) - (a.claimNumber || 0);

export function VariationsPage({ session }: { session: WorkspaceSession }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const projectQuery = session.role === "admin" ? collection(db, "projects") : query(collection(db, "projects"), where("assignedUserIds", "array-contains", session.user.uid));
      const variationQuery = session.role === "admin" ? collection(db, "variations") : query(collection(db, "variations"), where("assignedUserIds", "array-contains", session.user.uid));
      const [projectSnapshot, variationSnapshot] = await Promise.all([getDocs(projectQuery), getDocs(variationQuery)]);
      setProjects(projectSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)));
      setVariations(variationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as VariationRecord)).sort((a, b) => b.number - a.number));
    } catch (loadError) { setError(errorMessage(loadError)); }
    finally { setLoading(false); }
  }, [session.role, session.user.uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  const filtered = useMemo(() => variations.filter((item) => `${item.description} ${item.projectName} ${item.projectCode} ${variationStatusLabels[item.status]}`.toLowerCase().includes(search.toLowerCase())), [variations, search]);
  const createVariation = async (project: ProjectRecord, description: string, amount: number, submittedDate: string) => {
    const projectRef = doc(db, "projects", project.id);
    const variationRef = doc(collection(db, "variations"));
    await runTransaction(db, async (transaction) => {
      const fresh = await transaction.get(projectRef);
      if (!fresh.exists()) throw new Error("This project was removed. Refresh and try again.");
      const number = Number(fresh.data().lastVariationNumber || 0) + 1;
      transaction.update(projectRef, { lastVariationNumber: number, updatedAt: serverTimestamp() });
      transaction.set(variationRef, { projectId: project.id, projectName: project.name, projectCode: project.code || project.contractNumber || "PROJECT", assignedUserIds: project.assignedUserIds, number, description, amount, status: "submitted", submittedDate, openingProgressPercent: 0, createdByUid: session.user.uid, createdAt: serverTimestamp() });
    });
    setNotice("Variation submitted and added to the register."); setShowNew(false); await refresh();
  };
  const changeStatus = async (item: VariationRecord, status: VariationStatus) => {
    try { await updateDoc(doc(db, "variations", item.id), { status, reviewedAt: serverTimestamp(), reviewedBy: session.user.uid }); setNotice(`${item.projectCode}-VO-${String(item.number).padStart(3, "0")} marked ${variationStatusLabels[status].toLowerCase()}.`); await refresh(); }
    catch (updateError) { setError(errorMessage(updateError)); }
  };
  const saveOpeningProgress = async (item: VariationRecord, value: string) => {
    const percent = Math.min(100, Math.max(0, Number(value) || 0));
    try { await updateDoc(doc(db, "variations", item.id), { openingProgressPercent: percent }); setNotice(`Opening cumulative progress saved for ${item.projectCode}-VO-${String(item.number).padStart(3, "0")}.`); await refresh(); }
    catch (updateError) { setError(errorMessage(updateError)); }
  };
  const approved = variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + item.amount, 0);
  const awaiting = variations.filter((item) => item.status === "submitted").length;
  return <div className="content-wrap workspace-page"><div className="welcome-row workspace-heading"><div><div className="eyebrow">WORKSPACE <span className="eyebrow-dot" /> VARIATION REGISTER</div><h1>Variations<span className="wave">.</span></h1><p className="lede">Keep submitted, approved and withheld changes attached to their projects.</p></div><button className="primary-button" onClick={() => setShowNew(true)} disabled={!projects.length}><Plus size={16} /> Add variation</button></div>
    <div className="claim-metrics"><div><span>Variations recorded</span><strong>{variations.length}</strong></div><div><span>Approved value</span><strong>{formatAud(approved)}</strong></div><div><span>Awaiting approval</span><strong>{awaiting}</strong></div></div>
    <div className="workspace-toolbar"><div className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search variations" /></div><div className="workspace-count">{filtered.length} records</div></div>
    {notice && <div className="workspace-notice"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}{error && <div className="form-message error-message">{error}</div>}
    <section className="panel data-panel"><div className="table-scroll"><table className="workspace-table"><thead><tr><th>VARIATION</th><th>PROJECT</th><th>VALUE EX GST</th><th>STATUS</th><th>SUBMITTED</th>{session.role === "admin" && <><th>OPENING CUMULATIVE %</th><th>UPDATE STATUS</th></>}</tr></thead><tbody>{loading ? <tr><td className="empty-cell" colSpan={session.role === "admin" ? 7 : 5}><div className="spinner spinner-small" /> Loading variations…</td></tr> : filtered.length ? filtered.map((item) => <tr key={item.id}><td><strong>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</strong><span className="table-subline">{item.description}</span></td><td>{item.projectName}</td><td>{formatAud(item.amount)}</td><td><span className={`status-pill status-${item.status}`}>{variationStatusLabels[item.status]}</span></td><td>{item.submittedDate || "—"}</td>{session.role === "admin" && <><td><input className="opening-progress-input" type="number" min="0" max="100" step="0.1" defaultValue={item.openingProgressPercent ?? 0} aria-label={`${item.projectCode} VO ${item.number} opening progress`} onBlur={(event) => void saveOpeningProgress(item, event.target.value)} /></td><td><select className="status-select" value={item.status} onChange={(event) => void changeStatus(item, event.target.value as VariationStatus)}>{statuses.map((status) => <option key={status} value={status}>{variationStatusLabels[status]}</option>)}</select></td></>}</tr>) : <tr><td className="empty-cell" colSpan={session.role === "admin" ? 7 : 5}>{projects.length ? "No variations yet. Add one to make it available to claims." : "Add a project before recording a variation."}</td></tr>}</tbody></table></div><div className="table-footer"><span>Approved variations are included in claims by default. Submitted variations need an explicit claim selection.</span><span><i className="live-dot" /> Firestore</span></div></section>
    {showNew && <VariationModal projects={projects} session={session} onClose={() => setShowNew(false)} onSave={createVariation} />}
  </div>;
}

function VariationModal({ projects, session, onClose, onSave }: { projects: ProjectRecord[]; session: WorkspaceSession; onClose: () => void; onSave: (project: ProjectRecord, description: string, amount: number, date: string) => Promise<void> }) {
  const [projectId, setProjectId] = useState(projects[0]?.id || "");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => { event.preventDefault(); const project = projects.find((item) => item.id === projectId); if (!project) return; setBusy(true); setError(""); try { await onSave(project, description.trim(), Number(amount), date); } catch (saveError) { setError(errorMessage(saveError)); } finally { setBusy(false); } };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card"><div className="modal-header"><div><div className="section-kicker">VARIATION REGISTER</div><h2>Submit a variation</h2><p>It starts as awaiting approval. The admin can update its status.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form className="modal-form workspace-form" onSubmit={submit}><label>Project<select required value={projectId} onChange={(event) => setProjectId(event.target.value)}>{projects.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Description<input required maxLength={200} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the requested change" /></label><label>Variation value (ex GST)<input required type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label><label>Date submitted<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>{error && <div className="form-message error-message">{error}</div>}<div className="modal-actions"><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : session.role === "admin" ? "Add variation" : "Submit variation"}</button></div></div></form></div></div>;
}

export function ClaimsPage({ session, openCreate = 0, onCreateHandled, view = "register", onProjectChange, onContractChange, onAddProject, onOpenVariations, onOpenDocuments }: { session: WorkspaceSession; openCreate?: number; onCreateHandled?: () => void; view?: "register" | "portfolio" | "reports" | "directory" | "payments" | "todos"; onProjectChange?: (project: ProjectRecord | null) => void; onContractChange?: (open: boolean) => void; onAddProject?: () => void; onOpenVariations?: () => void; onOpenDocuments?: () => void }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [complianceDocuments, setComplianceDocuments] = useState<ComplianceDocument[]>([]);
  const [documentError, setDocumentError] = useState("");
  const [submission, setSubmission] = useState<ClaimRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [createProjectId, setCreateProjectId] = useState("");
  const [selected, setSelected] = useState<ClaimRecord | null>(null);
  const refreshDocuments = useCallback(async () => {
    try {
      const source = session.role === "admin" ? collection(db, "documents") : query(collection(db, "documents"), where("assignedUserIds", "array-contains", session.user.uid));
      const snapshot = await getDocs(source);
      setComplianceDocuments(snapshot.docs.filter((item) => item.data().kind === "compliance").map((item) => ({ id: item.id, ...item.data() } as ComplianceDocument)));
      setDocumentError("");
    } catch {
      setDocumentError("Compliance documents could not be loaded. Refresh the page to try again.");
    }
  }, [session.role, session.user.uid]);
  useEffect(() => { if (view === "portfolio" || view === "reports" || view === "todos") void refreshDocuments(); }, [view, refreshDocuments]);
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const makeQuery = (name: string) => session.role === "admin" ? collection(db, name) : query(collection(db, name), where("assignedUserIds", "array-contains", session.user.uid));
      const [projectSnapshot, claimSnapshot, variationSnapshot] = await Promise.all([getDocs(makeQuery("projects")), getDocs(makeQuery("claims")), getDocs(makeQuery("variations"))]);
      setProjects(projectSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)));
      setClaims(claimSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ClaimRecord)).sort(claimSort));
      setVariations(variationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as VariationRecord)));
    } catch (loadError) { setError(errorMessage(loadError)); }
    finally { setLoading(false); }
  }, [session.role, session.user.uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (openCreate) { setCreating(true); onCreateHandled?.(); } }, [openCreate, onCreateHandled]);
  const filtered = useMemo(() => claims.filter((claim) => `${claim.projectName} ${claim.projectCode} ${claim.claimNumber} ${claim.status}`.toLowerCase().includes(search.toLowerCase())), [claims, search]);
  const createClaim = async (project: ProjectRecord, periodStart: string, periodEnd: string) => {
    const previous = claims.filter((claim) => claim.projectId === project.id && claim.status !== "draft").sort(claimSort)[0];
    const projectRef = doc(db, "projects", project.id);
    const claimRef = doc(collection(db, "claims"));
    await runTransaction(db, async (transaction) => {
      const freshProject = await transaction.get(projectRef);
      if (!freshProject.exists()) throw new Error("This project was removed. Refresh and try again.");
      const carry = buildClaimCarryForward(project, previous, variations.filter((item) => item.projectId === project.id));
      const number = Math.max(carry.claimNumber, Number(freshProject.data().lastClaimNumber || 0) + 1);
      const record = {
        projectId: project.id, projectName: project.name, projectCode: project.code || project.contractNumber || "PROJECT", assignedUserIds: project.assignedUserIds,
        claimNumber: number, claimDate: today(), status: "draft", periodStart, periodEnd,
        contractProgress: carry.contractProgress, variationProgress: carry.variationProgress,
        previousContractProgress: carry.previousContractProgress, previousVariationProgress: carry.previousVariationProgress,
        previousUnapprovedVariationIds: carry.previousUnapprovedVariationIds, previousUnapprovedVariationAmounts: carry.previousUnapprovedVariationAmounts, unapprovedVariationIds: [],
        previousCertifiedAmount: carry.previousCertifiedAmount, previousRetentionWithheld: carry.previousRetentionWithheld, previousRetentionReleased: carry.previousRetentionReleased, retentionRelease: 0,
        createdByUid: session.user.uid, createdByName: session.displayName, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      };
      transaction.update(projectRef, { lastClaimNumber: number, updatedAt: serverTimestamp() });
      transaction.set(claimRef, record);
    });
    setCreating(false); await refresh();
    const claim = (await getDocs(session.role === "admin" ? collection(db, "claims") : query(collection(db, "claims"), where("assignedUserIds", "array-contains", session.user.uid)))).docs.find((item) => item.id === claimRef.id);
    if (claim) setSelected({ id: claim.id, ...claim.data() } as ClaimRecord);
    setNotice("Draft claim created. Review the line percentages and totals before submitting.");
  };
  const saveClaim = async (claim: ClaimRecord, patch: Partial<ClaimRecord>, text: string) => {
    await updateDoc(doc(db, "claims", claim.id), { ...patch, updatedAt: serverTimestamp() });
    setNotice(text); setSelected(null); await refresh();
  };
  const updateStatus = async (claim: ClaimRecord, status: "draft" | "submitted") => {
    try {
      const patch: Partial<ClaimRecord> = status === "submitted" ? { status, submittedAt: serverTimestamp() as unknown as ClaimRecord["submittedAt"] } : { status };
      await updateDoc(doc(db, "claims", claim.id), status === "draft" ? { status, updatedAt: serverTimestamp(), reopenLog: arrayUnion({ at: new Date().toISOString(), by: session.user.uid }) } : { ...patch, updatedAt: serverTimestamp() });
      setNotice(status === "draft" ? "Claim reopened for edits. The reopen action was logged." : "Claim submitted and locked for review."); await refresh();
    } catch (updateError) { setError(errorMessage(updateError)); }
  };
  const assessClaim = async (claim: ClaimRecord, assessment: NonNullable<ClaimRecord["assessment"]>, certifiedAmount: number, assessmentContractProgress: Record<string, number>, assessmentVariationProgress: Record<string, number>, assessmentUnapprovedVariationAmounts: Record<string, number>, assessmentReasons: Record<string, string>, builderInvoiceNumber: string, builderInvoiceDate: string, builderVendorReference: string, builderAgreementNumber: string, builderApproverName: string, paymentDate: string, amountPaid: number) => {
    await updateDoc(doc(db, "claims", claim.id), { status: "assessed", assessment, assessmentContractProgress, assessmentVariationProgress, assessmentUnapprovedVariationAmounts, assessmentReasons, builderInvoiceNumber, builderInvoiceDate, builderVendorReference, builderAgreementNumber, builderApproverName, paymentDate, amountPaid, certifiedAmount, assessedAt: serverTimestamp(), assessedBy: session.user.uid, updatedAt: serverTimestamp() });
    setNotice("Assessment saved to this claim."); setSelected(null); await refresh();
  };
  const requestEarlyPayment = async (claim: ClaimRecord, request: NonNullable<ClaimRecord["earlyPaymentRequest"]>) => {
    await updateDoc(doc(db, "claims", claim.id), { earlyPaymentRequest: request, updatedAt: serverTimestamp() });
    setClaims(current => current.map(item => item.id === claim.id ? { ...item, earlyPaymentRequest: request } : item));
  };
  const openItems = claims.filter((item) => item.status !== "assessed").length;
  const approvedVariationValue = variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + item.amount, 0);
  const openSubmission = (claim: ClaimRecord) => { setSubmission(claim); void refreshDocuments(); };
  const submissionProject = submission && projects.find((project) => project.id === submission.projectId);
  const submissionView = submission && submissionProject && <ClaimSubmissionView key={submission.id} claim={submission} project={submissionProject}
    variations={variations.filter((item) => item.projectId === submission.projectId)} history={claims.filter((item) => item.projectId === submission.projectId).sort(claimSort)}
    documents={complianceDocuments} documentError={documentError} onDocumentsAdded={refreshDocuments} onClose={() => setSubmission(null)}
    onEdit={() => { setSelected(submission); setSubmission(null); }} onSelect={openSubmission}
    authorName={session.displayName}
    onComments={async (patch) => {
      await updateDoc(doc(db, "claims", submission.id), { ...patch, updatedAt: serverTimestamp() });
      setClaims(current => current.map(item => item.id === submission.id ? { ...item, ...patch } : item));
      setSubmission(current => current?.id === submission.id ? { ...current, ...patch } : current);
      setNotice("Supporting information saved.");
    }} />;
  if (view !== "register") return <>
    {loading ? <div className="content-wrap"><div className="spinner spinner-small" /> Loading workspace…</div> : view === "portfolio" ? <ProjectBrowser projects={projects} claims={claims} variations={variations} documents={complianceDocuments} onDocumentsAdded={refreshDocuments} documentError={documentError} onClaim={openSubmission} onCreate={(id) => { setCreateProjectId(id || ""); setCreating(true); }} onEditClaim={setSelected} onAddProject={session.role === "admin" ? onAddProject : undefined} onContractChange={onContractChange} onProjectChange={onProjectChange} preferenceKey={`claims-portfolio-${session.user.uid}`} /> : view === "directory" ? <CounterpartyView projects={projects} /> : view === "payments" ? <PaymentsView projects={projects} claims={claims} onRequestEarlyPayment={(claim, request) => requestEarlyPayment(claim, { ...request, requestedAt: new Date().toISOString(), requestedByUid: session.user.uid, status: "requested" })} /> : view === "todos" ? <TodosView projects={projects} claims={claims} variations={variations} documents={complianceDocuments} documentError={documentError} onClaim={openSubmission} onVariations={onOpenVariations || (() => undefined)} onDocuments={onOpenDocuments || (() => undefined)} /> : <ReportsView projects={projects} claims={claims} variations={variations} documents={complianceDocuments} documentError={documentError} />}
    {submissionView}
    {error && <div className="form-message error-message">{error}</div>}
    {notice && <div className="workspace-notice">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {creating && <NewClaimModal projects={projects} claims={claims} initialProjectId={createProjectId} onClose={() => { setCreating(false); setCreateProjectId(""); }} onCreate={createClaim} />}
    {selected && projects.find((project) => project.id === selected.projectId) && <ClaimEditor key={selected.id + selected.status} claim={selected} project={projects.find((project) => project.id === selected.projectId)!} variations={variations.filter((item) => item.projectId === selected.projectId)} session={session} onClose={() => setSelected(null)} onSave={saveClaim} onReopen={(claim) => updateStatus(claim, "draft")} onAssess={assessClaim} />}
  </>;
  return <div className="content-wrap workspace-page"><div className="welcome-row workspace-heading"><div><div className="eyebrow">WORKSPACE <span className="eyebrow-dot" /> CLAIM REGISTER</div><h1>Progress claims<span className="wave">.</span></h1><p className="lede">Line by line claim values, retention, GST and assessment history.</p></div><button className="primary-button" onClick={() => setCreating(true)} disabled={!projects.length}><Plus size={16} /> New claim</button></div>
    <div className="claim-metrics"><div><span>Claims on file</span><strong>{claims.length}</strong></div><div><span>Open for action</span><strong>{openItems}</strong></div><div><span>Approved variations</span><strong>{formatAud(approvedVariationValue)}</strong></div></div>
    <div className="workspace-toolbar"><div className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by project, claim number or status" /></div><div className="workspace-count">{filtered.length} claims</div></div>
    {notice && <div className="workspace-notice"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}{error && <div className="form-message error-message">{error}</div>}
    <section className="panel data-panel"><div className="table-scroll"><table className="workspace-table claims-table"><thead><tr><th>CLAIM</th><th>PROJECT</th><th>CLAIM PERIOD</th><th>STATUS</th><th>CLAIM TOTAL INC GST</th><th /></tr></thead><tbody>{loading ? <tr><td className="empty-cell" colSpan={6}><div className="spinner spinner-small" /> Loading claims…</td></tr> : filtered.length ? filtered.map((claim) => {
      const project = projects.find((item) => item.id === claim.projectId);
      const projectVariations = variations.filter((item) => item.projectId === claim.projectId);
      const calculation = project ? calculateClaim(project, claim, projectVariations) : null;
      return <tr key={claim.id}><td><strong>PC-{String(claim.claimNumber).padStart(3, "0")}</strong><span className="table-subline">Created by {claim.createdByName || "team member"}</span></td><td>{claim.projectName}</td><td>{claim.periodStart || "—"} to {claim.periodEnd || "—"}</td><td><span className={`status-pill status-${claim.status}`}>{claim.status}</span></td><td>{formatAud(claim.status === "assessed" ? Number(claim.certifiedAmount || 0) - Number(claim.previousCertifiedAmount || 0) + (Number(claim.certifiedAmount || 0) - Number(claim.previousCertifiedAmount || 0)) * ((project?.gstRate || 0) / 100) : calculation?.thisClaimIncGst || 0)}</td><td><button className="action-link" onClick={() => openSubmission(claim)}>Open <ArrowRight size={13} /></button></td></tr>;
    }) : <tr><td className="empty-cell" colSpan={6}>{projects.length ? "No claims yet. Create a draft from a project to begin." : "Add a project and its contract lines before starting a claim."}</td></tr>}</tbody></table></div><div className="table-footer"><span>Drafts can be edited. Submitted claims lock until an administrator reopens them.</span><span><i className="live-dot" /> Firestore</span></div></section>
    <div className="workspace-help"><ShieldCheck size={15} /><span>Calculations use cumulative contract progress, approved variations, explicitly selected unapproved variations, retention and the project GST rate.</span></div>
    {submissionView}
    {creating && <NewClaimModal projects={projects} claims={claims} initialProjectId={createProjectId} onClose={() => { setCreating(false); setCreateProjectId(""); }} onCreate={createClaim} />}
    {selected && projects.find((project) => project.id === selected.projectId) && <ClaimEditor key={selected.id + selected.status} claim={selected} project={projects.find((project) => project.id === selected.projectId)!} variations={variations.filter((item) => item.projectId === selected.projectId)} session={session} onClose={() => setSelected(null)} onSave={saveClaim} onReopen={(claim) => updateStatus(claim, "draft")} onAssess={assessClaim} />}
  </div>;
}

function NewClaimModal({ projects, claims, initialProjectId, onClose, onCreate }: { initialProjectId?: string; projects: ProjectRecord[]; claims: ClaimRecord[]; onClose: () => void; onCreate: (project: ProjectRecord, start: string, end: string) => Promise<void> }) {
  const [projectId, setProjectId] = useState(initialProjectId || projects[0]?.id || "");
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const project = projects.find((item) => item.id === projectId);
  const previous = claims.filter((item) => item.projectId === projectId && item.status !== "draft").sort(claimSort)[0];
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!project) return; if (end < start) { setError("Claim period end must be after the start date."); return; } setBusy(true); setError(""); try { await onCreate(project, start, end); } catch (createError) { setError(errorMessage(createError)); } finally { setBusy(false); } };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card"><div className="modal-header"><div><div className="section-kicker">PROGRESS CLAIMS</div><h2>Start a new claim</h2><p>We’ll carry forward the last saved cumulative line percentages.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form className="modal-form workspace-form" onSubmit={submit}><label>Project<select value={projectId} onChange={(event) => setProjectId(event.target.value)}>{projects.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.code || item.contractNumber}</option>)}</select></label><div className="form-grid"><label>Period from<input type="date" required value={start} onChange={(event) => setStart(event.target.value)} /></label><label>Period to<input type="date" required value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>{project && <div className="claim-create-summary"><div><span>Contract value</span><strong>{formatAud(project.originalContractValue)}</strong></div><div><span>Contract lines</span><strong>{project.contractLines?.length || 0}</strong></div><div><span>Previous claim</span><strong>{previous ? `PC-${String(previous.claimNumber).padStart(3, "0")}` : "First claim"}</strong></div></div>}{error && <div className="form-message error-message">{error}</div>}<div className="modal-actions"><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy || !projects.length}>{busy ? "Creating…" : "Create draft"}</button></div></div></form></div></div>;
}

function ClaimEditor({ claim, project: liveProject, variations: liveVariations, session, onClose, onSave, onReopen, onAssess }: { claim: ClaimRecord; project: ProjectRecord; variations: VariationRecord[]; session: WorkspaceSession; onClose: () => void; onSave: (claim: ClaimRecord, patch: Partial<ClaimRecord>, text: string) => Promise<void>; onReopen: (claim: ClaimRecord) => Promise<void>; onAssess: (claim: ClaimRecord, assessment: NonNullable<ClaimRecord["assessment"]>, certifiedAmount: number, contractProgress: Record<string, number>, variationProgress: Record<string, number>, unapprovedAmounts: Record<string, number>, reasons: Record<string, string>, invoiceNumber: string, invoiceDate: string, vendorReference: string, agreementNumber: string, approverName: string, paymentDate: string, amountPaid: number) => Promise<void> }) {
  const project: ProjectRecord = claim.lockedProjectSnapshot ? { ...liveProject, ...claim.lockedProjectSnapshot } : liveProject;
  const variations = claim.lockedVariationsSnapshot || liveVariations;
  const [contractProgress, setContractProgress] = useState<Record<string, number>>(claim.contractProgress || {});
  const [variationProgress, setVariationProgress] = useState<Record<string, number>>(claim.variationProgress || {});
  const [unapproved, setUnapproved] = useState<string[]>(claim.unapprovedVariationIds || []);
  const previousCertified = Number(claim.previousCertifiedAmount || 0);
  const [release, setRelease] = useState(Number(claim.retentionRelease || 0));
  const [retentionOverrideAmount, setRetentionOverrideAmount] = useState<number | "">(claim.retentionOverrideAmount ?? "");
  const [retentionOverrideReason, setRetentionOverrideReason] = useState(claim.retentionOverrideReason || "");
  const [assessment, setAssessment] = useState(claim.assessment || { contractCumulative: 0, variationsCumulative: 0, retentionWithheld: 0, retentionReleased: 0 });
  const [assessmentOverride, setAssessmentOverride] = useState(Boolean(claim.assessment));
  const [assessmentContractProgress, setAssessmentContractProgress] = useState<Record<string, number>>(claim.assessmentContractProgress || claim.contractProgress || {});
  const [assessmentVariationProgress, setAssessmentVariationProgress] = useState<Record<string, number>>(claim.assessmentVariationProgress || claim.variationProgress || {});
  const [assessmentUnapprovedAmounts, setAssessmentUnapprovedAmounts] = useState<Record<string, number>>(claim.assessmentUnapprovedVariationAmounts || Object.fromEntries((claim.previousUnapprovedVariationIds || []).map((id) => [id, Number(claim.previousUnapprovedVariationAmounts?.[id] || 0)])));
  const [assessmentReasons, setAssessmentReasons] = useState<Record<string, string>>(claim.assessmentReasons || {});
  const [builderInvoiceNumber, setBuilderInvoiceNumber] = useState(claim.builderInvoiceNumber || "");
  const [builderInvoiceDate, setBuilderInvoiceDate] = useState(claim.builderInvoiceDate || "");
  const [builderVendorReference, setBuilderVendorReference] = useState(claim.builderVendorReference || "");
  const [builderAgreementNumber, setBuilderAgreementNumber] = useState(claim.builderAgreementNumber || project.contractNumber || "");
  const [builderApproverName, setBuilderApproverName] = useState(claim.builderApproverName || "");
  const [paymentDate, setPaymentDate] = useState(claim.paymentDate || "");
  const [amountPaid, setAmountPaid] = useState(Number(claim.amountPaid || 0));
  const [attachmentGroups, setAttachmentGroups] = useState<ClaimAttachmentNames>(claim.attachmentNamesByGroup || { contract: [], claim: claim.attachmentNames || [], variation: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editable = claim.status === "draft";
  const calc = calculateClaim(project, { contractProgress, variationProgress, unapprovedVariationIds: unapproved, previousUnapprovedVariationIds: claim.previousUnapprovedVariationIds, previousUnapprovedVariationAmounts: claim.previousUnapprovedVariationAmounts, previousCertifiedAmount: previousCertified, previousRetentionWithheld: claim.previousRetentionWithheld, previousRetentionReleased: claim.previousRetentionReleased, retentionRelease: release, retentionOverrideAmount: retentionOverrideAmount === "" ? null : retentionOverrideAmount, retentionOverrideReason, status: claim.status, lockedCalculation: claim.lockedCalculation }, variations);
  const progressReduced = (project.contractLines || []).some((line) => Number(contractProgress[line.id] || 0) < Number(claim.previousContractProgress?.[line.id] ?? claim.contractProgress?.[line.id] ?? 0));
  const variationProgressReduced = variations.some((item) => item.status === "approved" && Number(variationProgress[item.id] ?? 0) < Number(claim.previousVariationProgress?.[item.id] ?? claim.variationProgress?.[item.id] ?? 0));
  const assessedContractTotal = money(project.contractLines.reduce((sum, line) => sum + line.value * Number(assessmentContractProgress[line.id] ?? contractProgress[line.id] ?? 0) / 100, 0));
  const assessedVariationsTotal = money(variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item) * Number(assessmentVariationProgress[item.id] ?? variationProgress[item.id] ?? 0) / 100, 0));
  const assessedUnapprovedTotal = money(variations.filter((item) => item.status === "submitted" && ((claim.previousUnapprovedVariationIds || []).includes(item.id) || unapproved.includes(item.id))).reduce((sum, item) => sum + Number(assessmentUnapprovedAmounts[item.id] ?? ((claim.previousUnapprovedVariationIds || []).includes(item.id) ? claim.previousUnapprovedVariationAmounts?.[item.id] : unapproved.includes(item.id) ? item.amount : 0) ?? 0), 0));
  const effectiveAssessment = assessmentOverride ? assessment : { contractCumulative: assessedContractTotal, variationsCumulative: assessedVariationsTotal, unapprovedVariationsCumulative: assessedUnapprovedTotal, retentionWithheld: calc.retentionWithheld, retentionReleased: calc.retentionReleased };
  const assessmentNet = money(effectiveAssessment.contractCumulative + effectiveAssessment.variationsCumulative + Number(effectiveAssessment.unapprovedVariationsCumulative || 0) - effectiveAssessment.retentionWithheld + effectiveAssessment.retentionReleased);
  const assessmentClaim = money(assessmentNet - previousCertified);
  const assessedGst = money(assessmentClaim * (project.gstRate / 100));
  const setNumber = (setter: (value: Record<string, number>) => void, values: Record<string, number>, id: string, input: string) => setter({ ...values, [id]: input === "" ? 0 : Math.min(100, Math.max(0, Number(input) || 0)) });
  const save = async (status: "draft" | "submitted") => {
    if (retentionOverrideAmount !== "" && !retentionOverrideReason.trim()) { setError("Add a reason for the manual retention override."); return; }
    setBusy(true); setError("");
    try {
      const normalizedAttachments = Object.fromEntries(Object.entries(attachmentGroups).map(([group, names]) => [group, names.map((item) => item.trim()).filter(Boolean)])) as ClaimAttachmentNames;
      const attachmentNames = [...normalizedAttachments.contract, ...normalizedAttachments.claim, ...normalizedAttachments.variation];
      const claimValues = { contractProgress, variationProgress, unapprovedVariationIds: unapproved, retentionRelease: Number(release) || 0, retentionOverrideAmount: retentionOverrideAmount === "" ? null : Number(retentionOverrideAmount), retentionOverrideReason: retentionOverrideReason.trim(), attachmentNames, attachmentNamesByGroup: normalizedAttachments };
      const submissionCalculation = status === "submitted" ? calculateClaim(project, { ...claim, ...claimValues, status: "draft" }, variations) : undefined;
      await onSave(claim, { ...claimValues, status, ...(status === "submitted" ? { submittedAt: serverTimestamp() as unknown as ClaimRecord["submittedAt"], lockedCalculation: submissionCalculation, lockedProjectSnapshot: { originalContractValue: project.originalContractValue, gstRate: project.gstRate, retentionRate: project.retentionRate, retentionBasis: project.retentionBasis, contractLines: project.contractLines }, lockedVariationsSnapshot: variations } : {}) }, status === "submitted" ? "Claim submitted and locked for review." : "Draft claim saved.");
    } catch (saveError) { setError(errorMessage(saveError)); }
    finally { setBusy(false); }
  };
  const updateAssessment = (key: keyof NonNullable<ClaimRecord["assessment"]>, value: number) => { setAssessmentOverride(true); setAssessment({ ...effectiveAssessment, [key]: value }); };
  const updateAssessedProgress = (kind: "contract" | "variation", id: string, value: number) => {
    const next = { ...(kind === "contract" ? assessmentContractProgress : assessmentVariationProgress), [id]: Math.min(100, Math.max(0, Number(value) || 0)) };
    if (kind === "contract") {
      setAssessmentContractProgress(next);
      const total = money(project.contractLines.reduce((sum, line) => sum + line.value * Number(next[line.id] ?? contractProgress[line.id] ?? 0) / 100, 0));
      setAssessmentOverride(true); setAssessment({ ...effectiveAssessment, contractCumulative: total });
    } else {
      setAssessmentVariationProgress(next);
      const total = money(variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item) * Number(next[item.id] ?? variationProgress[item.id] ?? 0) / 100, 0));
      setAssessmentOverride(true); setAssessment({ ...effectiveAssessment, variationsCumulative: total });
    }
  };
  const updateAssessedUnapprovedAmount = (id: string, value: number) => {
    const next = { ...assessmentUnapprovedAmounts, [id]: Math.max(0, Number(value) || 0) };
    setAssessmentUnapprovedAmounts(next);
    const total = money(variations.filter((item) => item.status === "submitted" && ((claim.previousUnapprovedVariationIds || []).includes(item.id) || unapproved.includes(item.id))).reduce((sum, item) => sum + Number(next[item.id] ?? ((claim.previousUnapprovedVariationIds || []).includes(item.id) ? claim.previousUnapprovedVariationAmounts?.[item.id] : unapproved.includes(item.id) ? item.amount : 0) ?? 0), 0));
    setAssessmentOverride(true); setAssessment({ ...effectiveAssessment, unapprovedVariationsCumulative: total });
  };
  const assess = async () => {
    const changedContract = project.contractLines.filter((line) => Math.abs(Number(assessmentContractProgress[line.id] ?? contractProgress[line.id] ?? 0) - Number(contractProgress[line.id] || 0)) > 0.01);
    const changedVariations = variations.filter((item) => item.status === "approved" && Math.abs(Number(assessmentVariationProgress[item.id] ?? variationProgress[item.id] ?? 0) - Number(variationProgress[item.id] || 0)) > 0.01);
    const changedUnapproved = variations.filter((item) => item.status === "submitted" && ((claim.previousUnapprovedVariationIds || []).includes(item.id) || unapproved.includes(item.id)) && Math.abs(Number(assessmentUnapprovedAmounts[item.id] ?? ((claim.previousUnapprovedVariationIds || []).includes(item.id) ? claim.previousUnapprovedVariationAmounts?.[item.id] : item.amount) ?? 0) - Number(((claim.previousUnapprovedVariationIds || []).includes(item.id) ? claim.previousUnapprovedVariationAmounts?.[item.id] : unapproved.includes(item.id) ? item.amount : 0) ?? 0)) > 0.01);
    if ([...changedContract.map((line) => line.id), ...changedVariations.map((item) => item.id), ...changedUnapproved.map((item) => item.id)].some((id) => !assessmentReasons[id]?.trim())) { setError("Add a reason for each contract line or variation whose assessed value differs from the submitted value."); return; }
    setBusy(true); setError("");
    try { await onAssess(claim, effectiveAssessment, assessmentNet, assessmentContractProgress, assessmentVariationProgress, assessmentUnapprovedAmounts, assessmentReasons, builderInvoiceNumber.trim(), builderInvoiceDate, builderVendorReference.trim(), builderAgreementNumber.trim(), builderApproverName.trim(), paymentDate, Number(amountPaid) || 0); }
    catch (assessError) { setError(errorMessage(assessError)); }
    finally { setBusy(false); }
  };
  return <div className="modal-backdrop claim-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card claim-editor-modal"><div className="modal-header claim-editor-header"><div><div className="section-kicker">{project.code || project.contractNumber || "PROJECT"} · CLAIM PC-{String(claim.claimNumber).padStart(3, "0")}</div><h2>{project.name}</h2><p>{claim.periodStart} to {claim.periodEnd} · <span className={`status-pill status-${claim.status}`}>{claim.status}</span></p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
    {claim.status === "assessed" ? <div className="claim-lock-note"><ShieldCheck size={15} /> Assessed claim. An administrator can reopen it to make changes.</div> : !editable && <div className="claim-lock-note"><ShieldCheck size={15} /> Submitted claims are locked. An administrator must reopen this claim to edit it.</div>}
    <div className="claim-editor-grid"><section className="claim-work-panel"><div className="line-editor-head"><div><div className="section-kicker">CONTRACT WORKS</div><strong>{project.contractLines?.length || 0} lines</strong></div></div><div className="claim-line-table"><div className="claim-line-row claim-line-header"><span>REF / WORK ITEM</span><span>VALUE</span><span>PREVIOUS %</span><span>CUMULATIVE %</span><span>THIS CLAIM %</span><span>CUMULATIVE $</span><span>PREVIOUS $</span><span>THIS CLAIM $</span><span>REMAINING $</span></div>{(project.contractLines || []).map((line) => { const previous = Number(claim.previousContractProgress?.[line.id] ?? claim.contractProgress?.[line.id] ?? 0); const cumulative = Number(contractProgress[line.id] ?? previous); return <div className="claim-line-row" key={line.id}><span><strong>{line.ref}</strong> {line.description}</span><span>{formatAud(line.value)}</span><span>{previous.toFixed(1)}%</span><span>{editable ? <input aria-label={`${line.description} cumulative percentage`} type="number" min="0" max="100" step="0.1" value={cumulative} onChange={(event) => setNumber(setContractProgress, contractProgress, line.id, event.target.value)} /> : `${cumulative.toFixed(1)}%`}</span><span>{(cumulative - previous).toFixed(1)}%</span><span>{formatAud(line.value * cumulative / 100)}</span><span>{formatAud(line.value * previous / 100)}</span><span>{formatAud(line.value * (cumulative - previous) / 100)}</span><span>{formatAud(Math.max(0, line.value * (1 - cumulative / 100)))}</span></div>; })}</div>
      {(progressReduced || variationProgressReduced) && <div className="form-message error-message progress-warning">A cumulative contract line or approved variation is below its previous claim. Review it; a negative adjustment will be included in the total.</div>}
      {variations.length > 0 && <><div className="line-editor-head variation-claim-heading"><div><div className="section-kicker">VARIATIONS</div><strong>Approved variations are included by default</strong></div></div><div className="claim-line-table"><div className="claim-line-row claim-line-header"><span>VARIATION</span><span>VALUE</span><span>PREVIOUS %</span><span>CUMULATIVE %</span><span>THIS CLAIM %</span><span>CUMULATIVE $</span><span>PREVIOUS $</span><span>THIS CLAIM $</span><span>REMAINING $</span></div>{variations.map((item) => { const amount = variationClaimValue(item); const previous = Number(claim.previousVariationProgress?.[item.id] ?? claim.variationProgress?.[item.id] ?? 0); const cumulative = Number(variationProgress[item.id] ?? (item.status === "approved" && claim.previousVariationProgress?.[item.id] === undefined ? 100 : previous)); const isApproved = item.status === "approved"; const isSubmittable = item.status === "submitted"; return <div className={`claim-variation-row ${isSubmittable ? "unapproved-row" : ""}`} key={item.id}><span><strong>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</strong><small>{item.description}</small></span><span>{formatAud(isApproved ? amount : item.amount)}</span>{isApproved ? <><span>{previous.toFixed(1)}%</span><span>{editable ? <input aria-label={`${item.description} cumulative percentage`} type="number" min="0" max="100" step="0.1" value={cumulative} onChange={(event) => setNumber(setVariationProgress, variationProgress, item.id, event.target.value)} /> : `${cumulative.toFixed(1)}%`}</span><span>{(cumulative - previous).toFixed(1)}%</span><span>{formatAud(amount * cumulative / 100)}</span><span>{formatAud(amount * previous / 100)}</span><span>{formatAud(amount * (cumulative - previous) / 100)}</span><span>{formatAud(Math.max(0, amount * (1 - cumulative / 100)))}</span></> : <label className="claim-unapproved-toggle"><input type="checkbox" checked={unapproved.includes(item.id)} disabled={!editable || !isSubmittable} onChange={(event) => setUnapproved((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} /><span>{isSubmittable ? "Claim this submitted VO as unapproved" : variationStatusLabels[item.status]}</span><strong>{isSubmittable ? formatAud(item.amount) : "—"}</strong></label>}</div>; })}</div></>}
      <div className="claim-inputs-row"><label>Previously certified (ex GST)<input type="number" min="0" step="0.01" disabled value={previousCertified} /></label><label>Retention released this claim<input type="number" min="0" step="0.01" disabled={!editable} value={release} onChange={(event) => setRelease(Number(event.target.value))} /></label><label>Retention override (cumulative)<input type="number" min="0" step="0.01" disabled={!editable} value={retentionOverrideAmount} onChange={(event) => setRetentionOverrideAmount(event.target.value === "" ? "" : Number(event.target.value))} placeholder="Calculated by basis" /></label><label>Override reason<input disabled={!editable || retentionOverrideAmount === ""} value={retentionOverrideReason} onChange={(event) => setRetentionOverrideReason(event.target.value)} placeholder="Required when overriding" /></label></div>
      <div className="claim-attachment-groups"><div className="section-kicker">TYPED ATTACHMENT INDEX</div><p>No files are uploaded. List names that will appear on the payment claim PDF.</p>{([ ["contract", "Contract"], ["claim", "Claim"], ["variation", "Variation"] ] as const).map(([group, label]) => <label className="claim-attachment-names" key={group}>{label} attachment names<textarea disabled={!editable} rows={2} value={attachmentGroups[group].join("\n")} onChange={(event) => setAttachmentGroups((current) => ({ ...current, [group]: event.target.value.split(/\r?\n/) }))} placeholder={`One ${label.toLowerCase()} document name per line`} /></label>)}</div>
    </section><aside className="claim-summary-panel"><div className="section-kicker">CLAIM SUMMARY · AUD EX GST</div><h3>Current calculation</h3><div className="calc-row"><span>A · Contract works</span><strong>{formatAud(calc.contractCumulative)}</strong></div><div className="calc-row"><span>B · Approved variations</span><strong>{formatAud(calc.approvedVariationsCumulative)}</strong></div><div className="calc-row"><span>D · Unapproved variations</span><strong>{formatAud(calc.unapprovedVariationsThisClaim)}</strong></div><div className="calc-row calc-total"><span>E · Gross cumulative</span><strong>{formatAud(calc.grossCumulative)}</strong></div><div className="calc-row"><span>F · Retention withheld ({project.retentionRate}%)</span><strong>−{formatAud(calc.retentionWithheld)}</strong></div><div className="calc-row"><span>G · Retention released</span><strong>{formatAud(calc.retentionReleased)}</strong></div><div className="calc-row calc-total"><span>H · Cumulative net</span><strong>{formatAud(calc.cumulativeNet)}</strong></div><div className="calc-row"><span>Less previously certified</span><strong>−{formatAud(calc.previousCertified)}</strong></div><div className="calc-highlight"><span>This claim ex GST</span><strong>{formatAud(calc.thisClaimExGst)}</strong></div><div className="calc-row"><span>GST ({project.gstRate}%)</span><strong>{formatAud(calc.gst)}</strong></div><div className="calc-grand"><span>Total claim inc GST</span><strong>{formatAud(calc.thisClaimIncGst)}</strong></div>
      {session.role === "admin" && <div className="assessment-box">
        <div className="section-kicker">ASSESSMENT</div><h3>Certified values</h3>
        <label>Contract work assessed<input type="number" min="0" step="0.01" disabled={claim.status === "draft"} value={effectiveAssessment.contractCumulative} onChange={(event) => updateAssessment("contractCumulative", Number(event.target.value))} /></label>
        <label>Approved variations assessed<input type="number" min="0" step="0.01" disabled={claim.status === "draft"} value={effectiveAssessment.variationsCumulative} onChange={(event) => updateAssessment("variationsCumulative", Number(event.target.value))} /></label>
        <label>Unapproved variations assessed (from lines)<input type="number" min="0" step="0.01" disabled value={effectiveAssessment.unapprovedVariationsCumulative || 0} /></label>
        <label>Retention withheld (cumulative)<input type="number" min="0" step="0.01" disabled={claim.status === "draft"} value={effectiveAssessment.retentionWithheld} onChange={(event) => updateAssessment("retentionWithheld", Number(event.target.value))} /></label>
        <label>Retention released (cumulative)<input type="number" min="0" step="0.01" disabled={claim.status === "draft"} value={effectiveAssessment.retentionReleased} onChange={(event) => updateAssessment("retentionReleased", Number(event.target.value))} /></label>
        <label>Builder invoice number<input disabled={claim.status === "draft"} value={builderInvoiceNumber} onChange={(event) => setBuilderInvoiceNumber(event.target.value)} /></label>
        <label>Builder invoice date<input type="date" disabled={claim.status === "draft"} value={builderInvoiceDate} onChange={(event) => setBuilderInvoiceDate(event.target.value)} /></label>
        <label>Builder vendor reference<input disabled={claim.status === "draft"} value={builderVendorReference} onChange={(event) => setBuilderVendorReference(event.target.value)} /></label>
        <label>Builder agreement number<input disabled={claim.status === "draft"} value={builderAgreementNumber} onChange={(event) => setBuilderAgreementNumber(event.target.value)} /></label>
        <label>Builder approver<input disabled={claim.status === "draft"} value={builderApproverName} onChange={(event) => setBuilderApproverName(event.target.value)} /></label>
        <label>Payment date<input type="date" disabled={claim.status === "draft"} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></label>
        <label>Amount paid (ex GST)<input type="number" min="0" step="0.01" disabled={claim.status === "draft"} value={amountPaid} onChange={(event) => setAmountPaid(Number(event.target.value))} /></label>
        <label>Reason for retention release<input disabled={claim.status === "draft"} value={assessmentReasons.retentionRelease || ""} onChange={(event) => setAssessmentReasons((current) => ({ ...current, retentionRelease: event.target.value }))} placeholder="Why was retention released?" /></label>
        <div className="assessment-progress-list"><strong>Assessed cumulative line progress and difference reasons</strong>
          {project.contractLines.map((line) => <div className="assessment-line-record" key={line.id}><label>{line.ref} · {line.description}<input type="number" min="0" max="100" step="0.1" disabled={claim.status === "draft"} value={assessmentContractProgress[line.id] ?? contractProgress[line.id] ?? 0} onChange={(event) => updateAssessedProgress("contract", line.id, Number(event.target.value))} /></label><input disabled={claim.status === "draft"} aria-label={`${line.ref} assessment reason`} value={assessmentReasons[line.id] || ""} onChange={(event) => setAssessmentReasons((current) => ({ ...current, [line.id]: event.target.value }))} placeholder="Reason for difference (optional)" /></div>)}
          {variations.map((item) => { const approved = item.status === "approved"; const selectedAsUnapproved = item.status === "submitted" && ((claim.previousUnapprovedVariationIds || []).includes(item.id) || unapproved.includes(item.id)); const value = approved ? assessmentVariationProgress[item.id] ?? variationProgress[item.id] ?? 0 : assessmentUnapprovedAmounts[item.id] ?? ((claim.previousUnapprovedVariationIds || []).includes(item.id) ? claim.previousUnapprovedVariationAmounts?.[item.id] : unapproved.includes(item.id) ? item.amount : 0) ?? 0; return <div className="assessment-line-record" key={item.id}><label>{item.projectCode}-VO-{String(item.number).padStart(3, "0")} · {item.description}<input type="number" min="0" max={approved ? 100 : undefined} step={approved ? 0.1 : 0.01} disabled={claim.status === "draft" || (!approved && !selectedAsUnapproved)} value={value} onChange={(event) => approved ? updateAssessedProgress("variation", item.id, Number(event.target.value)) : updateAssessedUnapprovedAmount(item.id, Number(event.target.value))} /></label><input disabled={claim.status === "draft"} aria-label={`${item.projectCode} VO assessment reason`} value={assessmentReasons[item.id] || ""} onChange={(event) => setAssessmentReasons((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Reason for difference (optional)" /></div>; })}
        </div>
        <div className="calc-row calc-total"><span>Certified this claim</span><strong>{formatAud(assessmentClaim + assessedGst)}</strong></div>{claim.status !== "draft" && <button className="primary-button assessment-button" onClick={() => void assess()} disabled={busy}>{busy ? "Saving…" : "Save assessment"}</button>}
      </div>}</aside></div>
    {error && <div className="form-message error-message claim-editor-error">{error}</div>}<div className="claim-editor-footer"><span><FileText size={14} /> Claim values and status are saved in Firestore.</span><div>{session.role === "admin" && claim.status !== "draft" && <button className="outline-button" disabled={busy} onClick={() => void onReopen(claim)}>Reopen claim</button>}{editable && <><button className="outline-button" disabled={busy} onClick={() => void save("draft")}>Save draft</button><button className="primary-button" disabled={busy} onClick={() => void save("submitted")}><ClipboardCheck size={14} /> Submit claim</button></>}</div></div>
  </div></div>;
}

