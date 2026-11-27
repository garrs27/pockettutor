/**
 * Hybrid Console — the live proof panel for PocketTutor's hybrid routing.
 *
 * Subscribes to src/lib/console-log.ts and renders every inference call as
 * a table row: time, feature, requested mode, the mode that ACTUALLY served
 * the request (color-coded), latency, and a FALLBACK flag when a request
 * was served somewhere other than where it asked to go.
 */

import { subscribe, clearLog } from "../lib/console-log";
import type { LogEntry } from "../lib/console-log";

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

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function renderRow(entry: LogEntry): HTMLTableRowElement {
  const row = el("tr");

  row.appendChild(el("td", undefined, formatTime(entry.ts)));
  row.appendChild(el("td", undefined, entry.feature));
  row.appendChild(el("td", undefined, entry.requestedMode));

  const actualCell = el("td");
  const chip = el("span", `mode-chip ${entry.actualMode}`, entry.actualMode);
  actualCell.appendChild(chip);
  row.appendChild(actualCell);

  row.appendChild(el("td", undefined, `${Math.round(entry.latencyMs)} ms`));

  const flagCell = el("td");
  if (entry.fellBack) {
    flagCell.appendChild(el("span", "fallback-chip", "FALLBACK"));
  }
  if (entry.status === "error") {
    const err = el("span", "status-error", "ERROR");
    if (flagCell.childNodes.length > 0) flagCell.appendChild(document.createTextNode(" "));
    flagCell.appendChild(err);
  }
  row.appendChild(flagCell);

  const noteCell = el("td", "note-cell", entry.note ?? "");
  row.appendChild(noteCell);

  return row;
}

function renderEntries(tbody: HTMLTableSectionElement, emptyEl: HTMLElement, entries: LogEntry[]): void {
  tbody.replaceChildren();
  // Newest first — the latest routing decision is what the demo talks about.
  const ordered = [...entries].reverse();
  for (const entry of ordered) {
    tbody.appendChild(renderRow(entry));
  }
  emptyEl.hidden = entries.length > 0;
}

/**
 * Creates the Hybrid Console panel. Returns the root element to mount.
 * The panel subscribes immediately and stays live for the app's lifetime.
 */
export function createHybridConsole(): HTMLElement {
  const card = el("section", "card console-card");
  card.setAttribute("aria-label", "Hybrid Console");

  const header = el("div", "console-header");
  header.appendChild(el("h2", undefined, "Hybrid Console"));
  const clearBtn = el("button", "console-clear-btn", "Clear");
  clearBtn.type = "button";
  clearBtn.addEventListener("click", () => clearLog());
  header.appendChild(clearBtn);
  card.appendChild(header);

  card.appendChild(
    el(
      "p",
      "console-subtitle",
      "Every AI request, routed live: on-device when possible, cloud when needed. This log is the proof.",
    ),
  );

  const emptyEl = el(
    "div",
    "console-empty",
    "No inference calls yet. Run Summarize, Flashcards, Quiz, or Ask and watch the routing happen here.",
  );
  card.appendChild(emptyEl);

  const wrap = el("div", "console-table-wrap");
  const table = el("table", "console-table");
  const thead = el("thead");
  const headRow = el("tr");
  for (const label of ["Time", "Feature", "Requested", "Actual", "Latency", "Flags", "Note"]) {
    headRow.appendChild(el("th", undefined, label));
  }
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = el("tbody");
  table.appendChild(tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);

  subscribe((entries) => renderEntries(tbody, emptyEl, entries));

  return card;
}
