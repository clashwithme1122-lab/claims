import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

const projectId = "demo-preciseway-claims-rules";
const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
let env;

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules } });
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const userProfile = (uid, role, disabled = false) => ({
      email: `${uid}@example.com`, displayName: uid, role, disabled,
      createdAt: new Date(), updatedAt: new Date(), createdBy: "admin",
    });
    await setDoc(doc(db, "users/admin"), userProfile("admin", "admin"));
    await setDoc(doc(db, "users/team-a"), userProfile("team-a", "user"));
    await setDoc(doc(db, "users/team-b"), userProfile("team-b", "user"));
    await setDoc(doc(db, "users/disabled-user"), userProfile("disabled-user", "user", true));
    await setDoc(doc(db, "projects/project-a"), { name: "Team A", assignedUserIds: ["team-a"] });
    await setDoc(doc(db, "projects/project-b"), { name: "Team B", assignedUserIds: ["team-b"] });
    await setDoc(doc(db, "projects/project-disabled"), { name: "Disabled account", assignedUserIds: ["disabled-user"] });
    await setDoc(doc(db, "claims/claim-disabled"), { projectId: "project-disabled", assignedUserIds: ["disabled-user"], createdByUid: "disabled-user", status: "draft" });
    await setDoc(doc(db, "claims/claim-a-submitted"), { projectId: "project-a", assignedUserIds: ["team-a"], createdByUid: "team-a", status: "submitted", contractProgress: {}, assessment: { retentionWithheld: 100 } });
    await setDoc(doc(db, "claims/claim-a-draft"), { projectId: "project-a", assignedUserIds: ["team-a"], createdByUid: "team-a", status: "draft", contractProgress: {} });
    await setDoc(doc(db, "claims/claim-b"), { projectId: "project-b", assignedUserIds: ["team-b"], createdByUid: "team-b", status: "draft" });
  });
});

after(async () => { await env?.cleanup(); });

test("Firestore rules scope teams, freeze submitted and assessed claim data, protect roles, and block disabled accounts", async () => {
  const teamA = env.authenticatedContext("team-a").firestore();
  const teamB = env.authenticatedContext("team-b").firestore();
  const disabled = env.authenticatedContext("disabled-user").firestore();
  const admin = env.authenticatedContext("admin").firestore();

  await assertSucceeds(getDoc(doc(teamA, "projects/project-a")));
  await assertSucceeds(getDocs(query(collection(teamA, "projects"), where("assignedUserIds", "array-contains", "team-a"))));
  await assertFails(getDocs(collection(teamA, "projects")));
  await assertFails(getDoc(doc(teamA, "projects/project-b")));
  await assertSucceeds(getDocs(collection(admin, "projects")));
  await assertSucceeds(getDocs(query(collection(admin, "claims"), where("projectId", "==", "project-a"))));
  await assertSucceeds(getDocs(query(collection(teamA, "claims"), where("assignedUserIds", "array-contains", "team-a"))));
  await assertFails(getDocs(query(collection(disabled, "claims"), where("assignedUserIds", "array-contains", "disabled-user"))));
  await assertFails(updateDoc(doc(teamA, "projects/project-b"), { name: "Hijacked" }));
  await assertFails(setDoc(doc(teamA, "claims/cross-team-claim"), { projectId: "project-b", assignedUserIds: ["team-b"], createdByUid: "team-a", status: "draft" }));
  await assertSucceeds(getDoc(doc(teamA, "claims/claim-a-submitted")));
  await assertFails(getDoc(doc(teamA, "claims/claim-b")));
  await assertFails(getDoc(doc(teamB, "claims/claim-a-draft")));
  await assertFails(updateDoc(doc(teamA, "claims/claim-b"), { status: "submitted" }));

  await assertFails(updateDoc(doc(teamA, "claims/claim-a-submitted"), { contractProgress: { "line-1": 90 } }));
  await assertFails(updateDoc(doc(teamA, "claims/claim-a-submitted"), { assessment: { retentionWithheld: 1 } }));
  await assertFails(updateDoc(doc(teamA, "claims/claim-a-submitted"), { attachmentNamesByGroup: { contract: ["x"], claim: [], variation: [] } }));
  await assertFails(updateDoc(doc(teamA, "claims/claim-a-draft"), { assessment: { retentionWithheld: 1 } }));
  await assertSucceeds(updateDoc(doc(teamA, "claims/claim-a-draft"), { attachmentNamesByGroup: { contract: ["scope.pdf"], claim: ["photos.pdf"], variation: [] } }));
  await assertFails(updateDoc(doc(teamA, "users/team-a"), { role: "admin" }));
  await assertFails(setDoc(doc(teamA, "users/another-user"), { role: "admin", disabled: false }));
  await assertSucceeds(setDoc(doc(admin, "users/new-user"), {
    email: "new-user@example.com", displayName: "New User", role: "user", disabled: false,
    createdAt: new Date(), updatedAt: new Date(), createdBy: "admin",
  }));
  await assertSucceeds(updateDoc(doc(admin, "users/team-a"), { disabled: true, updatedAt: new Date() }));
  await assertFails(updateDoc(doc(admin, "users/admin"), { role: "user", disabled: false, updatedAt: new Date() }));

  await assertFails(getDoc(doc(disabled, "projects/project-disabled")));
  await assertFails(getDoc(doc(disabled, "claims/claim-disabled")));
  await assertFails(getDoc(doc(disabled, "users/disabled-user")));
  await assertFails(setDoc(doc(disabled, "claims/disabled-claim"), { projectId: "project-disabled", assignedUserIds: ["disabled-user"], createdByUid: "disabled-user", status: "draft" }));

});
