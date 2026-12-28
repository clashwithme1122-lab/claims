import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

export type AppRole = "admin" | "user";
type Session = { user: User; role: AppRole; displayName: string };
type AuthState = { loading: boolean; session: Session | null; error: string | null };

const AuthContext = createContext<AuthState>({ loading: true, session: null, error: null });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ loading: true, session: null, error: null });

  useEffect(() => {
    return onIdTokenChanged(auth, async (user) => {
      if (!user) {
        setState({ loading: false, session: null, error: null });
        return;
      }

      try {
        // The Admin SDK controlled Firestore profile is the source of truth for roles.
        // This avoids relying on a separately provisioned custom token claim.
        const profile = await getDoc(doc(db, "users", user.uid));
        if (!profile.exists()) {
          await signOut(auth);
          setState({ loading: false, session: null, error: "This account is not active. Contact your administrator." });
          return;
        }
        const profileData = profile.data() ?? {};
        if (profileData.disabled === true) {
          await signOut(auth);
          setState({ loading: false, session: null, error: "This account is not active. Contact your administrator." });
          return;
        }
        const role = profileData.role;
        if (role !== "admin" && role !== "user") {
          await signOut(auth);
          setState({ loading: false, session: null, error: "Your account role has not been set up yet. Contact your administrator." });
          return;
        }
        setState({
          loading: false,
          session: {
            user,
            role: profileData.role as AppRole,
            displayName: profileData.displayName || user.displayName || user.email || "Team member",
          },
          error: null,
        });
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
        setState({
          loading: false,
          session: null,
          error: code === "permission-denied"
            ? "Firestore blocked your account check. Publish the workspace profile based rules in Firebase Console, then sign in again."
            : "Could not verify your access. Check the Firebase setup and try again.",
        });
      }
    });
  }, []);

  const value = useMemo(() => state, [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
