import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  BarChart3, LayoutGrid, Building2, Wallet, House, CircleCheck, ContactRound, DollarSign, Info,
  Activity, ArrowRight, BriefcaseBusiness,
  Check, ChevronDown, CircleHelp, ClipboardCheck, FileText, FolderKanban,
  KeyRound, LockKeyhole, Mail, MoreHorizontal, Plus, Search, Settings,
  ShieldCheck, SlidersHorizontal, UserRound, Users, X,
} from "lucide-react";
import {
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, type Timestamp,
} from "firebase/firestore";
import { auth, db, getAccountProvisioningAuth } from "./firebase";
import { useAuth, type AppRole } from "./auth/AuthContext";
import { ClaimsPage } from "./ClaimsPages";
import { VariationsPage } from "./VariationsPage";
import { ProjectsPage } from "./ProjectsPage";
import { DocumentsPage } from "./DocumentsPage";
import { calculateAssessment, calculateClaim, formatAud, type ClaimRecord, type ProjectRecord, type VariationRecord } from "./claim-model";

type ManagedUser = {
  uid: string;
  email: string;
  displayName: string;
  role: AppRole;
  disabled: boolean;
  createdAt?: Timestamp | string | null;
};

type Section = "overview" | "people" | "projects" | "portfolio" | "claims" | "todos" | "variations" | "documents" | "reports" | "directory" | "payments" | "settings";

const phaseNav = [
  { id: "overview" as const, label: "Overview", icon: Activity },
  { id: "people" as const, label: "People & access", icon: Users },
];
const nextNav = [
  { id: "portfolio" as const, label: "Project portfolio", icon: LayoutGrid },
  { id: "projects" as const, label: "Projects", icon: FolderKanban },
  { id: "claims" as const, label: "Progress claims", icon: ClipboardCheck },
  { id: "todos" as const, label: "To-do’s", icon: CircleCheck },
  { id: "variations" as const, label: "Variations", icon: SlidersHorizontal },
  { id: "documents" as const, label: "Documents", icon: FileText },
  { id: "reports" as const, label: "Reports", icon: BarChart3 },
  { id: "directory" as const, label: "Counterparties", icon: Building2 },
  { id: "payments" as const, label: "Payments", icon: Wallet },
];

function friendlyError(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  const messages: Record<string, string> = {
    "auth/invalid-credential": "That email or password doesn’t look right.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/too-many-requests": "Too many attempts. Wait a moment, then try again.",
    "auth/network-request-failed": "Firebase couldn’t be reached. Check your connection.",
    "auth/user-disabled": "This account has been disabled. Contact your administrator.",
    "auth/email-already-in-use": "An account with that email already exists.",
    "auth/weak-password": "Use a password with at least 8 characters.",
    "auth/operation-not-allowed": "Enable Email/Password under Firebase Authentication sign-in providers.",
  };
  if (messages[code]) return messages[code];
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  if (/auth.*not enabled|operation-not-allowed/i.test(message)) return "Email and password sign-in is not enabled in Firebase Authentication yet.";
  return message;
}

function dateLabel(value?: Timestamp | string | null) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value.toDate();
  if (Number.isNaN(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("en-AU", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function dateMillis(value?: Timestamp | string | null) {
  if (!value) return 0;
  return typeof value === "string" ? Date.parse(value) || 0 : value.toMillis();
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "PW";
}

function todayLabel() {
  return new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toUpperCase();
}

export function App() {
  const { loading, session, error: sessionError } = useAuth();
  const [section, setSection] = useState<Section>("portfolio");
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [projectCrumb, setProjectCrumb] = useState<ProjectRecord | null>(null);
  const [contractCrumb, setContractCrumb] = useState(false);
  const [portfolioKey, setPortfolioKey] = useState(0);
  useEffect(() => { if (section !== "portfolio") setProjectCrumb(null); }, [section]);
  const goPortfolio = () => { setSection("portfolio"); setProjectCrumb(null); setPortfolioKey((key) => key + 1); setMenuOpen(false); };
  const [createIntent, setCreateIntent] = useState<{ section: "projects" | "claims" | "variations"; nonce: number } | null>(null);
  const [createNonce, setCreateNonce] = useState(0);
  const openCreate = (target: "projects" | "claims" | "variations") => { const nonce = createNonce + 1; setCreateNonce(nonce); setCreateIntent({ section: target, nonce }); setSection(target); };

  if (loading) return <div className="boot-screen"><img className="brand-logo boot-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /><div className="spinner" /><span>Opening your workspace…</span></div>;
  if (!session) return <AuthScreen initialMessage={sessionError} />;

  return (
    <div className="app-frame reference-shell">
      <header className={`reference-header ${menuOpen ? "reference-menu-open" : ""}`}>
        <div className="reference-header-inner">
          <button className="reference-mark" aria-label="My projects" onClick={goPortfolio}><svg width="38" height="32" viewBox="0 0 38 32" aria-hidden="true"><path fill="currentColor" d="M1 1l18 15L1 31v-9l8-6-8-6zm16 0l20 15-20 15v-9l9-6-9-6z" /></svg></button>
          <nav className="reference-nav" aria-label="Main navigation">
            {([{ id: "portfolio", label: "My projects", icon: House }, { id: "claims", label: "Claims", icon: CircleCheck }, { id: "todos", label: "To-do’s", icon: ClipboardCheck }, { id: "reports", label: "Reports", icon: BarChart3 }, { id: "directory", label: "Counterparties", icon: ContactRound }, { id: "payments", label: "Payments", icon: DollarSign }] as const).map(({ id, label, icon: Icon }) =>
              <button key={id} className={section === id ? "current" : ""} title={label} aria-label={label} onClick={() => { if (id === "portfolio") goPortfolio(); else { setSection(id); setMenuOpen(false); } }}><Icon size={21} strokeWidth={2.2} /></button>)}
          </nav>
          <div className="reference-header-spacer" />
          <button className="reference-header-icon" title="Help" aria-label="Help" onClick={() => setHelpOpen(true)}><CircleHelp size={20} /></button>
          <button className="reference-header-icon" title="Workspace information" aria-label="Workspace information" onClick={() => setHelpOpen(true)}><Info size={20} /></button>
          {session.role === "admin" && <button className="reference-header-icon" title="Settings" aria-label="Settings" onClick={() => { setSection("settings"); setMenuOpen(false); }}><Settings size={20} /></button>}
          <div className="reference-account">
            <button className="reference-account-button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span className="reference-avatar">{initials(session.displayName)}</span><strong>Hello, {session.displayName.split(" ")[0]}</strong><ChevronDown size={17} /></button>
            {menuOpen && <div className="reference-menu">
              {[...phaseNav, ...nextNav].filter((item) => item.id !== "people" || session.role === "admin").map((item) => <NavItem key={item.id} {...item} active={section === item.id} onClick={() => { setSection(item.id); setMenuOpen(false); }} />)}
              {session.role === "admin" && <NavItem id="settings" label="Settings" icon={Settings} active={section === "settings"} onClick={() => { setSection("settings"); setMenuOpen(false); }} />}
              <button className="reference-signout" onClick={() => void signOutNow()}>Sign out</button>
            </div>}
          </div>
        </div>
      </header>
      <div className="reference-crumb"><div><button onClick={goPortfolio}>My Projects</button>{section === "portfolio" ? projectCrumb && <><span>›</span><strong>{projectCrumb.name}</strong><span>›</span><strong>{contractCrumb ? projectCrumb.packageName || "Contract" : "All Contracts"}</strong></> : <><span>›</span><strong>{sectionTitle(section)}</strong></>}</div></div>
      <main className="main-area">
        {helpOpen && <div className="business-modal-backdrop"><section className="business-modal"><div className="compliance-heading"><strong>Workspace help</strong><button className="business-icon" onClick={() => setHelpOpen(false)} aria-label="Close help"><X size={17} /></button></div><p>Open My Projects to browse contracts and claims. Use the top navigation for reports, counterparties and payments. The account menu contains the project and variation registers.</p></section></div>}
        {section === "overview" && <Overview session={session} onPeople={() => setSection("people")} onCreate={openCreate} />}
        {section === "people" && session.role === "admin" && <PeoplePage session={session} />}
        {section === "people" && session.role !== "admin" && <Overview session={session} onPeople={() => setSection("overview")} onCreate={openCreate} />}
        {section === "projects" && <ProjectsPage session={session} openCreate={createIntent?.section === "projects" ? createIntent.nonce : 0} onCreateHandled={() => setCreateIntent(null)} />}
        {section === "claims" && <ClaimsPage session={session} openCreate={createIntent?.section === "claims" ? createIntent.nonce : 0} onCreateHandled={() => setCreateIntent(null)} />}
        {section === "todos" && <ClaimsPage session={session} view="todos" onOpenVariations={() => setSection("variations")} onOpenDocuments={() => setSection("documents")} />}
        {section === "portfolio" && <ClaimsPage key={portfolioKey} session={session} view="portfolio" onProjectChange={setProjectCrumb} onContractChange={setContractCrumb} onAddProject={() => openCreate("projects")} />}
        {section === "reports" && <ClaimsPage session={session} view="reports" />}
        {section === "directory" && <ClaimsPage session={session} view="directory" />}
        {section === "payments" && <ClaimsPage session={session} view="payments" />}
        {section === "variations" && <VariationsPage session={session} openCreate={createIntent?.section === "variations" ? createIntent.nonce : 0} onCreateHandled={() => setCreateIntent(null)} />}
        {section === "documents" && <DocumentsPage session={session} />}
        {section === "settings" && session.role === "admin" && <SettingsPage />}
      </main>
    </div>
  );
}

async function signOutNow() { await signOut(auth); }

function NavItem({ label, icon: Icon, active, disabled, sub, onClick }: { id: string; label: string; icon: typeof Activity; active: boolean; disabled?: boolean; sub?: boolean; onClick: () => void }) {
  return <button className={`nav-item ${active ? "active" : ""} ${disabled ? "disabled" : ""} ${sub ? "nav-sub" : ""}`} onClick={onClick} disabled={disabled}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{disabled && <span className="soon-tag">Soon</span>}</button>;
}

function sectionTitle(section: Section) {
  return ({ overview: "Overview", people: "People & access", projects: "Projects", portfolio: "Project portfolio", claims: "Progress claims", todos: "To-do’s", variations: "Variations", documents: "Documents", reports: "Reports", directory: "Counterparties", payments: "Payments", settings: "Settings" })[section];
}

function Overview({ session, onPeople, onCreate }: { session: { user: { uid: string }; role: AppRole; displayName: string }; onPeople: () => void; onCreate: (target: "projects" | "claims" | "variations") => void }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [variations, setVariations] = useState<VariationRecord[]>([]);
  const [teamCount, setTeamCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const scoped = (name: string) => session.role === "admin" ? collection(db, name) : query(collection(db, name), where("assignedUserIds", "array-contains", session.user.uid));
    Promise.all([getDocs(scoped("projects")), getDocs(scoped("claims")), getDocs(scoped("variations")), session.role === "admin" ? getDocs(collection(db, "users")) : Promise.resolve(null)])
      .then(([projectSnapshot, claimSnapshot, variationSnapshot, peopleSnapshot]) => {
        if (!alive) return;
        setProjects(projectSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ProjectRecord)).filter((item) => item.active !== false));
        setClaims(claimSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ClaimRecord)));
        setVariations(variationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() } as VariationRecord)));
        if (peopleSnapshot) setTeamCount(peopleSnapshot.size);
      }).catch((loadError) => { if (alive) setError(friendlyError(loadError)); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [session.role, session.user.uid]);
  const projectFor = (claim: ClaimRecord) => projects.find((project) => project.id === claim.projectId);
  const claimVariations = (claim: ClaimRecord) => variations.filter((item) => item.projectId === claim.projectId);
  const claimed = claims.filter((claim) => claim.status !== "draft").reduce((sum, claim) => { const project = projectFor(claim); return sum + (project ? calculateClaim(project, claim, claimVariations(claim)).thisClaimExGst : 0); }, 0);
  const approved = claims.filter((claim) => claim.status === "assessed").reduce((sum, claim) => { const project = projectFor(claim); return sum + (project ? calculateAssessment(project, claim).thisPayment : 0); }, 0);
  const paid = claims.filter((claim) => claim.status === "assessed").reduce((sum, claim) => sum + Number(claim.amountPaid || 0), 0);
  const outstanding = Math.max(0, approved - paid);
  const retentionHeld = projects.reduce((sum, project) => {
    const latest = claims.filter((item) => item.projectId === project.id && item.status !== "draft").sort((a, b) => b.claimNumber - a.claimNumber)[0];
    if (!latest) return sum;
    if (latest.status === "assessed" && latest.assessment) return sum + Math.max(0, Number(latest.assessment.retentionWithheld || 0) - Number(latest.assessment.retentionReleased || 0));
    const calculation = calculateClaim(project, latest, variations.filter((item) => item.projectId === project.id));
    return sum + Math.max(0, calculation.retentionWithheld - calculation.retentionReleased);
  }, 0);
  const recent = [...claims].sort((a, b) => b.claimNumber - a.claimNumber).slice(0, 5);
  const today = new Date();
  const overdue = variations.filter((item) => item.status === "submitted" && item.submittedDate && (today.valueOf() - new Date(`${item.submittedDate}T00:00:00`).valueOf()) / 86400000 >= 21);
  const firstName = session.displayName.trim().split(/\s+/)[0] || "there";
  const projectProgress = (project: ProjectRecord) => {
    const latest = claims.filter((item) => item.projectId === project.id && item.status !== "draft").sort((a, b) => b.claimNumber - a.claimNumber)[0];
    const projectVos = variations.filter((item) => item.projectId === project.id);
    const base = Number(project.originalContractValue || 0) + projectVos.filter((item) => item.status === "approved").reduce((sum, item) => sum + Number(item.approvedAmount ?? item.amount ?? 0), 0);
    if (!latest || !base) return { percent: 0, label: "No submitted claims" };
    const value = latest.status === "assessed" && latest.assessment ? Number(latest.assessment.contractCumulative || 0) + Number(latest.assessment.variationsCumulative || 0) : calculateClaim(project, latest, projectVos).contractCumulative + calculateClaim(project, latest, projectVos).approvedVariationsCumulative;
    return { percent: Math.min(100, Math.max(0, value / base * 100)), label: `${Math.min(100, Math.max(0, value / base * 100)).toFixed(0)}% claimed` };
  };
  const statusCounts = ["draft", "submitted", "assessed"].map((status) => ({ status, count: claims.filter((claim) => claim.status === status).length }));
  return <div className="content-wrap overview-dashboard">
    <div className="welcome-row"><div><div className="eyebrow">{todayLabel()} <span className="eyebrow-dot" /> YOUR WORKSPACE</div><h1>Good afternoon, {firstName}<span className="wave">.</span></h1><p className="lede">Your projects, claims, payments and retention at a glance.</p></div><div className="dashboard-quick-actions">{session.role === "admin" && <button className="primary-button" onClick={() => onCreate("projects")}><Plus size={15} /> New project</button>}<button className="outline-button" disabled={!projects.length} title={!projects.length ? "No assigned project is available" : "Start a new claim"} onClick={() => onCreate("claims")}><Plus size={15} /> New claim</button><button className="outline-button" disabled={!projects.length} title={!projects.length ? "No assigned project is available" : "Create a variation"} onClick={() => onCreate("variations")}><Plus size={15} /> New variation</button></div></div>
    {error && <div className="form-message error-message">{error}</div>}
    <section className="metrics-grid dashboard-metrics" aria-label="Live claim totals"><Metric title="Total claimed · ex GST" value={formatAud(claimed)} icon={<FileText size={17} />} tone="green" /> <Metric title="Approved · ex GST" value={formatAud(approved)} icon={<ClipboardCheck size={17} />} tone="blue" /><Metric title="Paid · ex GST" value={formatAud(paid)} icon={<Check size={17} />} tone="gold" /><Metric title="Outstanding · ex GST" value={formatAud(outstanding)} icon={<Activity size={17} />} tone="lilac" /><Metric title="Retention held" value={formatAud(retentionHeld)} icon={<ShieldCheck size={17} />} tone="green" /></section>
    <section className="dashboard-grid"><article className="panel dashboard-panel"><div className="panel-heading"><div><div className="section-kicker">CLAIMS</div><h2>Claims by status</h2></div><span className="dashboard-total">{claims.length} total</span></div>{loading ? <div className="dashboard-empty">Loading claim data…</div> : claims.length ? <div className="dashboard-status-list">{statusCounts.map(({ status, count }) => <div key={status}><span className={`status-dot status-dot-${status}`} /><strong>{status}</strong><div className="dashboard-status-track"><i style={{ width: `${claims.length ? count / claims.length * 100 : 0}%` }} /></div><b>{count}</b></div>)}</div> : <div className="dashboard-empty">No claims yet. Start a claim from one of your projects.</div>}</article>
      <article className="panel dashboard-panel"><div className="panel-heading"><div><div className="section-kicker">VARIATIONS</div><h2>Pending 21+ days</h2></div><span className={overdue.length ? "dashboard-alert-count" : "dashboard-total"}>{overdue.length}</span></div>{overdue.length ? <div className="dashboard-overdue-list">{overdue.slice(0, 4).map((item) => <div key={item.id}><strong>{item.projectCode}-VO-{String(item.number).padStart(3, "0")}</strong><span>{item.description}</span><b>{Math.floor((today.valueOf() - new Date(`${item.submittedDate}T00:00:00`).valueOf()) / 86400000)} days</b></div>)}</div> : <div className="dashboard-empty">No submitted variations are 21 days overdue.</div>}</article></section>
    <section className="dashboard-grid"><article className="panel dashboard-panel"><div className="panel-heading"><div><div className="section-kicker">RECENT ACTIVITY</div><h2>Recent claims</h2></div></div>{recent.length ? <div className="dashboard-recent-list">{recent.map((claim) => { const project = projectFor(claim); const amount = !project ? 0 : claim.status === "assessed" ? calculateAssessment(project, claim).thisPayment : calculateClaim(project, claim, claimVariations(claim)).thisClaimExGst; return <div key={claim.id}><span className="recent-claim-mark"><FileText size={14} /></span><div><strong>PC-{String(claim.claimNumber).padStart(3, "0")} · {claim.projectName}</strong><small>{claim.periodEnd || "Date not set"} · {claim.status}</small></div><b>{formatAud(amount)}</b></div>; })}</div> : <div className="dashboard-empty">No recent claims. New claims will appear here.</div>}</article>
      <article className="panel dashboard-panel"><div className="panel-heading"><div><div className="section-kicker">PROJECT DELIVERY</div><h2>Project progress</h2></div><span className="dashboard-total">{projects.length}</span></div>{projects.length ? <div className="dashboard-project-list">{projects.slice(0, 6).map((project) => { const progress = projectProgress(project); return <div key={project.id}><div><strong>{project.name}</strong><span>{progress.label}</span></div><div className="dashboard-project-track"><i style={{ width: `${progress.percent}%` }} /></div><b>{progress.percent.toFixed(0)}%</b></div>; })}</div> : <div className="dashboard-empty">No projects have been assigned to this account yet.</div>}</article></section>
    {session.role === "admin" && <div className="dashboard-admin-footer"><span><Users size={14} /> {teamCount === null ? "Team access" : `${teamCount} accounts`} · role-based project access</span><button className="text-link" onClick={onPeople}>Manage people <ArrowRight size={13} /></button></div>}
  </div>;
}

function Metric({ title, value, icon, tone }: { title: string; value: string; icon: ReactNode; tone: string }) { return <article className="metric-card"><div className="metric-top"><span>{title}</span><div className={`metric-icon ${tone}-icon`}>{icon}</div></div><div className="metric-value dashboard-value">{value}</div><div className="metric-foot"><span className="metric-note">Live Firestore data</span></div></article>; }

function AuthScreen({ initialMessage }: { initialMessage: string | null }) {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialMessage || "");
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (initialMessage) {
      setMessage(initialMessage);
      setSuccess(false);
    }
  }, [initialMessage]);
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(""); setSuccess(false);
    try {
      if (mode === "reset") {
        await sendPasswordResetEmail(auth, email.trim(), { url: window.location.origin, handleCodeInApp: false });
        setSuccess(true); setMessage("If this account exists, a password reset link is on its way.");
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (error) { setMessage(friendlyError(error)); }
    finally { setBusy(false); }
  };
  return <div className="auth-screen"><div className="auth-brand"><img className="brand-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></div><div className="auth-art"><div className="art-grid" /><div className="auth-art-copy"><div className="section-kicker">PROGRESS CLAIMS WORKSPACE</div><h2>Good work,<br />clearly accounted for.</h2><p>One place for project progress, variations and claims.</p><div className="art-line"><span /><span /><span /></div></div><div className="art-footer">PRECISE WAY ENGINEERING <i /> NSW, AUSTRALIA</div></div><div className="auth-main"><div className="auth-form-wrap"><div className="auth-heading"><div className="login-symbol"><LockKeyhole size={20} /></div><div className="section-kicker">SECURE WORKSPACE</div><h1>{mode === "login" ? "Welcome back" : "Reset your password"}</h1><p>{mode === "login" ? "Sign in with the account your administrator provided." : "We’ll email you a link to choose a new password."}</p></div><form className="login-form" onSubmit={handleSubmit}><label htmlFor="email">Work email</label><div className="input-wrap"><Mail size={16} /><input id="email" type="email" autoComplete="email" placeholder="you@preciseway.com.au" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>{mode === "login" && <><div className="password-label"><label htmlFor="password">Password</label><button type="button" className="text-link" onClick={() => { setMode("reset"); setMessage(""); }}>Forgot password?</button></div><div className="input-wrap"><KeyRound size={16} /><input id="password" type="password" autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} /></div></>}{message && <div className={`form-message ${success ? "success-message" : "error-message"}`}>{success && <Check size={15} />}{message}</div>}<button className="primary-button login-submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in to workspace" : "Send reset link"}<ArrowRight size={16} /></button></form>{mode === "reset" && <button className="back-link" onClick={() => { setMode("login"); setMessage(""); }}>← Back to sign in</button>}<div className="no-signup"><ShieldCheck size={15} /> Access is managed by your Precise Way administrator.</div></div><div className="auth-copyright">© 2026 Precise Way Engineering <span>Privacy & security</span></div></div></div>;
}

function PeoplePage({ session }: { session: { user: { uid: string; email: string | null }; displayName: string } }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [queryText, setQueryText] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      // Older admin profiles may predate createdAt, so sort client-side instead
      // of using orderBy (which would omit those existing accounts entirely).
      const result = await getDocs(collection(db, "users"));
      const profiles = result.docs.map((snapshot) => { const data = snapshot.data(); return { uid: snapshot.id, ...data, disabled: data.disabled === true } as ManagedUser; });
      setUsers(profiles.sort((left, right) => dateMillis(right.createdAt) - dateMillis(left.createdAt)));
    } catch (loadError) { setError(friendlyError(loadError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const filtered = useMemo(() => users.filter((user) => `${user.displayName} ${user.email}`.toLowerCase().includes(queryText.toLowerCase())), [users, queryText]);
  const handleCreate = async (values: { displayName: string; email: string; role: AppRole; password: string }) => {
    const provisioningAuth = getAccountProvisioningAuth();
    if (provisioningAuth.currentUser) await signOut(provisioningAuth);
    const credential = await createUserWithEmailAndPassword(provisioningAuth, values.email, values.password);
    try {
      await setDoc(doc(db, "users", credential.user.uid), {
        email: values.email,
        displayName: values.displayName,
        role: values.role,
        disabled: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: session.user.uid,
      });
    } catch (profileError) {
      throw new Error(`The Auth account was created, but its workspace profile could not be saved (UID ${credential.user.uid}). Check the published Firestore rules. ${friendlyError(profileError)}`);
    } finally {
      await signOut(provisioningAuth).catch(() => undefined);
    }
    setNotice(`Account created for ${values.email}. Give them the password securely; it is not stored in Firestore.`);
    await refresh();
  };
  const handleUpdate = async (user: ManagedUser, change: Partial<ManagedUser>) => {
    const removingLastAdmin = user.role === "admin" && !user.disabled
      && (change.disabled === true || change.role === "user")
      && users.filter((item) => item.role === "admin" && !item.disabled).length <= 1;
    if (removingLastAdmin) throw new Error("Keep at least one active administrator in the workspace.");
    await updateDoc(doc(db, "users", user.uid), {
      displayName: change.displayName ?? user.displayName,
      role: change.role ?? user.role,
      disabled: change.disabled ?? user.disabled,
      updatedAt: serverTimestamp(),
    });
    setNotice(`${user.displayName}’s workspace access was updated.`); setEditing(null); await refresh();
    if (user.uid === session.user.uid) await auth.currentUser?.getIdToken(true);
  };
  const sendReset = async (user: ManagedUser) => {
    try {
      await sendPasswordResetEmail(auth, user.email, { url: window.location.origin, handleCodeInApp: false });
      setNotice(`Password reset link sent to ${user.email}.`);
    } catch (resetError) { setError(friendlyError(resetError)); }
  };
  const activeCount = users.filter((user) => !user.disabled).length;
  const adminCount = users.filter((user) => user.role === "admin" && !user.disabled).length;
  return <div className="content-wrap people-wrap"><div className="welcome-row people-heading"><div><div className="eyebrow">WORKSPACE SETTINGS <span className="eyebrow-dot" /> ADMINISTRATION</div><h1>People & access<span className="wave">.</span></h1><p className="lede">Invite your team and control who can see project information.</p></div><button className="primary-button create-button" onClick={() => setShowCreate(true)}><Plus size={17} /> Add team member</button></div>
    <div className="people-stats"><div className="people-stat"><div className="people-stat-icon green-icon"><Users size={17} /></div><div><strong>{users.length.toString().padStart(2, "0")}</strong><span>Total accounts</span></div></div><div className="people-stat"><div className="people-stat-icon blue-icon"><Check size={17} /></div><div><strong>{activeCount.toString().padStart(2, "0")}</strong><span>Active accounts</span></div></div><div className="people-stat"><div className="people-stat-icon lilac-icon"><ShieldCheck size={17} /></div><div><strong>{adminCount.toString().padStart(2, "0")}</strong><span>Administrators</span></div></div><div className="people-invite-note"><LockKeyhole size={16} /><span>Set an initial password when creating an account. Passwords are never saved in Firestore.</span></div></div>
    <section className="panel user-panel"><div className="users-toolbar"><div><div className="section-kicker">TEAM DIRECTORY</div><h2>Workspace accounts</h2></div><div className="user-tools"><div className="search-field"><Search size={15} /><input value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="Search people" /></div><button className="filter-button"><SlidersHorizontal size={15} /> Filter</button></div></div>{notice && <div className="notice-banner"><Check size={15} />{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}><X size={14} /></button></div>}{error && <div className="form-message error-message table-error">{error}</div>}
      <div className="table-scroll"><table className="users-table"><thead><tr><th>NAME</th><th>ROLE</th><th>STATUS</th><th>ADDED</th><th className="actions-head">ACTIONS</th></tr></thead><tbody>{loading ? <tr><td colSpan={5} className="empty-cell"><div className="spinner spinner-small" /> Loading accounts…</td></tr> : filtered.length === 0 ? <tr><td colSpan={5} className="empty-cell">{users.length ? "No matching accounts." : "No user records yet. Add the first account from this page."}</td></tr> : filtered.map((user) => <tr key={user.uid}><td><div className="user-cell"><div className={`avatar user-avatar ${user.role === "admin" ? "avatar-admin" : ""}`}>{initials(user.displayName)}</div><div><strong>{user.displayName || "Unnamed user"}{user.uid === session.user.uid && <span className="you-tag">YOU</span>}</strong><span>{user.email}</span></div></div></td><td><span className={`role-badge ${user.role === "admin" ? "role-admin" : "role-user"}`}>{user.role === "admin" ? <ShieldCheck size={13} /> : <UserRound size={13} />}{user.role === "admin" ? "Admin" : "User"}</span></td><td><span className={`account-state ${user.disabled ? "state-disabled" : "state-active"}`}><i />{user.disabled ? "Disabled" : "Active"}</span></td><td className="date-cell">{dateLabel(user.createdAt)}</td><td className="actions-cell"><button className="action-link" onClick={() => setEditing(user)}>Manage</button><div className="menu-wrap"><button className="icon-button row-menu" aria-label={`More actions for ${user.displayName}`} onClick={(event) => event.currentTarget.nextElementSibling?.classList.toggle("menu-open")}><MoreHorizontal size={18} /></button><div className="row-menu-items"><button onClick={() => void sendReset(user)}><Mail size={14} /> Send password reset</button><button onClick={() => setEditing(user)}><UserRound size={14} /> Edit account</button></div></div></td></tr>)}</tbody></table></div>
      <div className="table-footer"><span>Showing <strong>{filtered.length}</strong> of <strong>{users.length}</strong> accounts</span><span><i className="live-dot" /> Synced with Firebase</span></div>
    </section><div className="people-footnote"><ShieldCheck size={15} /><span>Workspace roles and disabled access are protected by Firestore rules. Permanent Auth account deletion is managed in Firebase Console.</span></div>
    {showCreate && <UserModal title="Add a team member" description="Create their Firebase account and choose an initial password." onClose={() => setShowCreate(false)} onSave={async (values) => { if (!values.password) throw new Error("Enter an initial password."); await handleCreate({ ...values, password: values.password }); setShowCreate(false); }} />}
    {editing && <UserModal title="Manage account" description={editing.email} initial={editing} isSelf={editing.uid === session.user.uid} onClose={() => setEditing(null)} onSave={async (values) => { await handleUpdate(editing, values); }} />}
  </div>;
}

function UserModal({ title, description, initial, isSelf, onClose, onSave }: { title: string; description: string; initial?: ManagedUser; isSelf?: boolean; onClose: () => void; onSave: (values: { displayName: string; email: string; role: AppRole; disabled?: boolean; password?: string }) => Promise<void> }) {
  const [displayName, setDisplayName] = useState(initial?.displayName || "");
  const [email, setEmail] = useState(initial?.email || "");
  const [role, setRole] = useState<AppRole>(initial?.role || "user");
  const [disabled, setDisabled] = useState(initial?.disabled || false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (!initial && password !== confirmPassword) throw new Error("The passwords do not match.");
      if (!initial && password.length < 8) throw new Error("Use a password with at least 8 characters.");
      await onSave({ displayName: displayName.trim(), email: email.trim(), role, disabled, ...(initial ? {} : { password }) });
    } catch (saveError) { setError(friendlyError(saveError)); }
    finally { setBusy(false); }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card"><div className="modal-header"><div><div className="section-kicker">USER MANAGEMENT</div><h2>{title}</h2><p>{description}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form onSubmit={submit} className="modal-form"><label htmlFor="member-name">Full name</label><input id="member-name" required maxLength={100} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name" /><label htmlFor="member-email">Work email</label><input id="member-email" type="email" required disabled={Boolean(initial)} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com.au" />{initial && <p className="field-hint">Change the email in Firebase Authentication. This form updates workspace access only.</p>}{!initial && <><label htmlFor="member-password">Initial password</label><input id="member-password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><label htmlFor="member-password-confirm">Confirm password</label><input id="member-password-confirm" type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the same password again" /></>}<label htmlFor="member-role">Access role</label><select id="member-role" value={role} disabled={isSelf} onChange={(event) => setRole(event.target.value as AppRole)}><option value="user">User — assigned projects only</option><option value="admin">Admin — all projects and user management</option></select>{isSelf && <p className="field-hint">Your own administrator role can’t be changed here.</p>}{initial && <label className="toggle-row"><span><strong>Account enabled</strong><small>Disabled users lose access to Firestore records.</small></span><input type="checkbox" checked={!disabled} disabled={isSelf} onChange={(event) => setDisabled(!event.target.checked)} /><i /></label>}{error && <div className="form-message error-message">{error}</div>}<div className="modal-actions"><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : initial ? "Save changes" : "Create account"}</button></div></div></form></div></div>;
}

function SettingsPage() {
  return <div className="content-wrap"><div className="welcome-row"><div><div className="eyebrow">WORKSPACE SETTINGS <span className="eyebrow-dot" /> ADMINISTRATION</div><h1>Settings<span className="wave">.</span></h1><p className="lede">Manage company details and workspace preferences.</p></div></div><section className="panel settings-panel"><div className="settings-intro"><div className="settings-icon"><BriefcaseBusiness size={19} /></div><div><div className="section-kicker">COMPANY PROFILE</div><h2>Precise Way Engineering</h2><p>This profile will appear on claim and assessment exports.</p></div></div><div className="settings-fields"><div><span>ABN</span><strong>65 609 625 578</strong></div><div><span>Region</span><strong>New South Wales, Australia</strong></div><div><span>Language</span><strong>English (Australia)</strong></div><div><span>Currency</span><strong>Australian Dollar (AUD)</strong></div></div><div className="settings-note"><KeyRound size={15} /> Company profile editing is not part of this claim workspace build.</div></section></div>;
}

