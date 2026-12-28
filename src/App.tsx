import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity, ArrowRight, Bell, BriefcaseBusiness,
  Check, ChevronDown, CircleHelp, ClipboardCheck, Clock3, FileText, FolderKanban,
  KeyRound, LockKeyhole, Mail, MoreHorizontal, Plus, Search, Settings,
  ShieldCheck, SlidersHorizontal, UserRound, UserRoundPlus, Users, X,
} from "lucide-react";
import {
  signOut,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  collection, getDocs, orderBy, query, where, type Timestamp,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "./firebase";
import { useAuth, type AppRole } from "./auth/AuthContext";
import { ClaimsPage } from "./ClaimsPages";
import { VariationsPage } from "./VariationsPage";
import { ProjectsPage } from "./ProjectsPage";
import { DocumentsPage } from "./DocumentsPage";

type ManagedUser = {
  uid: string;
  email: string;
  displayName: string;
  role: AppRole;
  disabled: boolean;
  createdAt?: Timestamp | string | null;
};

type Section = "overview" | "people" | "projects" | "claims" | "variations" | "documents" | "settings";

const phaseNav = [
  { id: "overview" as const, label: "Overview", icon: Activity },
  { id: "people" as const, label: "People & access", icon: Users },
];
const nextNav = [
  { id: "projects" as const, label: "Projects", icon: FolderKanban },
  { id: "claims" as const, label: "Progress claims", icon: ClipboardCheck },
  { id: "variations" as const, label: "Variations", icon: SlidersHorizontal },
  { id: "documents" as const, label: "Documents", icon: FileText },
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
    "functions/permission-denied": "You don’t have permission to do that.",
    "functions/unavailable": "The user service isn’t available yet. Deploy the Cloud Functions first.",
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

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "PW";
}

function todayLabel() {
  return new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toUpperCase();
}

export function App() {
  const { loading, session, error: sessionError } = useAuth();
  const [section, setSection] = useState<Section>("overview");

  if (loading) return <div className="boot-screen"><img className="brand-logo boot-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /><div className="spinner" /><span>Opening your workspace…</span></div>;
  if (!session) return <AuthScreen initialMessage={sessionError} />;

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <div className="brand-lockup"><img className="brand-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></div>
        <div className="workspace-switch"><div className="workspace-icon"><BriefcaseBusiness size={15} /></div><div className="workspace-copy"><span>Workspace</span><strong>Progress claims</strong></div><ChevronDown size={15} className="muted-icon" /></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {phaseNav.map((item) => <NavItem key={item.id} {...item} active={section === item.id} onClick={() => setSection(item.id)} />)}
          {session.role === "admin" && <NavItem id="people" label="User management" icon={UserRoundPlus} active={section === "people"} onClick={() => setSection("people")} sub />}
        </nav>
        <div className="nav-caption upcoming-caption">CLAIMS</div>
        <nav className="main-nav" aria-label="Claim navigation">
          {nextNav.map((item) => <NavItem key={item.id} {...item} active={section === item.id} onClick={() => setSection(item.id)} />)}
        </nav>
        <div className="sidebar-spacer" />
        {session.role === "admin" && <NavItem id="settings" label="Settings" icon={Settings} active={section === "settings"} onClick={() => setSection("settings")} />}
        <div className="sidebar-help"><CircleHelp size={17} /><div><strong>Need a hand?</strong><span>Workspace setup guide</span></div><ArrowRight size={15} /></div>
        <div className="profile-row"><div className="avatar avatar-small">{initials(session.displayName)}</div><div className="profile-copy"><strong>{session.displayName}</strong><span>{session.role === "admin" ? "Administrator" : "Team member"}</span></div><button className="icon-button profile-menu" title="Sign out" onClick={() => signOutNow()}><MoreHorizontal size={19} /></button></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>{sectionTitle(section)}</strong></div><div className="top-actions"><div className="phase-chip"><span className="status-dot" /> Claims workspace</div><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="top-avatar avatar">{initials(session.displayName)}</div></div></header>
        {section === "overview" && <Overview session={session} onPeople={() => setSection("people")} />}
        {section === "people" && session.role === "admin" && <PeoplePage session={session} />}
        {section === "people" && session.role !== "admin" && <Overview session={session} onPeople={() => setSection("overview")} />}
        {section === "projects" && <ProjectsPage session={session} />}
        {section === "claims" && <ClaimsPage session={session} />}
        {section === "variations" && <VariationsPage session={session} />}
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
  return ({ overview: "Overview", people: "People & access", projects: "Projects", claims: "Progress claims", variations: "Variations", documents: "Documents", settings: "Settings" })[section];
}

function Overview({ session, onPeople }: { session: { user: { uid: string }; role: AppRole; displayName: string }; onPeople: () => void }) {
  const [teamCount, setTeamCount] = useState<number | null>(null);
  const [projectCount, setProjectCount] = useState<number | null>(null);
  const [openClaimCount, setOpenClaimCount] = useState<number | null>(null);
  useEffect(() => {
    const userFilter = (name: string) => session.role === "admin" ? collection(db, name) : query(collection(db, name), where("assignedUserIds", "array-contains", session.user.uid));
    Promise.all([getDocs(userFilter("projects")), getDocs(userFilter("claims"))]).then(([projectSnapshot, claimSnapshot]) => {
      setProjectCount(projectSnapshot.docs.filter((item) => item.data().active !== false).length);
      setOpenClaimCount(claimSnapshot.docs.filter((item) => item.data().status !== "assessed").length);
    }).catch(() => { setProjectCount(null); setOpenClaimCount(null); });
    if (session.role === "admin") getDocs(collection(db, "users")).then((snapshot) => setTeamCount(snapshot.size)).catch(() => setTeamCount(null));
  }, [session.role, session.user.uid]);
  const firstName = session.displayName.trim().split(/\s+/)[0] || "there";
  return <div className="content-wrap">
    <div className="welcome-row"><div><div className="eyebrow">{todayLabel()} <span className="eyebrow-dot" /> YOUR WORKSPACE</div><h1>Good afternoon, {firstName}<span className="wave">.</span></h1><p className="lede">Your claim workspace is ready. Here’s where the setup stands.</p></div><button className="quiet-button"><Clock3 size={16} /> Recent activity</button></div>
    <section className="metrics-grid" aria-label="Workspace status">
      <article className="metric-card"><div className="metric-top"><span>Active projects</span><div className="metric-icon green-icon"><FolderKanban size={17} /></div></div><div className="metric-value">{projectCount === null ? "—" : projectCount.toString().padStart(2, "0")}</div><div className="metric-foot"><span className="metric-note">Project register</span><ArrowRight size={15} /></div></article>
      <article className="metric-card"><div className="metric-top"><span>Claims in progress</span><div className="metric-icon blue-icon"><ClipboardCheck size={17} /></div></div><div className="metric-value">{openClaimCount === null ? "—" : openClaimCount.toString().padStart(2, "0")}</div><div className="metric-foot"><span className="metric-note">Draft and submitted claims</span><ArrowRight size={15} /></div></article>
      <article className="metric-card"><div className="metric-top"><span>Team members</span><div className="metric-icon gold-icon"><Users size={17} /></div></div><div className="metric-value">{teamCount === null ? "—" : teamCount.toString().padStart(2, "0")}</div><div className="metric-foot"><span className="metric-note">Accounts with workspace access</span>{session.role === "admin" && <button className="text-link" onClick={onPeople}>Manage <ArrowRight size={13} /></button>}</div></article>
      <article className="metric-card"><div className="metric-top"><span>Security</span><div className="metric-icon lilac-icon"><ShieldCheck size={17} /></div></div><div className="metric-value metric-word">Protected</div><div className="metric-foot"><span className="good-state"><Check size={13} /> Role-based access</span></div></article>
    </section>

    <section className="overview-lower">
      <article className="panel setup-panel"><div className="panel-heading"><div><div className="section-kicker">YOUR SETUP</div><h2>Claims workspace</h2></div><span className="completion-label">04 <span>of</span> 05</span></div><p className="panel-description">The project, variation and progress claim workflows are ready for your records.</p>
        <div className="progress-track"><span className="setup-progress-live" /></div><div className="setup-steps">
          <div className="setup-step done"><div className="step-mark"><Check size={14} /></div><div><strong>Access & people</strong><span>Login, roles and account controls</span></div><span className="step-state">READY</span></div>
          <div className="setup-step done"><div className="step-mark"><Check size={14} /></div><div><strong>Projects & contract lines</strong><span>Set up clients and contract values</span></div><span className="step-state">READY</span></div>
          <div className="setup-step done"><div className="step-mark"><Check size={14} /></div><div><strong>Variations</strong><span>Register, approve and include VOs</span></div><span className="step-state">READY</span></div>
          <div className="setup-step current"><div className="step-mark"><Check size={14} /></div><div><strong>Progress claims</strong><span>Line by line values, retention and GST</span></div><span className="step-state">READY</span></div>
          <div className="setup-step"><div className="step-mark">5</div><div><strong>PDFs & document delivery</strong><span>Print-ready export and Cloudinary link</span></div><span className="step-state queued">UP NEXT</span></div>
        </div>
      </article>
      <article className="panel access-panel"><div className="panel-heading"><div><div className="section-kicker">ACCESS CONTROL</div><h2>People in your workspace</h2></div><div className="access-shield"><LockKeyhole size={17} /></div></div><p className="panel-description">Accounts are invited by an administrator. There is no public sign-up.</p>
        <div className="access-list"><div className="access-list-row"><div className="access-list-icon"><Mail size={16} /></div><div><strong>Email sign-in</strong><span>Password reset by secure email link</span></div><span className="mini-check"><Check size={14} /></span></div><div className="access-list-row"><div className="access-list-icon"><ShieldCheck size={16} /></div><div><strong>Role enforcement</strong><span>Access checked in Firebase rules</span></div><span className="mini-check"><Check size={14} /></span></div><div className="access-list-row"><div className="access-list-icon"><KeyRound size={16} /></div><div><strong>Microsoft sign-in</strong><span>Provider-ready for a later switch-on</span></div><span className="later-pill">LATER</span></div></div>
        {session.role === "admin" && <button className="outline-button access-button" onClick={onPeople}><Users size={15} /> Open user management <ArrowRight size={15} /></button>}
      </article>
    </section>
    <footer className="page-footer"><span>PRECISE WAY ENGINEERING</span><span>Progress Claims Workspace <i /> Phase 1</span></footer>
  </div>;
}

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
  return <div className="auth-screen"><div className="auth-brand"><img className="brand-logo" src="/precise-way-logo.png" alt="Precise Way Engineering" /></div><div className="auth-art"><div className="art-grid" /><div className="auth-art-copy"><div className="section-kicker">PROGRESS CLAIMS WORKSPACE</div><h2>Good work,<br />clearly accounted for.</h2><p>One place for project progress, variations and claims.</p><div className="art-line"><span /><span /><span /></div></div><div className="art-footer">PRECISE WAY ENGINEERING <i /> NSW, AUSTRALIA</div></div><div className="auth-main"><div className="auth-form-wrap"><div className="auth-heading"><div className="login-symbol"><LockKeyhole size={20} /></div><div className="section-kicker">SECURE WORKSPACE</div><h1>{mode === "login" ? "Welcome back" : "Reset your password"}</h1><p>{mode === "login" ? "Sign in with the account your administrator provided." : "We’ll email you a link to choose a new password."}</p></div><form className="login-form" onSubmit={handleSubmit}><label htmlFor="email">Work email</label><div className="input-wrap"><Mail size={16} /><input id="email" type="email" autoComplete="email" placeholder="you@preciseway.com.au" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>{mode === "login" && <><div className="password-label"><label htmlFor="password">Password</label><button type="button" className="text-link" onClick={() => { setMode("reset"); setMessage(""); }}>Forgot password?</button></div><div className="input-wrap"><KeyRound size={16} /><input id="password" type="password" autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} /></div></>}{message && <div className={`form-message ${success ? "success-message" : "error-message"}`}>{success && <Check size={15} />}{message}</div>}<button className="primary-button login-submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in to workspace" : "Send reset link"}<ArrowRight size={16} /></button></form>{mode === "reset" && <button className="back-link" onClick={() => { setMode("login"); setMessage(""); }}>← Back to sign in</button>}<div className="no-signup"><ShieldCheck size={15} /> Access is managed by your Precise Way administrator.</div><div className="microsoft-note"><div className="microsoft-mark">M</div><span>Microsoft sign-in can be enabled for this workspace later.</span></div></div><div className="auth-copyright">© 2026 Precise Way Engineering <span>Privacy & security</span></div></div></div>;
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
      const result = await getDocs(query(collection(db, "users"), orderBy("createdAt", "desc")));
      setUsers(result.docs.map((snapshot) => { const data = snapshot.data(); return { uid: snapshot.id, ...data, disabled: data.disabled === true } as ManagedUser; }));
    } catch (loadError) { setError(friendlyError(loadError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const filtered = useMemo(() => users.filter((user) => `${user.displayName} ${user.email}`.toLowerCase().includes(queryText.toLowerCase())), [users, queryText]);
  const handleCreate = async (values: { displayName: string; email: string; role: AppRole }) => {
    const create = httpsCallable(functions, "createManagedUser");
    const result = await create(values);
    try {
      await sendPasswordResetEmail(auth, values.email, { url: window.location.origin, handleCodeInApp: false });
    } catch (mailError) {
      setNotice(`Account created, but the setup email could not be sent: ${friendlyError(mailError)}`);
      await refresh(); return;
    }
    const payload = result.data as { email?: string };
    setNotice(`Account created. A password setup link was sent to ${payload.email || values.email}.`);
    await refresh();
  };
  const handleUpdate = async (user: ManagedUser, change: Partial<ManagedUser>) => {
    const update = httpsCallable(functions, "updateManagedUser");
    await update({ uid: user.uid, ...change });
    setNotice(`${user.displayName}’s access was updated.`); setEditing(null); await refresh();
    if (change.email && change.email !== user.email) {
      try { await sendPasswordResetEmail(auth, change.email, { url: window.location.origin, handleCodeInApp: false }); setNotice(`Account updated. A password link was sent to ${change.email}.`); }
      catch { setNotice("Account updated. Ask the user to use Forgot password to access their changed email."); }
    }
    if (user.uid === session.user.uid) await auth.currentUser?.getIdToken(true);
  };
  const handleDelete = async (user: ManagedUser) => {
    if (!window.confirm(`Delete ${user.displayName} (${user.email})? Their project and claim records will remain.`)) return;
    try {
      const remove = httpsCallable(functions, "deleteManagedUser");
      await remove({ uid: user.uid });
      setNotice(`${user.displayName} was deleted. Their claim records remain.`); await refresh();
    } catch (deleteError) { setError(friendlyError(deleteError)); }
  };
  const sendReset = async (user: ManagedUser) => {
    try {
      await sendPasswordResetEmail(auth, user.email, { url: window.location.origin, handleCodeInApp: false });
      setNotice(`Password setup link sent to ${user.email}.`);
    } catch (resetError) { setError(friendlyError(resetError)); }
  };
  const activeCount = users.filter((user) => !user.disabled).length;
  const adminCount = users.filter((user) => user.role === "admin" && !user.disabled).length;
  return <div className="content-wrap people-wrap"><div className="welcome-row people-heading"><div><div className="eyebrow">WORKSPACE SETTINGS <span className="eyebrow-dot" /> ADMINISTRATION</div><h1>People & access<span className="wave">.</span></h1><p className="lede">Invite your team and control who can see project information.</p></div><button className="primary-button create-button" onClick={() => setShowCreate(true)}><Plus size={17} /> Add team member</button></div>
    <div className="people-stats"><div className="people-stat"><div className="people-stat-icon green-icon"><Users size={17} /></div><div><strong>{users.length.toString().padStart(2, "0")}</strong><span>Total accounts</span></div></div><div className="people-stat"><div className="people-stat-icon blue-icon"><Check size={17} /></div><div><strong>{activeCount.toString().padStart(2, "0")}</strong><span>Active accounts</span></div></div><div className="people-stat"><div className="people-stat-icon lilac-icon"><ShieldCheck size={17} /></div><div><strong>{adminCount.toString().padStart(2, "0")}</strong><span>Administrators</span></div></div><div className="people-invite-note"><LockKeyhole size={16} /><span>New users receive a secure link to set their own password.</span></div></div>
    <section className="panel user-panel"><div className="users-toolbar"><div><div className="section-kicker">TEAM DIRECTORY</div><h2>Workspace accounts</h2></div><div className="user-tools"><div className="search-field"><Search size={15} /><input value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="Search people" /></div><button className="filter-button"><SlidersHorizontal size={15} /> Filter</button></div></div>{notice && <div className="notice-banner"><Check size={15} />{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}><X size={15} /></button></div>}{error && <div className="form-message error-message table-error">{error}</div>}
      <div className="table-scroll"><table className="users-table"><thead><tr><th>NAME</th><th>ROLE</th><th>STATUS</th><th>ADDED</th><th className="actions-head">ACTIONS</th></tr></thead><tbody>{loading ? <tr><td colSpan={5} className="empty-cell"><div className="spinner spinner-small" /> Loading accounts…</td></tr> : filtered.length === 0 ? <tr><td colSpan={5} className="empty-cell">{users.length ? "No matching accounts." : "No user records yet. Run the admin bootstrap step in the setup guide."}</td></tr> : filtered.map((user) => <tr key={user.uid}><td><div className="user-cell"><div className={`avatar user-avatar ${user.role === "admin" ? "avatar-admin" : ""}`}>{initials(user.displayName)}</div><div><strong>{user.displayName || "Unnamed user"}{user.uid === session.user.uid && <span className="you-tag">YOU</span>}</strong><span>{user.email}</span></div></div></td><td><span className={`role-badge ${user.role === "admin" ? "role-admin" : "role-user"}`}>{user.role === "admin" ? <ShieldCheck size={13} /> : <UserRound size={13} />}{user.role === "admin" ? "Admin" : "User"}</span></td><td><span className={`account-state ${user.disabled ? "state-disabled" : "state-active"}`}><i />{user.disabled ? "Disabled" : "Active"}</span></td><td className="date-cell">{dateLabel(user.createdAt)}</td><td className="actions-cell"><button className="action-link" onClick={() => setEditing(user)}>Manage</button><div className="menu-wrap"><button className="icon-button row-menu" aria-label={`More actions for ${user.displayName}`} onClick={(event) => event.currentTarget.nextElementSibling?.classList.toggle("menu-open")}><MoreHorizontal size={18} /></button><div className="row-menu-items"><button onClick={() => void sendReset(user)}><Mail size={14} /> Send password link</button><button onClick={() => setEditing(user)}><UserRound size={14} /> Edit account</button><button className="danger-action" disabled={user.uid === session.user.uid} onClick={() => void handleDelete(user)}><X size={14} /> Delete account</button></div></div></td></tr>)}</tbody></table></div>
      <div className="table-footer"><span>Showing <strong>{filtered.length}</strong> of <strong>{users.length}</strong> accounts</span><span><i className="live-dot" /> Synced with Firebase</span></div>
    </section><div className="people-footnote"><ShieldCheck size={15} /><span>Role changes and account deletion are checked by secure Firebase Cloud Functions. Your own admin account and the last active admin cannot be removed.</span></div>
    {showCreate && <UserModal title="Add a team member" description="We’ll create their account and send a link so they can choose a password." onClose={() => setShowCreate(false)} onSave={async (values) => { await handleCreate(values); setShowCreate(false); }} />}
    {editing && <UserModal title="Manage account" description={editing.email} initial={editing} isSelf={editing.uid === session.user.uid} onClose={() => setEditing(null)} onSave={async (values) => { await handleUpdate(editing, values); }} onDelete={async () => { await handleDelete(editing); setEditing(null); }} />}
  </div>;
}

function UserModal({ title, description, initial, isSelf, onClose, onSave, onDelete }: { title: string; description: string; initial?: ManagedUser; isSelf?: boolean; onClose: () => void; onSave: (values: { displayName: string; email: string; role: AppRole; disabled?: boolean }) => Promise<void>; onDelete?: () => Promise<void> }) {
  const [displayName, setDisplayName] = useState(initial?.displayName || "");
  const [email, setEmail] = useState(initial?.email || "");
  const [role, setRole] = useState<AppRole>(initial?.role || "user");
  const [disabled, setDisabled] = useState(initial?.disabled || false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(""); try { await onSave({ displayName: displayName.trim(), email: email.trim(), role, disabled }); } catch (saveError) { setError(friendlyError(saveError)); } finally { setBusy(false); } };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal-card"><div className="modal-header"><div><div className="section-kicker">USER MANAGEMENT</div><h2>{title}</h2><p>{description}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form onSubmit={submit} className="modal-form"><label htmlFor="member-name">Full name</label><input id="member-name" required maxLength={100} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name" /><label htmlFor="member-email">Work email</label><input id="member-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com.au" /><label htmlFor="member-role">Access role</label><select id="member-role" value={role} disabled={isSelf} onChange={(event) => setRole(event.target.value as AppRole)}><option value="user">User — assigned projects only</option><option value="admin">Admin — all projects and user management</option></select>{isSelf && <p className="field-hint">Your own administrator role can’t be changed here.</p>}{initial && <label className="toggle-row"><span><strong>Account enabled</strong><small>Disabled users can’t sign in or access records.</small></span><input type="checkbox" checked={!disabled} disabled={isSelf} onChange={(event) => setDisabled(!event.target.checked)} /><i /></label>}{error && <div className="form-message error-message">{error}</div>}<div className="modal-actions">{onDelete && <button type="button" className="delete-button" disabled={isSelf || busy} onClick={onDelete}>Delete account</button>}<div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Saving…" : initial ? "Save changes" : "Create account"}</button></div></div></form></div></div>;
}

function SettingsPage() {
  return <div className="content-wrap"><div className="welcome-row"><div><div className="eyebrow">WORKSPACE SETTINGS <span className="eyebrow-dot" /> ADMINISTRATION</div><h1>Settings<span className="wave">.</span></h1><p className="lede">Manage company details and workspace preferences.</p></div></div><section className="panel settings-panel"><div className="settings-intro"><div className="settings-icon"><BriefcaseBusiness size={19} /></div><div><div className="section-kicker">COMPANY PROFILE</div><h2>Precise Way Engineering</h2><p>This profile will appear on claim and assessment exports.</p></div></div><div className="settings-fields"><div><span>ABN</span><strong>65 609 625 578</strong></div><div><span>Region</span><strong>New South Wales, Australia</strong></div><div><span>Language</span><strong>English (Australia)</strong></div><div><span>Currency</span><strong>Australian Dollar (AUD)</strong></div></div><div className="settings-note"><KeyRound size={15} /> Company profile editing is not part of this claim workspace build.</div></section></div>;
}

