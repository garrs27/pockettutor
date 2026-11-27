/**
 * Hybrid Console — in-memory event store for inference calls.
 *
 * Every inference (on-device / cloud / mock, success or error) is recorded
 * here exactly once by `runInference`. The UI subscribes to render the
 * Hybrid Console panel; this module itself has no DOM code.
 */

export interface LogEntry {
  id: number;
  ts: number;
  feature: string;
  requestedMode: string;
  actualMode: "on-device" | "cloud" | "mock";
  latencyMs: number;
  fellBack: boolean;
  status: "ok" | "error";
  note?: string;
}

type Listener = (entries: LogEntry[]) => void;

const entries: LogEntry[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

const MAX_ENTRIES = 200;

function notify(): void {
  const snapshot = [...entries];
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // A broken listener must never break logging.
    }
  }
}

export function logInference(e: Omit<LogEntry, "id" | "ts">): LogEntry {
  const entry: LogEntry = {
    ...e,
    id: nextId++,
    ts: Date.now(),
  };
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) {
    entries.splice(0, entries.length - MAX_ENTRIES);
  }
  notify();
  return entry;
}

export function getEntries(): LogEntry[] {
  return [...entries];
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  // Emit current state immediately so late subscribers are in sync.
  try {
    fn([...entries]);
  } catch {
    // ignore
  }
  return () => {
    listeners.delete(fn);
  };
}

export function clearLog(): void {
  entries.length = 0;
  notify();
}
