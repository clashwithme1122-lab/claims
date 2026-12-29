import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const required = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
] as const;

const missing = required.filter((key) => !import.meta.env[key]);
if (missing.length) {
  throw new Error(`Firebase setup is incomplete. Add ${missing.join(", ")} to .env.local.`);
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Account creation signs into the new account. Keep it on a secondary Auth
// instance so the administrator stays signed in to the primary app.
const accountProvisioningAppName = "claims-account-provisioning";
export function getAccountProvisioningAuth() {
  const existingApp = getApps().find((candidate) => candidate.name === accountProvisioningAppName);
  const provisioningApp = existingApp || initializeApp(firebaseConfig, accountProvisioningAppName);
  return getAuth(provisioningApp);
}
