import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { BriefcaseBusiness, CircleHelp, FileSpreadsheet, FileText, MapPin, Plus, Search, ShieldCheck, X } from "lucide-react";
import { db } from "./firebase";
import type { AppRole } from "./auth/AuthContext";
import type { ContractLine, ProjectRecord } from "./claim-model";
import { formatAud } from "./claim-model";
import { ContractLineExcelImport } from "./ContractLineExcelImport";

type WorkspaceSession = { user: { uid: string; email: string | null }; displayName: string; role: AppRole };
type WorkspaceUser = { uid: string; displayName: string; email: string; role: AppRole; disabled: boolean };

function friendly(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "permission-denied") return "Firestore denied this project request. Confirm the signed-in account is active, its profile role is correct, and its UID is assigned to the project; then confirm the published rules match firestore.rules.";
  return error instanceof Error ? error.message : "Could not load projects.";
}

function freshLine(index: number): ContractLine {
  return { id: crypto.randomUUID(), ref: String(index).padStart(2, "0"), description: "", value: 0, notes: "" };
}

function contractTime(project: ProjectRecord) {
  if (!project.startDate || !project.finishDate) return null;
  const start = new Date(`${project.startDate}T00:00:00`);
  const finish = new Date(`${project.finishDate}T00:00:00`);
  if (Number.isNaN(start.valueOf()) || Number.isNaN(finish.valueOf()) || finish < start) return null;
  const totalDays = Math.floor((finish.valueOf() - start.valueOf()) / 86_400_000) + 1;
  const elapsed = Math.min(totalDays, Math.max(0, Math.floor((new Date().valueOf() - start.valueOf()) / 86_400_000) + 1));
  const percent = Math.round((elapsed / totalDays) * 1000) / 10;
  return { totalDays, elapsed, percent, value: (project.originalContractValue || 0) * percent / 100 };
}

export function ProjectsPage({ session, openCreate = 0, onCreateHandled }: { session: WorkspaceSession; openCreate?: number; onCreateHandled?: () => void }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ProjectRecord | null | "new">(null);
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const request = session.role === "admin"
        ? collection(db, "projects")
        : query(collection(db, "projects"), where("assignedUserIds", "array-contains", session.user.uid));
      const snapshot = await getDocs(request);
      setProjects(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)).sort((a, b) => a.name.localeCompare(b.name)));
      if (session.role === "admin") {
        const people = await getDocs(collection(db, "users"));
        setUsers(people.docs.map((item) => { const data = item.data(); return { uid: item.id, ...data, disabled: data.disabled === true } as WorkspaceUser; }).filter((person) => !person.disabled));
      }
    } catch (loadError) { setError(friendly(loadError)); }
    finally { setLoading(false); }
  }, [session.role, session.user.uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (openCreate && session.role === "admin") { setEditing("new"); onCreateHandled?.(); } }, [openCreate, session.role, onCreateHandled]);
  const filtered = useMemo(() => projects.filter((project) => `${project.name} ${project.code} ${project.clientName} ${project.contractNumber}`.toLowerCase().includes(search.toLowerCase())), [projects, search]);
  const syncRelatedAssignments = async (projectId: string, assignedUserIds: string[]) => {
    for (const collectionName of ["claims", "variations", "documents"] as const) {
      const related = await getDocs(query(collection(db, collectionName), where("projectId", "==", projectId)));
      const changed = related.docs.filter((item) => {
        const current = item.data().assignedUserIds;
        return !Array.isArray(current)
          || current.length !== assignedUserIds.length
          || current.some((uid) => !assignedUserIds.includes(uid));
      });
      for (let offset = 0; offset < changed.length; offset += 450) {
        const batch = writeBatch(db);
        changed.slice(offset, offset + 450).forEach((item) => batch.update(item.ref, { assignedUserIds }));
        await batch.commit();
      }
    }
  };
  const handleSave = async (values: Omit<ProjectRecord, "id">) => {
    const assignedUserIds = [...new Set(values.assignedUserIds)];
    if (editing === "new") {
      await addDoc(collection(db, "projects"), { ...values, assignedUserIds, active: true, lastClaimNumber: 0, lastVariationNumber: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      setNotice(`${values.name} was added. You can start its first progress claim now.`);
    } else if (editing) {
      const previous = editing.assignedUserIds || [];
      const assignmentsChanged = previous.length !== assignedUserIds.length || previous.some((uid) => !assignedUserIds.includes(uid));
      if (assignmentsChanged) await syncRelatedAssignments(editing.id, assignedUserIds);
      await updateDoc(doc(db, "projects", editing.id), { ...values, assignedUserIds, updatedAt: serverTimestamp() });
      setNotice(`${values.name} was updated.`);
    }
    setEditing(null); await refresh();
  };
  return <div className="content-wrap workspace-page">
    <div className="welcome-row workspace-heading"><div><div className="eyebrow">WORKSPACE <span className="eyebrow-dot" /> PROJECT REGISTER</div><h1>Projects<span className="wave">.</span></h1><p className="lede">Contract values and work breakdowns used by every progress claim.</p></div>{session.role === "admin" && <button className="primary-button" onClick={() => setEditing("new")}><Plus size={16} /> Add project</button>}</div>
    <div className="workspace-toolbar"><div className="workspace-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects, clients or contract numbers" /></div><div className="workspace-count">{filtered.length} {filtered.length === 1 ? "project" : "projects"}</div></div>
    {notice && <div className="workspace-notice"><ShieldCheck size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {error && <div className="form-message error-message">{error}</div>}
    {loading ? <section className="panel workspace-loading"><div className="spinner spinner-small" /> Loading projects…</section> : filtered.length === 0 ? <section className="panel workspace-empty"><div className="workspace-empty-icon"><BriefcaseBusiness size={19} /></div><div className="section-kicker">PROJECT REGISTER</div><h2>{projects.length ? "No matching projects" : "No projects set up yet"}</h2><p>{session.role === "admin" ? "Add the first project, contract value and work lines. Claims will use these values automatically." : "Ask your administrator to assign a project to your account."}</p>{session.role === "admin" && <button className="primary-button" onClick={() => setEditing("new")}><Plus size={15} /> Add the first project</button>}</section> : <div className="project-grid">{filtered.map((project) => { const time = contractTime(project); return <article className="panel project-card" key={project.id}><div className="project-card-top"><div className="project-card-icon"><BriefcaseBusiness size={17} /></div><span className="project-code">{project.code || project.contractNumber || "PROJECT"}</span>{session.role === "admin" && <button className="text-link" onClick={() => setEditing(project)}>Edit</button>}</div><h2>{project.name}</h2><p className="project-client">{project.clientName || "Client not set"}{project.packageName ? ` · ${project.packageName}` : ""}</p><div className="project-meta"><span><MapPin size={13} />{project.address || "Address not set"}</span><span><FileText size={13} />{project.contractLines?.length || 0} contract lines</span></div><div className="project-value-row"><span>Original contract value</span><strong>{formatAud(project.originalContractValue || 0)}</strong></div>{time && <div className="project-time-box"><div><span>Time elapsed</span><strong>{time.percent}%</strong></div><span>{time.elapsed} of {time.totalDays} calendar days · time based value {formatAud(time.value)}</span></div>}<div className="project-card-foot"><span>{project.contractNumber ? `Contract ${project.contractNumber}` : "No contract number"}</span><span>{project.retentionRate || 0}% retention · {project.gstRate ?? 10}% GST</span></div></article>; })}</div>}
    <div className="workspace-help"><CircleHelp size={15} /><span>Project values are stored in Firestore. Contract lines are used to calculate cumulative work and the amount claimed this period.</span></div>
    {editing && <ProjectModal initial={editing === "new" ? undefined : editing} users={users} currentUser={session.user.uid} onClose={() => setEditing(null)} onSave={handleSave} />}
  </div>;
}

function ProjectModal({ initial, users, currentUser, onClose, onSave }: { initial?: ProjectRecord; users: WorkspaceUser[]; currentUser: string; onClose: () => void; onSave: (values: Omit<ProjectRecord, "id">) => Promise<void> }) {
  const [name, setName] = useState(initial?.name || "");
  const [code, setCode] = useState(initial?.code || "");
  const [contractNumber, setContractNumber] = useState(initial?.contractNumber || "");
  const [clientName, setClientName] = useState(initial?.clientName || "");
  const [clientAbn, setClientAbn] = useState(initial?.clientAbn || "");
  const [clientAddress, setClientAddress] = useState(initial?.clientAddress || "");
  const [clientContact, setClientContact] = useState(initial?.clientContact || "");
  const [clientEmail, setClientEmail] = useState(initial?.clientEmail || "");
  const [clientPhone, setClientPhone] = useState(initial?.clientPhone || "");
  const [claimantAddress, setClaimantAddress] = useState(initial?.claimantAddress || "");
  const [claimantContact, setClaimantContact] = useState(initial?.claimantContact || "");
  const [claimantEmail, setClaimantEmail] = useState(initial?.claimantEmail || "");
  const [claimantPhone, setClaimantPhone] = useState(initial?.claimantPhone || "");
  const [packageName, setPackageName] = useState(initial?.packageName || "");
  const [address, setAddress] = useState(initial?.address || "");
  const [gstRate, setGstRate] = useState(initial?.gstRate ?? 10);
  const [retentionRate, setRetentionRate] = useState(initial?.retentionRate ?? 5);
  const [retentionBasis, setRetentionBasis] = useState<ProjectRecord["retentionBasis"]>(initial?.retentionBasis || (initial ? "revisedContractValue" : "contractValue"));
  const [openingNextClaimNumber, setOpeningNextClaimNumber] = useState(initial?.openingNextClaimNumber ? String(initial.openingNextClaimNumber) : initial ? "" : "1");
  const [openingPreviousCertifiedAmount, setOpeningPreviousCertifiedAmount] = useState(initial?.openingPreviousCertifiedAmount ?? 0);
  const [openingRetentionWithheld, setOpeningRetentionWithheld] = useState(initial?.openingRetentionWithheld ?? 0);
  const [openingRetentionReleased, setOpeningRetentionReleased] = useState(initial?.openingRetentionReleased ?? 0);
  const [originalValue, setOriginalValue] = useState(initial?.originalContractValue ?? initial?.contractLines?.reduce((sum, line) => sum + line.value, 0) ?? 0);
  const [startDate, setStartDate] = useState(initial?.startDate || "");
  const [finishDate, setFinishDate] = useState(initial?.finishDate || "");
  const [assigned, setAssigned] = useState<string[]>(initial?.assignedUserIds || [currentUser]);
  const [lines, setLines] = useState<ContractLine[]>(initial?.contractLines?.length ? initial.contractLines : [freshLine(1)]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const total = lines.reduce((sum, line) => sum + (Number(line.value) || 0), 0);
  const setLine = (id: string, patch: Partial<ContractLine>) => setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError("");
    const validLines = lines.filter((line) => line.description.trim() || line.value > 0).map((line, i) => ({ ...line, ref: line.ref || String(i + 1).padStart(2, "0"), description: line.description.trim(), value: Number(line.value) || 0, notes: line.notes.trim() }));
    if (!validLines.length) { setError("Add at least one contract line before saving."); return; }
    if (!assigned.length) { setError("Assign this project to at least one active account."); return; }
    setBusy(true);
    try { await onSave({ name: name.trim(), code: code.trim(), contractNumber: contractNumber.trim(), clientName: clientName.trim(), clientAbn: clientAbn.trim(), clientAddress: clientAddress.trim(), clientContact: clientContact.trim(), clientEmail: clientEmail.trim(), clientPhone: clientPhone.trim(), claimantAddress: claimantAddress.trim(), claimantContact: claimantContact.trim(), claimantEmail: claimantEmail.trim(), claimantPhone: claimantPhone.trim(), packageName: packageName.trim(), address: address.trim(), originalContractValue: Number(originalValue) || 0, gstRate: Number(gstRate) || 0, retentionRate: Number(retentionRate) || 0, retentionBasis, openingNextClaimNumber: openingNextClaimNumber ? Math.max(1, Number(openingNextClaimNumber)) : undefined, openingPreviousCertifiedAmount: Number(openingPreviousCertifiedAmount) || 0, openingRetentionWithheld: Number(openingRetentionWithheld) || 0, openingRetentionReleased: Number(openingRetentionReleased) || 0, startDate, finishDate, assignedUserIds: assigned, contractLines: validLines, lastClaimNumber: initial?.lastClaimNumber || 0, lastVariationNumber: initial?.lastVariationNumber || 0, active: true }); }
    catch (saveError) { setError(friendly(saveError)); }
    finally { setBusy(false); }
  };
  return (
    <>
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal-card project-modal">
        <div className="modal-header project-modal-header">
          <div><div className="section-kicker">PROJECT SETUP</div><h2>{initial ? "Edit project" : "Add a project"}</h2><p>Set the project, contract values and PDF contacts. You can add as many work lines as needed.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="project-steps"><span><b>01</b> Project</span><span><b>02</b> Contract</span><span><b>03</b> Claim PDF</span><span><b>04</b> Work lines</span></div>
        <form className="modal-form workspace-form project-modal-form" onSubmit={submit}>
          <section className="project-form-section">
            <div className="project-section-heading"><span>01</span><div><h3>Project details</h3><p>Identify the job and the builder or respondent.</p></div></div>
            <div className="form-grid"><label>Project name<input required maxLength={140} value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" /></label><label>Project code<input value={code} onChange={(event) => setCode(event.target.value)} placeholder="PW-001" /></label><label>Contract / order number<input value={contractNumber} onChange={(event) => setContractNumber(event.target.value)} /></label><label>Respondent / builder<input value={clientName} onChange={(event) => setClientName(event.target.value)} /></label><label>Package / subcontract<input value={packageName} onChange={(event) => setPackageName(event.target.value)} /></label><label>Site address<input value={address} onChange={(event) => setAddress(event.target.value)} /></label></div>
          </section>
          <section className="project-form-section">
            <div className="project-section-heading"><span>02</span><div><h3>Contract and claim settings</h3><p>These values drive retention, GST and the contract time calculator.</p></div></div>
            <div className="form-grid"><label>Original contract value <small>Excluding GST</small><input type="number" min="0" step="0.01" value={originalValue} onChange={(event) => setOriginalValue(Number(event.target.value))} /></label><label>GST rate<input type="number" min="0" max="100" step="0.01" value={gstRate} onChange={(event) => setGstRate(Number(event.target.value))} /></label><label>Contract start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label><label>Contract finish date<input type="date" value={finishDate} onChange={(event) => setFinishDate(event.target.value)} /></label><label>Retention rate<input type="number" min="0" max="100" step="0.01" value={retentionRate} onChange={(event) => setRetentionRate(Number(event.target.value))} /></label><label>Retention basis<select value={retentionBasis} onChange={(event) => setRetentionBasis(event.target.value as ProjectRecord["retentionBasis"])}><option value="contractValue">Contract value + full claimed or approved variations</option><option value="revisedContractValue">Claimed work and variations</option><option value="workCompleted">Completed work only</option></select></label></div>
          </section>
          <section className="project-form-section">
            <div className="project-section-heading"><span>03</span><div><h3>Payment claim contacts</h3><p>These details print on the claim PDF. The company name and ABN are already set to Precise Way Engineering.</p></div></div>
            <div className="project-party-grid">
              <div className="project-party-card"><div className="project-party-heading"><strong>Respondent / builder</strong><span>Who receives the claim</span></div><div className="form-grid"><label>ABN<input value={clientAbn} onChange={(event) => setClientAbn(event.target.value)} /></label><label>Business address<input value={clientAddress} onChange={(event) => setClientAddress(event.target.value)} /></label><label>Representative<input value={clientContact} onChange={(event) => setClientContact(event.target.value)} /></label><label>Email<input type="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} /></label><label>Phone<input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} /></label></div></div>
              <div className="project-party-card"><div className="project-party-heading"><strong>Claimant / Precise Way</strong><span>Printed as the claimant</span></div><div className="form-grid"><label>Business address<input value={claimantAddress} onChange={(event) => setClaimantAddress(event.target.value)} /></label><label>Representative<input value={claimantContact} onChange={(event) => setClaimantContact(event.target.value)} /></label><label>Email<input type="email" value={claimantEmail} onChange={(event) => setClaimantEmail(event.target.value)} /></label><label>Phone<input value={claimantPhone} onChange={(event) => setClaimantPhone(event.target.value)} /></label></div></div>
            </div>
          </section>
          <section className="project-form-section">
            <div className="project-section-heading"><span>04</span><div><h3>Contract work breakdown</h3><p>Each line appears in claim calculations and the generated PDF.</p></div><strong className="project-section-total">{formatAud(total)}</strong></div>
            <div className="line-editor-head project-line-head"><div><div className="section-kicker">{lines.length} WORK {lines.length === 1 ? "LINE" : "LINES"}</div><strong>Line total {formatAud(total)}</strong></div><div className="project-line-actions"><button type="button" className="outline-button" onClick={() => setImportOpen(true)}><FileSpreadsheet size={14} /> Import Excel</button><button type="button" className="outline-button" onClick={() => setLines((current) => [...current, freshLine(current.length + 1)])}><Plus size={14} /> Add work line</button></div></div>
            <div className="contract-line-list">{lines.map((line, index) => <div className="contract-line-edit project-opening-line" key={line.id}><span className="line-ref">{line.ref || String(index + 1).padStart(2, "0")}</span><input aria-label={`Contract line ${index + 1} description`} placeholder="Work item or contract value element" value={line.description} onChange={(event) => setLine(line.id, { description: event.target.value })} /><input aria-label={`Contract line ${index + 1} value`} className="line-value-input" type="number" min="0" step="0.01" value={line.value || ""} onChange={(event) => setLine(line.id, { value: Number(event.target.value) })} placeholder="Value ex GST" /><label className="opening-percent-field">Opening %<input aria-label={`Contract line ${index + 1} opening cumulative percentage`} type="number" min="0" max="100" step="0.1" value={line.openingPercent ?? 0} onChange={(event) => setLine(line.id, { openingPercent: Math.min(100, Math.max(0, Number(event.target.value) || 0)) })} /></label><button type="button" className="icon-button" aria-label={`Remove contract line ${index + 1}`} disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}><X size={15} /></button></div>)}</div>
            <p className="field-hint">Add 30 or more lines if needed. The app warns when this total differs from the original contract value.</p>
          </section>
          <section className="project-form-section">
            <div className="project-section-heading"><span>05</span><div><h3>Opening balances</h3><p>Enter the cutover values when this project already has claims or variations outside the app.</p></div></div>
            <div className="form-grid"><label>Next claim number<input type="number" min="1" step="1" value={openingNextClaimNumber} onChange={(event) => setOpeningNextClaimNumber(event.target.value)} /></label><label>Previously certified (ex GST)<input type="number" min="0" step="0.01" value={openingPreviousCertifiedAmount} onChange={(event) => setOpeningPreviousCertifiedAmount(Number(event.target.value))} /></label><label>Retention withheld to date<input type="number" min="0" step="0.01" value={openingRetentionWithheld} onChange={(event) => setOpeningRetentionWithheld(Number(event.target.value))} /></label><label>Retention released to date<input type="number" min="0" step="0.01" value={openingRetentionReleased} onChange={(event) => setOpeningRetentionReleased(Number(event.target.value))} /></label></div>
            <p className="field-hint">Opening cumulative percentages are entered on each contract line above. Set a variation’s opening percentage in the variation register.</p>
          </section>
          <section className="project-form-section project-access-section">
            <div className="project-section-heading"><span>06</span><div><h3>Project access</h3><p>Choose which accounts can open this project and its claims.</p></div></div>
            <div className="assignment-list">{users.map((user) => <label key={user.uid}><input type="checkbox" checked={assigned.includes(user.uid)} onChange={(event) => setAssigned((current) => event.target.checked ? [...current, user.uid] : current.filter((uid) => uid !== user.uid))} /><span><strong>{user.displayName || user.email}</strong><small>{user.email}{user.role === "admin" ? " · Admin" : ""}</small></span></label>)}</div>
          </section>
          {Math.abs(Number(originalValue || 0) - total) > 0.01 && <div className="form-message error-message">Contract line total ({formatAud(total)}) differs from the original contract value ({formatAud(Number(originalValue) || 0)}). Check both figures.</div>}
          {error && <div className="form-message error-message">{error}</div>}
          <div className="modal-actions project-modal-actions"><span className="modal-total">Contract lines <strong>{formatAud(total)}</strong></span><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : initial ? "Save project" : "Create project"}</button></div></div>
        </form>
      </div>
    </div>
    {importOpen && <ContractLineExcelImport existing={lines} onClose={() => setImportOpen(false)} onImport={(imported, mode) => { setLines(current => mode === "replace" ? imported : [...current, ...imported]); setImportOpen(false); setError(""); }} />}
    </>
  );
}

