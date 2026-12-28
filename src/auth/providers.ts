import { OAuthProvider } from "firebase/auth";

/**
 * Kept behind a provider factory so Microsoft sign-in can be enabled without
 * changing the login screen or the app's session/role handling.
 */
export function createMicrosoftProvider() {
  const provider = new OAuthProvider("microsoft.com");
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}
