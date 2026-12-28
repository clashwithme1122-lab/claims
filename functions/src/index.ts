import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError as IdentityHttpsError, beforeUserCreated } from "firebase-functions/v2/identity";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";

initializeApp();
const auth = getAuth();
const db = getFirestore();
const region = "australia-southeast1";
const users = db.collection("users");

type Role = "admin" | "user";

function inputString(value: unknown, label: string, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpsError("invalid-argument", `${label} is required and must be ${max} characters or fewer.`);
  }
  return value.trim();
}

function inputRole(value: unknown): Role {
  if (value !== "admin" && value !== "user") throw new HttpsError("invalid-argument", "Role must be admin or user.");
  return value;
}

async function requireAdmin(request: CallableRequest<unknown>) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in is required.");
  const caller = await users.doc(request.auth.uid).get();
  if (caller.data()?.role !== "admin" || caller.data()?.disabled === true) {
    throw new HttpsError("permission-denied", "Administrator access is required.");
  }
  return request.auth.uid;
}

/** Blocks browser/client-side account creation. The Admin SDK remains the only account creation path. */
export const blockPublicSignUp = beforeUserCreated({ region }, () => {
  throw new IdentityHttpsError("permission-denied", "Accounts are created by a Precise Way administrator.");
});

export const createManagedUser = onCall({ region }, async (request) => {
  const callerUid = await requireAdmin(request);
  const displayName = inputString(request.data?.displayName, "Name", 100);
  const email = inputString(request.data?.email, "Email", 254).toLowerCase();
  const role = inputRole(request.data?.role || "user");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError("invalid-argument", "Enter a valid email address.");
  if (callerUid.length === 0) throw new HttpsError("internal", "Admin could not be verified.");

  let createdUid: string | undefined;
  try {
    const record = await auth.createUser({ email, displayName, emailVerified: false, disabled: false });
    createdUid = record.uid;
    await users.doc(record.uid).set({
      email,
      displayName,
      role,
      disabled: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: callerUid,
    });
    return { uid: record.uid, email };
  } catch (error) {
    if (createdUid) {
      try { await auth.deleteUser(createdUid); } catch { /* Preserve the original failure. */ }
      try { await users.doc(createdUid).delete(); } catch { /* Preserve the original failure. */ }
    }
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("already-exists", "This email may already have an account.");
  }
});

export const updateManagedUser = onCall({ region }, async (request) => {
  const callerUid = await requireAdmin(request);
  const uid = inputString(request.data?.uid, "User id", 128);
  const profileRef = users.doc(uid);
  const profileSnapshot = await profileRef.get();
  if (!profileSnapshot.exists) throw new HttpsError("not-found", "User account was not found.");
  const before = profileSnapshot.data()!;
  const target = await auth.getUser(uid);
  const displayName = inputString(request.data?.displayName ?? before.displayName, "Name", 100);
  const email = inputString(request.data?.email ?? before.email, "Email", 254).toLowerCase();
  const role = inputRole(request.data?.role ?? before.role);
  const disabled = typeof request.data?.disabled === "boolean" ? request.data.disabled : before.disabled === true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError("invalid-argument", "Enter a valid email address.");
  if (uid === callerUid && (role !== "admin" || disabled)) throw new HttpsError("failed-precondition", "You can’t disable or remove your own administrator access.");

  const priorAuth = { email: target.email, displayName: target.displayName, disabled: target.disabled };
  try {
    await auth.updateUser(uid, {
      email,
      displayName,
      disabled,
      ...(email !== target.email ? { emailVerified: false } : {}),
    });
    await db.runTransaction(async (transaction) => {
      const latest = await transaction.get(profileRef);
      if (!latest.exists) throw new HttpsError("not-found", "User account was not found.");
      const current = latest.data()!;
      const isActiveAdmin = current.role === "admin" && current.disabled !== true;
      if (isActiveAdmin && (role !== "admin" || disabled)) {
        const admins = await transaction.get(users.where("role", "==", "admin"));
        const activeAdmins = admins.docs.filter((doc) => doc.data().disabled !== true);
        if (activeAdmins.length <= 1) throw new HttpsError("failed-precondition", "The last active administrator can’t be disabled or changed to a user.");
      }
      transaction.update(profileRef, { email, displayName, role, disabled, updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (error) {
    try {
      await auth.updateUser(uid, {
        ...(priorAuth.email ? { email: priorAuth.email } : {}),
        ...(priorAuth.displayName ? { displayName: priorAuth.displayName } : {}),
        disabled: priorAuth.disabled,
      });
    } catch { /* The original failure is the useful one for the caller. */ }
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "The user account could not be updated.");
  }
  return { uid, email, role, disabled };
});

export const deleteManagedUser = onCall({ region }, async (request) => {
  const callerUid = await requireAdmin(request);
  const uid = inputString(request.data?.uid, "User id", 128);
  if (uid === callerUid) throw new HttpsError("failed-precondition", "You can’t delete your own account.");
  const profileRef = users.doc(uid);
  const before = await profileRef.get();
  if (!before.exists) throw new HttpsError("not-found", "User account was not found.");
  const data = before.data()!;

  // Mark the account disabled in a transaction first. That makes parallel last-admin
  // deletion attempts conflict safely before the Auth record is removed.
  await db.runTransaction(async (transaction) => {
    const latest = await transaction.get(profileRef);
    if (!latest.exists) throw new HttpsError("not-found", "User account was not found.");
    const current = latest.data()!;
    if (current.role === "admin" && current.disabled !== true) {
      const admins = await transaction.get(users.where("role", "==", "admin"));
      const activeAdmins = admins.docs.filter((doc) => doc.data().disabled !== true);
      if (activeAdmins.length <= 1) throw new HttpsError("failed-precondition", "The last active administrator can’t be deleted.");
    }
    transaction.update(profileRef, { disabled: true, deletePending: true, updatedAt: FieldValue.serverTimestamp() });
  });

  try {
    await auth.deleteUser(uid);
    await profileRef.delete();
  } catch (error) {
    await profileRef.update({ ...data, disabled: data.disabled === true, deletePending: FieldValue.delete() });
    throw new HttpsError("internal", "The account could not be deleted. Its records were kept.");
  }
  return { uid, deleted: true };
});
