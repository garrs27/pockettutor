/**
 * Garrs: paste the real firebaseConfig from Firebase Console here — this is the only file to change.
 *
 * Steps:
 *  1. Firebase Console → Project settings → General → Your apps → Web app
 *  2. Copy the `firebaseConfig` object values into the fields below.
 *  3. Replace `appCheckSiteKey` with your reCAPTCHA Enterprise site key
 *     (Firebase Console → App Check → Apps → Web).
 *  4. Update `.firebaserc` project id to match `projectId`.
 *
 * While any value still starts with "REPLACE_ME", the app runs in
 * placeholder/mock mode: no real Firebase init, inference returns
 * deterministic mock responses so the UI can be developed offline.
 */

export const firebaseConfig = {
  apiKey: "REPLACE_ME_API_KEY",
  authDomain: "REPLACE_ME_AUTH_DOMAIN",
  projectId: "REPLACE_ME_PROJECT_ID",
  storageBucket: "REPLACE_ME_STORAGE_BUCKET",
  messagingSenderId: "REPLACE_ME_MESSAGING_SENDER_ID",
  appId: "REPLACE_ME_APP_ID",
} as const;

export const appCheckSiteKey = "REPLACE_ME_RECAPTCHA_ENTERPRISE_SITE_KEY";

export function isPlaceholderConfig(): boolean {
  return (
    typeof firebaseConfig.apiKey === "string" &&
    firebaseConfig.apiKey.startsWith("REPLACE_ME")
  );
}
