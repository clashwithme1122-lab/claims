import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const email = "farhan@preciseway.com.au";
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  throw new Error("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service-account JSON file path first.");
}

initializeApp({ credential: applicationDefault(), projectId: "claims-4f9b1" });
const auth = getAuth();
const db = getFirestore();
const user = await auth.getUserByEmail(email);
const profile = db.collection("users").doc(user.uid);
const existing = await profile.get();
await profile.set({
  email,
  displayName: user.displayName || "Farhan",
  role: "admin",
  disabled: user.disabled,
  ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
  updatedAt: FieldValue.serverTimestamp(),
}, { merge: true });
console.log(`Admin profile is ready for ${email} (${user.uid}).`);
