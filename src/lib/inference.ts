/**
 * Inference routing heart for PocketTutor.
 *
 * ALL inference goes through Firebase AI Logic with hybrid routing:
 * on-device (Gemini Nano via the Chrome Prompt API, surfaced by the
 * Firebase AI Logic SDK) preferred, cloud Gemini as fallback.
 *
 * VERIFIED SDK API (firebase@12.19.0, @firebase/ai ai-public.d.ts):
 *  - `getGenerativeModel(ai, modelParams: ModelParams | HybridParams)`
 *  - `HybridParams = { mode: InferenceMode, onDeviceParams?, inCloudParams?: ModelParams }`
 *    — NOTE: the hybrid shape is `{ mode, inCloudParams: { model } }`,
 *    NOT `{ model, mode }`. A plain cloud-only call uses
 *    `ModelParams = { model }`.
 *  - `InferenceMode = { PREFER_ON_DEVICE: "prefer_on_device",
 *                       ONLY_ON_DEVICE: "only_on_device",
 *                       ONLY_IN_CLOUD: "only_in_cloud",
 *                       PREFER_IN_CLOUD: "prefer_in_cloud" }`
 *    (there is no ONLY_IN_THE_CLOUD member in this SDK version.)
 *  - `EnhancedGenerateContentResponse.inferenceSource?: InferenceSource`
 *    with `InferenceSource = { ON_DEVICE: "on_device", IN_CLOUD: "in_cloud" }`
 *    — used here to report the ACTUAL backend that served a request and
 *    to detect SDK-internal fallback (PREFER_ON_DEVICE served in cloud).
 *
 * Modes:
 *  - PREFER_ON_DEVICE → SDK hybrid, on-device first, SDK falls back to
 *                       cloud internally (detected via inferenceSource).
 *  - ON_DEVICE_ONLY   → SDK hybrid ONLY_ON_DEVICE; SDK throws if
 *                       on-device is unavailable, and we then degrade to
 *                       an explicit cloud retry with fellBack=true and a
 *                       log note explaining why (per product spec, rather
 *                       than hard-failing the study session).
 *  - CLOUD_ONLY       → plain ModelParams cloud call.
 *
 * Placeholder config → deterministic MOCK results (no network), so the
 * UI is fully developable before Garrs pastes the real firebaseConfig.
 *
 * Every call — success or error — logs exactly once via logInference.
 * No DOM/UI code in this file (capability detection touches `window`
 * globals only, guarded).
 */

import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type AI,
  type GenerativeModel,
  type HybridParams,
} from "firebase/ai";
import { getAIInstance, isPlaceholder } from "./firebase";
import { logInference } from "./console-log";

export type RequestedMode =
  | "PREFER_ON_DEVICE"
  | "ON_DEVICE_ONLY"
  | "CLOUD_ONLY";

export interface InferenceResult {
  text: string;
  requestedMode: RequestedMode;
  actualMode: "on-device" | "cloud" | "mock";
  latencyMs: number;
  fellBack: boolean;
  model?: string;
}

/** Cloud Gemini model used by AI Logic (free-tier friendly). */
const CLOUD_MODEL = "gemini-3.5-flash-lite";

function mapMode(mode: RequestedMode): InferenceMode {
  switch (mode) {
    case "PREFER_ON_DEVICE":
      return InferenceMode.PREFER_ON_DEVICE;
    case "ON_DEVICE_ONLY":
      return InferenceMode.ONLY_ON_DEVICE;
    case "CLOUD_ONLY":
      return InferenceMode.ONLY_IN_CLOUD;
  }
}

function wantsOnDevice(mode: RequestedMode): boolean {
  return mode === "PREFER_ON_DEVICE" || mode === "ON_DEVICE_ONLY";
}

function hybridModel(ai: AI, mode: RequestedMode): GenerativeModel {
  const params: HybridParams = {
    mode: mapMode(mode),
    inCloudParams: { model: CLOUD_MODEL },
  };
  return getGenerativeModel(ai, params);
}

function cloudModel(ai: AI): GenerativeModel {
  // Plain ModelParams — cloud-only, no hybrid routing.
  return getGenerativeModel(ai, { model: CLOUD_MODEL });
}

/**
 * Detect Chrome Prompt API (Gemini Nano) availability defensively.
 * Checks the global `LanguageModel` and legacy `window.ai.languageModel`
 * surfaces and their availability()/capabilities() probes, all in
 * try/catch — this never throws.
 */
export async function getCapabilities(): Promise<{
  onDeviceAvailable: boolean;
  detail: string;
}> {
  try {
    const g = globalThis as unknown as Record<string, unknown>;

    const fromGlobal = g["LanguageModel"] as
      | Record<string, unknown>
      | undefined;
    const winAi =
      typeof window !== "undefined"
        ? (window as unknown as Record<string, unknown>)["ai"]
        : undefined;
    const winLm =
      winAi && typeof winAi === "object"
        ? ((winAi as Record<string, unknown>)["languageModel"] as
            | Record<string, unknown>
            | undefined)
        : undefined;

    const candidate = fromGlobal ?? winLm;
    if (!candidate || typeof candidate !== "object") {
      return {
        onDeviceAvailable: false,
        detail:
          "Chrome Prompt API (LanguageModel / window.ai.languageModel) not found — on-device unavailable in this browser.",
      };
    }

    const probe =
      (typeof candidate["availability"] === "function"
        ? (candidate["availability"] as () => Promise<unknown>)
        : undefined) ??
      (typeof candidate["capabilities"] === "function"
        ? (candidate["capabilities"] as () => Promise<unknown>)
        : undefined);

    if (!probe) {
      return {
        onDeviceAvailable: true,
        detail: "Prompt API surface present (no availability probe exposed).",
      };
    }

    const result: unknown = await probe.call(candidate);
    // Newer Chrome: availability() → "available" | "downloadable" |
    // "downloading" | "unavailable". Older: capabilities() →
    // { available: "readily" | "after-download" | "no" }.
    if (typeof result === "string") {
      const ok = result === "available" || result === "readily";
      return {
        onDeviceAvailable: ok,
        detail: `Prompt API availability: ${result}`,
      };
    }
    if (result && typeof result === "object") {
      const avail = (result as Record<string, unknown>)["available"];
      if (typeof avail === "string") {
        const ok = avail === "readily" || avail === "available";
        return {
          onDeviceAvailable: ok,
          detail: `Prompt API capabilities.available: ${avail}`,
        };
      }
      return {
        onDeviceAvailable: true,
        detail: "Prompt API present; availability object returned.",
      };
    }
    return {
      onDeviceAvailable: false,
      detail: "Prompt API availability probe returned no usable result.",
    };
  } catch (err) {
    return {
      onDeviceAvailable: false,
      detail: `Prompt API detection failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

function mockText(feature: string, prompt: string): string {
  const snippet = prompt.replace(/\s+/g, " ").trim().slice(0, 280);
  // Flashcards / quiz features get valid mock JSON so parsers + UI work.
  if (feature === "flashcards") {
    return JSON.stringify([
      {
        front: "[MOCK] What is the main idea of this material?",
        back: "[MOCK] Connect Firebase (paste the real config in src/config/firebase-config.ts) to generate real flashcards.",
      },
      {
        front: "[MOCK] Key term from your text",
        back: `[MOCK] Based on: ${snippet}`,
      },
    ]);
  }
  if (feature === "quiz") {
    return JSON.stringify([
      {
        question: "[MOCK] Which statement best matches your study material?",
        options: [
          "[MOCK] The main idea stated in the material",
          "[MOCK] An unrelated fact",
          "[MOCK] The opposite of the material",
          "[MOCK] None of the above",
        ],
        answerIndex: 0,
        explanation:
          "[MOCK — connect Firebase to go live] Real quizzes are generated once the real firebaseConfig is pasted.",
      },
    ]);
  }
  return (
    `[MOCK — connect Firebase to go live] PocketTutor received your ${feature} request ` +
    `(${prompt.length} chars). Paste the real firebaseConfig into ` +
    `src/config/firebase-config.ts and this becomes a live Gemini response. ` +
    `Echo of your prompt: "${snippet}"`
  );
}

export async function runInference(opts: {
  feature: string;
  mode: RequestedMode;
  prompt: string;
}): Promise<InferenceResult> {
  const { feature, mode, prompt } = opts;
  const started = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - started));

  // ── Mock mode (placeholder config) ──────────────────────────────────
  if (isPlaceholder) {
    // Small deterministic pseudo-latency so the UI feels real.
    await new Promise((r) => setTimeout(r, 120));
    const latencyMs = elapsed();
    const result: InferenceResult = {
      text: mockText(feature, prompt),
      requestedMode: mode,
      actualMode: "mock",
      latencyMs,
      fellBack: false,
      model: "mock",
    };
    logInference({
      feature,
      requestedMode: mode,
      actualMode: "mock",
      latencyMs,
      fellBack: false,
      status: "ok",
      note: "Placeholder config — mock inference (no Firebase connection).",
    });
    return result;
  }

  const ai = getAIInstance();
  if (!ai) {
    const latencyMs = elapsed();
    logInference({
      feature,
      requestedMode: mode,
      actualMode: "mock",
      latencyMs,
      fellBack: true,
      status: "error",
      note: "Firebase AI instance unavailable — returned mock instead.",
    });
    return {
      text: mockText(feature, prompt),
      requestedMode: mode,
      actualMode: "mock",
      latencyMs,
      fellBack: true,
      model: "mock",
    };
  }

  // ── Live mode via Firebase AI Logic ─────────────────────────────────
  try {
    const model =
      mode === "CLOUD_ONLY" ? cloudModel(ai) : hybridModel(ai, mode);
    const res = await model.generateContent(prompt);
    const text = res.response.text();
    const latencyMs = elapsed();

    // Actual backend from the SDK itself, when reported.
    const source = res.response.inferenceSource;
    let actualMode: "on-device" | "cloud";
    let fellBack = false;
    let note: string | undefined;
    if (source === InferenceSource.ON_DEVICE) {
      actualMode = "on-device";
    } else if (source === InferenceSource.IN_CLOUD) {
      actualMode = "cloud";
      if (wantsOnDevice(mode)) {
        fellBack = true;
        note = "on-device unavailable → cloud fallback (SDK hybrid routing)";
      }
    } else {
      // SDK didn't report a source (older path / cloud-only model):
      // infer conservatively from the requested mode.
      actualMode = mode === "CLOUD_ONLY" ? "cloud" : "on-device";
    }

    logInference({
      feature,
      requestedMode: mode,
      actualMode,
      latencyMs,
      fellBack,
      status: "ok",
      ...(note ? { note } : {}),
    });
    return {
      text,
      requestedMode: mode,
      actualMode,
      latencyMs,
      fellBack,
      model: CLOUD_MODEL,
    };
  } catch (firstErr) {
    const firstMsg =
      firstErr instanceof Error ? firstErr.message : String(firstErr);

    // Graceful fallback: on-device attempt threw (e.g. ONLY_ON_DEVICE
    // with no Nano available) → explicit cloud retry.
    if (wantsOnDevice(mode)) {
      try {
        const res = await cloudModel(ai).generateContent(prompt);
        const text = res.response.text();
        const latencyMs = elapsed();
        const note = `on-device unavailable → cloud fallback (${firstMsg})`;
        logInference({
          feature,
          requestedMode: mode,
          actualMode: "cloud",
          latencyMs,
          fellBack: true,
          status: "ok",
          note,
        });
        return {
          text,
          requestedMode: mode,
          actualMode: "cloud",
          latencyMs,
          fellBack: true,
          model: CLOUD_MODEL,
        };
      } catch (cloudErr) {
        const latencyMs = elapsed();
        const cloudMsg =
          cloudErr instanceof Error ? cloudErr.message : String(cloudErr);
        logInference({
          feature,
          requestedMode: mode,
          actualMode: "cloud",
          latencyMs,
          fellBack: true,
          status: "error",
          note: `on-device failed (${firstMsg}); cloud fallback also failed (${cloudMsg})`,
        });
        throw cloudErr;
      }
    }

    // Cloud-only call failed — nothing to fall back to.
    const latencyMs = elapsed();
    logInference({
      feature,
      requestedMode: mode,
      actualMode: "cloud",
      latencyMs,
      fellBack: false,
      status: "error",
      note: firstMsg,
    });
    throw firstErr;
  }
}
