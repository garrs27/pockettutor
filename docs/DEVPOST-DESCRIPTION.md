# PocketTutor — Offline-First AI Study Buddy

**PocketTutor puts an AI tutor on the phones Indonesian students actually own — entry-level Android devices on prepaid data — by answering on-device whenever it can, falling back to the cloud only when it must, and proving every routing decision live on screen in the Hybrid Console.**

## Inspiration / the problem

Indonesia has tens of millions of students, and for most of them "going online to study" means a cheap Android phone and a prepaid data quota that has to last the month. Cloud-only AI study tools fail these students in two ways at once: every question burns data they can't spare, and the moment the signal drops — on the bus home, in a village with one bar of coverage, at night after the quota runs out — the tutor simply stops existing.

We asked: what if the tutor lived on the phone first, and treated the cloud as a backup instead of a lifeline? That's PocketTutor.

## What it does

PocketTutor turns any lesson text or set of notes into four study tools:

- **Summarize** — paste lesson text, get a TL;DR, the key points, and the one thing to remember.
- **Flashcards** — your notes become flip cards you can tap through and save as decks on the device, ready for offline review.
- **Quiz** — five practice questions generated from your material, with instant right/wrong feedback and explanations.
- **Ask** — a chat-style tutor you can question about your lesson, with conversation context.

The interface is deliberately lightweight — vanilla TypeScript, no heavy framework — because the target device is a phone that costs less than a textbook bundle.

## How Firebase AI Logic makes it work

Firebase AI Logic is the core of PocketTutor, not an integration detail. Every feature declares **its own inference mode**, chosen for a product reason:

| Feature | Mode | Why |
| --- | --- | --- |
| Summarize | `PREFER_ON_DEVICE` | Summaries should be instant and free. On-device first; the cloud quietly steps in on devices that can't run a local model. |
| Flashcards | `ON_DEVICE_ONLY` | A student's notes are private, and flashcards are for reviewing on the bus with no signal. This feature **never** sends data to the cloud — if there's no on-device model, it says so instead of leaking the request. |
| Quiz | `CLOUD_ONLY` | Good quiz questions — plausible distractors, real explanations — are the hardest generation task here, so Quiz always uses the full cloud model for quality. |
| Ask | `PREFER_ON_DEVICE` | Questions are frequent and short; on-device answers cost zero data and feel instant, with cloud fallback keeping the tutor available everywhere. |

Three properties of Firebase AI Logic make this design possible:

1. **Per-request hybrid routing.** Each call chooses `PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, or `ONLY_IN_THE_CLOUD` — so routing becomes a per-feature product decision, not an app-wide compromise.
2. **Graceful fallback.** When a request prefers on-device but the device can't serve it, Firebase AI Logic falls back to the cloud model instead of failing — the student still gets an answer.
3. **App Check.** Cloud inference is protected by Firebase App Check, so the endpoint only answers requests from the real app.

### The Hybrid Console: routing you can watch

Hybrid inference is invisible by default — and invisible claims are easy to doubt. So PocketTutor ships with a **Hybrid Console**: a live panel that logs every inference request with its feature, the mode it *requested*, the mode that *actually* served it (on-device in green, cloud in blue, mock in amber), its latency in milliseconds, and a **FALLBACK** flag whenever reality differed from the request. In the first 30 seconds of our demo you can watch a Summarize request land on-device, a Quiz request go to the cloud, and a Flashcards request refuse to leave the phone. The console is the proof.

## How we built it

- **Vite + TypeScript** with a vanilla DOM UI — no framework — to keep the bundle small enough for low-end phones and slow connections.
- A thin **inference layer** wraps Firebase AI Logic: features call one `runInference({ feature, mode, prompt })` function, which handles routing, timing, fallback detection, and logging to the Hybrid Console.
- **Structured prompts + tolerant parsers** turn raw model output into flashcards and quizzes (strict-JSON prompts, with parsers that survive code fences and stray prose).
- **Local storage** keeps saved flashcard decks on the device, so review works fully offline.
- Until a Firebase project is connected, the app runs in a **clearly labeled mock mode** — every mock result is badged amber in the UI and the console — so the complete experience, including routing proof, can be demoed end-to-end with zero setup. Connecting a real project means pasting one `firebaseConfig` into one file.

## Challenges

The honest one: **on-device availability varies wildly by device.** Gemini Nano-class models exist on some phones and browsers and not others, and the cheap phones PocketTutor targets are exactly the ones least likely to have them. We couldn't design for "on-device works" — we had to design for "on-device *maybe* works." That constraint produced the two best decisions in the app: per-feature modes (Flashcards can refuse the cloud on principle; Quiz doesn't pretend on-device is good enough) and **visible, graceful fallback** — when a request falls back, the student still gets their answer, and the Hybrid Console shows exactly what happened instead of hiding it. A fallback you can see is a feature; a failure you can't is a bug report waiting to happen.

## What's next

- **Deck sharing** between classmates over local connections, so one student's flashcards help the whole study group — still zero data cost.
- **Spaced repetition scheduling** for saved decks, stored on-device.
- **Bahasa Indonesia UI** alongside English, and prompts tuned per school subject (mathematics, biology, history).
- **Offline lesson packs**: teachers publish a topic pack once; students download it on school Wi-Fi and study all week with no data at all.
- Deeper on-device coverage as more entry-level devices ship with local model support — PocketTutor's routing is already built to take advantage of every phone that gains it, with no code changes.
