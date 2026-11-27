/**
 * Firebase bootstrap for PocketTutor.
 *
 * - Placeholder config → no real init; exports are null and the app runs
 *   in mock mode (see inference.ts).
 * - Real config → initializes the Firebase app, App Check (with debug
 *   token support in dev / `?appcheck-debug`), and exposes a lazily
 *   created Firebase AI Logic instance via `getAIInstance()`.
 */

import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";
import { getAI, GoogleAIBackend, type AI } from "firebase/ai";
import {
  firebaseConfig,
  appCheckSiteKey,
  isPlaceholderConfig,
} from "../config/firebase-config";

function wantsAppCheckDebug(): boolean {
  try {
    if (import.meta.env.DEV) return true;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.has("appcheck-debug")) return true;
    }
  } catch {
    // ignore — debug mode is best-effort
  }
  return false;
}

export const isPlaceholder: boolean = isPlaceholderConfig();

export let app: FirebaseApp | null = null;
export let appCheck: AppCheck | null = null;

if (!isPlaceholder) {
  // Debug token MUST be set before initializeAppCheck.
  if (wantsAppCheckDebug()) {
    (self as unknown as Record<string, unknown>)[
      "FIREBASE_APPCHECK_DEBUG_TOKEN"
    ] = true;
  }

  app = initializeApp(firebaseConfig);

  const siteKeyIsPlaceholder =
    !appCheckSiteKey || appCheckSiteKey.startsWith("REPLACE_ME");
  if (!siteKeyIsPlaceholder) {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      // App Check failure must not kill the app; log and continue.
      console.warn("[PocketTutor] App Check init failed:", err);
      appCheck = null;
    }
  } else {
    console.warn(
      "[PocketTutor] App Check skipped: appCheckSiteKey is still a placeholder.",
    );
  }
} else {
  console.info(
    "[PocketTutor] Placeholder Firebase config detected — running in mock mode. " +
      "Paste the real config into src/config/firebase-config.ts to go live.",
  );
}

/**
 * The lazily-created Firebase AI Logic instance.
 * Null until `getAIInstance()` is first called (and always null in
 * placeholder mode). Prefer calling `getAIInstance()` directly.
 */
export let ai: AI | null = null;

/**
 * Lazily create (and cache) the Firebase AI Logic instance:
 * `getAI(app, { backend: new GoogleAIBackend() })` — verified against
 * firebase@12.19.0 (@firebase/ai: getAI(app?, options?: AIOptions)).
 * Returns null in placeholder mode or if init fails.
 */
export function getAIInstance(): AI | null {
  if (isPlaceholder || !app) return null;
  if (ai) return ai;
  try {
    ai = getAI(app, { backend: new GoogleAIBackend() });
    return ai;
  } catch (err) {
    console.warn("[PocketTutor] getAI failed:", err);
    return null;
  }
}
