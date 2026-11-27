/**
 * PocketTutor — app entry point.
 *
 * Vanilla TypeScript + DOM (no framework, small bundle for cheap phones).
 * Mounts the whole app into #app: header with capability badge, the study
 * panel (lesson text + 4 hybrid features), and the Hybrid Console.
 *
 * Every feature calls runInference with its FIXED hybrid mode:
 *   Summarize  -> PREFER_ON_DEVICE
 *   Flashcards -> ON_DEVICE_ONLY
 *   Quiz       -> CLOUD_ONLY
 *   Ask        -> PREFER_ON_DEVICE
 */

import "./styles.css";
import { runInference, getCapabilities } from "./lib/inference";
import type { RequestedMode } from "./lib/inference";
import {
  summarizePrompt,
  flashcardsPrompt,
  quizPrompt,
  askPrompt,
  parseFlashcards,
  parseQuiz,
} from "./lib/prompts";
import type { QuizItem } from "./lib/prompts";
import { saveDeck, listDecks } from "./lib/store";
import { createHybridConsole } from "./ui/console";

type FeatureName = "Summarize" | "Flashcards" | "Quiz" | "Ask";

interface InferenceResult {
  text: string;
  requestedMode: string;
  actualMode: "on-device" | "cloud" | "mock";
  latencyMs: number;
  fellBack: boolean;
  model?: string;
}

interface Flashcard {
  front: string;
  back: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  result?: InferenceResult;
}

const FEATURE_MODES: Record<FeatureName, RequestedMode> = {
  Summarize: "PREFER_ON_DEVICE",
  Flashcards: "ON_DEVICE_ONLY",
  Quiz: "CLOUD_ONLY",
  Ask: "PREFER_ON_DEVICE",
};

const FEATURES: FeatureName[] = ["Summarize", "Flashcards", "Quiz", "Ask"];

/* ---------------- small DOM helpers ---------------- */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function modeBadge(res: InferenceResult): HTMLElement {
  const badge = el("div", "mode-badge");
  badge.appendChild(document.createTextNode(`${res.requestedMode} → `));
  const actual = el("span", `actual-${res.actualMode}`, res.actualMode);
  badge.appendChild(actual);
  badge.appendChild(document.createTextNode(` · ${Math.round(res.latencyMs)} ms`));
  if (res.fellBack) {
    const fb = el("span", "fallback-flag", "· fallback");
    badge.appendChild(fb);
  }
  if (res.model) {
    badge.appendChild(document.createTextNode(` · ${res.model}`));
  }
  return badge;
}

/* ---------------- app state ---------------- */

const chatHistory: ChatMessage[] = [];
let lastCards: Flashcard[] = [];
let busy = false;

/* ---------------- build the shell ---------------- */

const app = document.getElementById("app");
if (!app) throw new Error("PocketTutor: #app element not found");

const header = el("header", "app-header");
const headerInner = el("div", "app-header-inner");
headerInner.appendChild(el("h1", "app-title", "📚 PocketTutor"));
headerInner.appendChild(
  el("p", "app-tagline", "Your offline-first AI study buddy — on-device when possible, cloud when needed."),
);
const capabilityBadge = el("span", "capability-badge", "On-device AI: checking…");
headerInner.appendChild(capabilityBadge);
const mockBanner = el(
  "div",
  "mock-banner",
  "⚠ MOCK MODE — no Firebase project connected yet, so results are simulated locally. Paste your firebaseConfig into src/config/firebase-config.ts to go live.",
);
mockBanner.hidden = true;
headerInner.appendChild(mockBanner);
header.appendChild(headerInner);
app.appendChild(header);

const layout = el("main", "layout");

/* ----- study column ----- */
const studyCard = el("section", "card");
studyCard.appendChild(el("h2", undefined, "Study panel"));

studyCard.appendChild(el("label", "field-label", "Paste your lesson text or notes"));
const lessonInput = el("textarea");
lessonInput.placeholder =
  "Example: Photosynthesis is the process by which plants convert sunlight, water, and carbon dioxide into oxygen and glucose…";
lessonInput.setAttribute("aria-label", "Lesson text or notes");
studyCard.appendChild(lessonInput);

studyCard.appendChild(el("label", "field-label", "Ask a question (used by Ask)"));
const questionInput = el("input");
questionInput.type = "text";
questionInput.placeholder = "e.g. Why do plants need sunlight?";
questionInput.setAttribute("aria-label", "Question for Ask");
studyCard.appendChild(questionInput);

const tabsRow = el("div", "feature-tabs");
const featureButtons = new Map<FeatureName, HTMLButtonElement>();
for (const feature of FEATURES) {
  const btn = el("button", "feature-btn");
  btn.type = "button";
  btn.appendChild(el("span", undefined, feature));
  btn.appendChild(el("span", "mode-hint", FEATURE_MODES[feature]));
  btn.addEventListener("click", () => {
    void runFeature(feature);
  });
  featureButtons.set(feature, btn);
  tabsRow.appendChild(btn);
}
studyCard.appendChild(tabsRow);

const resultArea = el("div", "result-area");
const placeholder = el(
  "div",
  "result-placeholder",
  "Pick a feature above — Summarize, Flashcards, Quiz, or Ask — and watch the Hybrid Console to see where your request was served.",
);
resultArea.appendChild(placeholder);
studyCard.appendChild(resultArea);

const savedDecksBox = el("div", "saved-decks");
studyCard.appendChild(savedDecksBox);

layout.appendChild(studyCard);

/* ----- console column ----- */
const consoleColumn = el("div", "console-column");
consoleColumn.appendChild(createHybridConsole());
layout.appendChild(consoleColumn);

app.appendChild(layout);

const footer = el(
  "footer",
  "app-footer",
  "PocketTutor · Built with Firebase AI Logic hybrid inference for #BuildHybridAI 2026",
);
app.appendChild(footer);

/* ---------------- shared UI states ---------------- */

function setBusy(value: boolean): void {
  busy = value;
  for (const btn of featureButtons.values()) btn.disabled = value;
}

function setActiveTab(feature: FeatureName): void {
  for (const [name, btn] of featureButtons) {
    btn.classList.toggle("active", name === feature);
  }
}

function showLoading(label: string): void {
  resultArea.replaceChildren();
  const wrap = el("div", "loading");
  wrap.appendChild(el("div", "spinner"));
  wrap.appendChild(el("span", undefined, label));
  resultArea.appendChild(wrap);
}

function showError(message: string): void {
  resultArea.replaceChildren();
  resultArea.appendChild(el("div", "error-box", `⚠ ${message}`));
}

function noteResult(res: InferenceResult): void {
  if (res.actualMode === "mock") mockBanner.hidden = false;
}

function requireLesson(): string | null {
  const text = lessonInput.value.trim();
  if (!text) {
    showError("Paste your lesson text or notes first, then pick a feature.");
    return null;
  }
  return text;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/* ---------------- saved decks ---------------- */

function refreshSavedDecks(): void {
  savedDecksBox.replaceChildren();
  let labels: string[] = [];
  try {
    const raw: unknown = listDecks();
    if (Array.isArray(raw)) {
      labels = raw.map((d) => {
        if (typeof d === "string") return d;
        if (d && typeof d === "object") {
          const rec = d as Record<string, unknown>;
          const name = typeof rec.name === "string" ? rec.name : "Untitled deck";
          const count = Array.isArray(rec.cards)
            ? rec.cards.length
            : typeof rec.cardCount === "number"
              ? rec.cardCount
              : null;
          return count !== null ? `${name} (${count} cards)` : name;
        }
        return String(d);
      });
    }
  } catch {
    labels = [];
  }
  if (labels.length === 0) {
    savedDecksBox.appendChild(el("span", undefined, "No saved flashcard decks yet."));
    return;
  }
  savedDecksBox.appendChild(el("strong", undefined, "Saved decks:"));
  const list = el("ul");
  for (const label of labels) list.appendChild(el("li", undefined, label));
  savedDecksBox.appendChild(list);
}

/* ---------------- feature renderers ---------------- */

function renderSummary(res: InferenceResult): void {
  resultArea.replaceChildren();
  resultArea.appendChild(modeBadge(res));
  resultArea.appendChild(el("p", "summary-text", res.text));
}

function renderFlashcards(res: InferenceResult): void {
  resultArea.replaceChildren();
  resultArea.appendChild(modeBadge(res));

  lastCards = parseFlashcards(res.text);
  if (lastCards.length === 0) {
    resultArea.appendChild(
      el("p", undefined, "The model didn't return readable flashcards. Raw output:"),
    );
    resultArea.appendChild(el("p", "summary-text", res.text));
    return;
  }

  resultArea.appendChild(
    el("p", undefined, `${lastCards.length} flashcards — tap a card to flip it.`),
  );

  const grid = el("div", "flashcard-grid");
  for (const card of lastCards) {
    const btn = el("button", "flashcard");
    btn.type = "button";
    const inner = el("div", "flashcard-inner");
    const front = el("div", "flashcard-face flashcard-front");
    front.appendChild(el("span", "face-label", "Question"));
    front.appendChild(el("span", "face-text", card.front));
    const back = el("div", "flashcard-face flashcard-back");
    back.appendChild(el("span", "face-label", "Answer"));
    back.appendChild(el("span", "face-text", card.back));
    inner.appendChild(front);
    inner.appendChild(back);
    btn.appendChild(inner);
    btn.addEventListener("click", () => btn.classList.toggle("flipped"));
    grid.appendChild(btn);
  }
  resultArea.appendChild(grid);

  const actions = el("div", "deck-actions");
  const nameInput = el("input", "deck-name-input");
  nameInput.type = "text";
  nameInput.placeholder = "Deck name (e.g. Biology — Photosynthesis)";
  nameInput.setAttribute("aria-label", "Deck name");
  const saveBtn = el("button", "btn-primary", "Save deck");
  saveBtn.type = "button";
  const saveStatus = el("span", "save-status");
  saveBtn.addEventListener("click", () => {
    const name = nameInput.value.trim() || "My deck";
    try {
      saveDeck(name, lastCards);
      saveStatus.textContent = `✓ Saved "${name}" (${lastCards.length} cards)`;
      refreshSavedDecks();
    } catch (err) {
      saveStatus.textContent = `Could not save: ${errorMessage(err)}`;
    }
  });
  actions.appendChild(nameInput);
  actions.appendChild(saveBtn);
  actions.appendChild(saveStatus);
  resultArea.appendChild(actions);
}

function renderQuiz(res: InferenceResult): void {
  resultArea.replaceChildren();
  resultArea.appendChild(modeBadge(res));

  const items: QuizItem[] = parseQuiz(res.text);
  if (items.length === 0) {
    resultArea.appendChild(
      el("p", undefined, "The model didn't return a readable quiz. Raw output:"),
    );
    resultArea.appendChild(el("p", "summary-text", res.text));
    return;
  }

  let answered = 0;
  let correct = 0;
  const scoreLine = el("div", "quiz-score", `Score: 0 / ${items.length}`);
  resultArea.appendChild(scoreLine);

  const list = el("div", "quiz-list");
  items.forEach((item, qi) => {
    const box = el("div", "quiz-item");
    box.appendChild(el("p", "quiz-question", `${qi + 1}. ${item.question}`));
    const optionsBox = el("div", "quiz-options");
    const explanation = el("div", "quiz-explanation", item.explanation);
    explanation.hidden = true;

    item.options.forEach((option, oi) => {
      const optBtn = el("button", "quiz-option", option);
      optBtn.type = "button";
      optBtn.addEventListener("click", () => {
        const buttons = optionsBox.querySelectorAll<HTMLButtonElement>(".quiz-option");
        buttons.forEach((b, bi) => {
          b.disabled = true;
          if (bi === item.answerIndex) b.classList.add("correct");
        });
        if (oi === item.answerIndex) {
          correct++;
        } else {
          optBtn.classList.add("wrong");
        }
        answered++;
        explanation.hidden = false;
        scoreLine.textContent =
          answered === items.length
            ? `Final score: ${correct} / ${items.length}`
            : `Score: ${correct} / ${items.length} (${answered} answered)`;
      });
      optionsBox.appendChild(optBtn);
    });

    box.appendChild(optionsBox);
    box.appendChild(explanation);
    list.appendChild(box);
  });
  resultArea.appendChild(list);
}

function renderChatThread(extra?: HTMLElement): void {
  resultArea.replaceChildren();
  const thread = el("div", "chat-thread");
  if (chatHistory.length === 0 && !extra) {
    thread.appendChild(
      el("div", "chat-empty", "Ask anything about your lesson. Answers prefer on-device inference — zero data cost."),
    );
  }
  for (const msg of chatHistory) {
    const bubble = el("div", `chat-msg ${msg.role}`);
    if (msg.role === "assistant" && msg.result) {
      bubble.appendChild(modeBadge(msg.result));
    }
    bubble.appendChild(el("div", undefined, msg.text));
    thread.appendChild(bubble);
  }
  if (extra) thread.appendChild(extra);
  resultArea.appendChild(thread);
  thread.scrollTop = thread.scrollHeight;
}

/* ---------------- feature runner ---------------- */

async function runFeature(feature: FeatureName): Promise<void> {
  if (busy) return;
  setActiveTab(feature);
  const mode = FEATURE_MODES[feature];

  try {
    if (feature === "Summarize") {
      const text = requireLesson();
      if (!text) return;
      setBusy(true);
      showLoading("Summarizing… watch the Hybrid Console for the routing.");
      const res = (await runInference({
        feature,
        mode,
        prompt: summarizePrompt(text),
      })) as InferenceResult;
      noteResult(res);
      renderSummary(res);
    } else if (feature === "Flashcards") {
      const text = requireLesson();
      if (!text) return;
      setBusy(true);
      showLoading("Building flashcards on-device…");
      const res = (await runInference({
        feature,
        mode,
        prompt: flashcardsPrompt(text),
      })) as InferenceResult;
      noteResult(res);
      renderFlashcards(res);
    } else if (feature === "Quiz") {
      const text = requireLesson();
      if (!text) return;
      setBusy(true);
      showLoading("Generating a quiz in the cloud…");
      const res = (await runInference({
        feature,
        mode,
        prompt: quizPrompt(text),
      })) as InferenceResult;
      noteResult(res);
      renderQuiz(res);
    } else {
      // Ask
      const question = questionInput.value.trim();
      if (!question) {
        showError("Type a question in the question box first, then tap Ask.");
        return;
      }
      setBusy(true);
      chatHistory.push({ role: "user", text: question });
      const loadingBubble = el("div", "chat-msg assistant", "Thinking…");
      renderChatThread(loadingBubble);

      const lesson = lessonInput.value.trim();
      const recent = chatHistory
        .slice(-6)
        .map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.text}`)
        .join("\n");
      const context = [lesson, recent ? `Recent conversation:\n${recent}` : ""]
        .filter(Boolean)
        .join("\n\n");

      const res = (await runInference({
        feature,
        mode,
        prompt: askPrompt(question, context || undefined),
      })) as InferenceResult;
      noteResult(res);
      chatHistory.push({ role: "assistant", text: res.text, result: res });
      questionInput.value = "";
      renderChatThread();
    }
  } catch (err) {
    if (feature === "Ask") {
      // Keep the thread usable: drop the dangling loading state, show the error in-thread.
      renderChatThread();
      const errBox = el("div", "error-box", `⚠ ${errorMessage(err)}`);
      resultArea.appendChild(errBox);
    } else {
      showError(errorMessage(err));
    }
  } finally {
    setBusy(false);
  }
}

/* ---------------- init ---------------- */

refreshSavedDecks();

void (async () => {
  try {
    const caps = await getCapabilities();
    capabilityBadge.textContent = caps.onDeviceAvailable
      ? "On-device AI: Available"
      : "On-device AI: Not available — cloud fallback active";
    if (caps.detail) capabilityBadge.title = caps.detail;
  } catch {
    capabilityBadge.textContent = "On-device AI: Unknown — cloud fallback active";
  }
})();
