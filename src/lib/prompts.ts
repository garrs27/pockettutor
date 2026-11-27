/**
 * Prompt builders + tolerant parsers for PocketTutor features.
 *
 * Builders are pure functions returning prompt strings.
 * Parsers tolerate markdown code fences and surrounding prose by
 * extracting the first JSON array found in the raw model output.
 */

export interface QuizItem {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

export function summarizePrompt(text: string): string {
  return [
    "You are PocketTutor, a concise study assistant.",
    "Summarize the study material below for a student.",
    "Rules:",
    "- Start with a one-sentence TL;DR.",
    "- Then 3-7 bullet points with the key ideas, definitions, and facts.",
    "- End with one 'Remember:' line with the single most important takeaway.",
    "- Plain text only, no JSON.",
    "",
    "STUDY MATERIAL:",
    text,
  ].join("\n");
}

export function flashcardsPrompt(text: string): string {
  return [
    "You are PocketTutor, a study assistant that creates flashcards.",
    "From the study material below, create 6-10 flashcards covering the key facts and definitions.",
    'Respond with STRICT JSON ONLY: an array of objects shaped exactly as [{"front":"...","back":"..."}].',
    "No markdown, no code fences, no commentary before or after the JSON.",
    "Keep each front short (a question or term) and each back concise (1-2 sentences).",
    "",
    "STUDY MATERIAL:",
    text,
  ].join("\n");
}

export function quizPrompt(text: string): string {
  return [
    "You are PocketTutor, a study assistant that creates multiple-choice quizzes.",
    "From the study material below, create 5 multiple-choice questions that test understanding (not just recall).",
    'Respond with STRICT JSON ONLY: an array of objects shaped exactly as [{"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."}].',
    "Rules: exactly 4 options per question; answerIndex is an integer 0-3; explanation is 1-2 sentences.",
    "No markdown, no code fences, no commentary before or after the JSON.",
    "",
    "STUDY MATERIAL:",
    text,
  ].join("\n");
}

export function askPrompt(question: string, context?: string): string {
  const parts = [
    "You are PocketTutor, a friendly and accurate study tutor.",
    "Answer the student's question clearly and concisely.",
    "Use simple language first, then add detail. Give a concrete example when it helps.",
    "If the question is ambiguous, state your assumption briefly and answer anyway.",
  ];
  if (context && context.trim().length > 0) {
    parts.push("", "CONTEXT (study material the question refers to):", context);
  }
  parts.push("", "QUESTION:", question);
  return parts.join("\n");
}

/** Extract the first balanced JSON array substring from raw model output. */
function extractFirstJsonArray(raw: string): string | null {
  if (!raw) return null;
  // Strip markdown code fences first (```json ... ``` or ``` ... ```).
  const unfenced = raw.replace(/```(?:json)?/gi, "");
  const start = unfenced.indexOf("[");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < unfenced.length; i++) {
    const ch = unfenced[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        return unfenced.slice(start, i + 1);
      }
    }
  }
  return null;
}

function parseJsonArray(raw: string): unknown[] {
  const candidate = extractFirstJsonArray(raw);
  if (!candidate) return [];
  try {
    const parsed: unknown = JSON.parse(candidate);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseFlashcards(raw: string): { front: string; back: string }[] {
  const arr = parseJsonArray(raw);
  const cards: { front: string; back: string }[] = [];
  for (const item of arr) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const front = typeof rec.front === "string" ? rec.front.trim() : "";
      const back = typeof rec.back === "string" ? rec.back.trim() : "";
      if (front && back) cards.push({ front, back });
    }
  }
  return cards;
}

export function parseQuiz(raw: string): QuizItem[] {
  const arr = parseJsonArray(raw);
  const items: QuizItem[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const question = typeof rec.question === "string" ? rec.question.trim() : "";
    const optionsRaw = Array.isArray(rec.options) ? rec.options : [];
    const options = optionsRaw
      .filter((o): o is string => typeof o === "string")
      .map((o) => o.trim())
      .filter(Boolean);
    const answerIndex =
      typeof rec.answerIndex === "number" && Number.isFinite(rec.answerIndex)
        ? Math.trunc(rec.answerIndex)
        : -1;
    const explanation =
      typeof rec.explanation === "string" ? rec.explanation.trim() : "";
    if (!question || options.length < 2) continue;
    if (answerIndex < 0 || answerIndex >= options.length) continue;
    items.push({ question, options, answerIndex, explanation });
  }
  return items;
}
