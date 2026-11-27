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
  apiKey: "AIzaSyChyT8NSQeXp4Db3tNdQY2Tca9upJX8ODk",
  authDomain: "pockettutor-925ae.firebaseapp.com",
  projectId: "pockettutor-925ae",
  storageBucket: "pockettutor-925ae.firebasestorage.app",
  messagingSenderId: "1095232403328",
  appId: "1:1095232403328:web:60b459f945dd3383adb365",
} as const;

export const appCheckSiteKey = "REPLACE_ME_RECAPTCHA_ENTERPRISE_SITE_KEY";

export function isPlaceholderConfig(): boolean {
  return (
    typeof firebaseConfig.apiKey === "string" &&
    firebaseConfig.apiKey.startsWith("REPLACE_ME")
  );
}
