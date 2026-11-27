# PocketTutor — Offline-First AI Study Buddy

**Study help that works on a cheap phone with expensive data: PocketTutor routes every AI request to on-device or cloud inference — whichever fits the moment — and shows you the routing, live.**

Built for the **#BuildHybridAI 2026** hackathon with Firebase AI Logic hybrid inference.

## The problem

Millions of Indonesian students study on entry-level Android phones and pay for mobile data by the megabyte. Cloud-only AI tutors fail them twice: every question costs data they can't spare, and every question fails outright when the connection drops — on the bus, in a village with weak signal, or at home after the data quota runs out. On-device AI fixes the cost and the connectivity problem, but not every phone can run a local model, and some tasks genuinely need a bigger cloud model.

PocketTutor is built for that reality: **use the model on the phone whenever possible, fall back to the cloud gracefully when necessary, and never hide which one answered.**

## Features

| Feature | What it does | Hybrid mode | Why this mode |
| --- | --- | --- | --- |
| **Summarize** | Paste lesson text or notes, get a concise summary | `PREFER_ON_DEVICE` | Fast, free, and private on-device; cloud steps in when the device can't |
| **Flashcards** | Turn notes into flip cards (front/back), saveable as decks | `ON_DEVICE_ONLY` | Study material never leaves the phone — privacy by design, works fully offline |
| **Quiz** | Generate practice questions with answers and explanations | `CLOUD_ONLY` | Question quality matters most here, so it always uses the full cloud model |
| **Ask** | Chat-style Q&A about your lesson, with conversation context | `PREFER_ON_DEVICE` | Instant, data-free answers on-device; cloud fallback keeps it working everywhere |

## How hybrid inference works

PocketTutor uses **Firebase AI Logic**, which can run a prompt in three places:

- **On-device** — Gemini Nano via the browser / platform on-device APIs. No network, no data cost, private.
- **Cloud** — Gemini models hosted by Google, reached through Firebase AI Logic.
- **Hybrid routing** — each request declares how it should be served:
  - `PREFER_ON_DEVICE` — try the on-device model first; if it's unavailable or fails, transparently fall back to the cloud.
  - `ONLY_ON_DEVICE` — never send the request to the cloud. If no on-device model exists, the feature says so instead of leaking data.
  - `ONLY_IN_THE_CLOUD` — always use the cloud model (used by Quiz, where generation quality is the priority).

Every feature in PocketTutor pins its own mode (see the table above), so routing is a deliberate product decision per feature — not a global toggle.

### The Hybrid Console — proof, not promises

The right-hand panel of the app is the **Hybrid Console**: a live log of every inference request showing the feature, the requested mode, the mode that *actually* served it (color-coded: on-device = green, cloud = blue, mock = amber), the latency in milliseconds, and a **FALLBACK** flag whenever a request was served somewhere other than where it asked to go. Hybrid routing you can watch is hybrid routing you can trust — and it's the first thing we show in the demo.

Requests are protected with **Firebase App Check**, so the cloud endpoint only answers calls from the real app.

> **Mock mode:** until a Firebase project is connected (see Setup), PocketTutor runs against a clearly labeled local mock so the full UI — including the Hybrid Console — works end-to-end. Mock results are badged `mock` in amber everywhere they appear. No silent fakes.

## Setup

```bash
npm install
```

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. In the console, enable **AI Logic** (Firebase AI Logic) and **App Check** for your web app.
3. Paste your web app's `firebaseConfig` into **`src/config/firebase-config.ts`** — this is the *only* file you need to change. Until you do, the app runs in labeled mock mode.
4. Run it:

```bash
npm run dev      # development server
npm run build    # type-check + production build
npm run preview  # preview the production build
```

## Tech stack

- **Vite + TypeScript** (vanilla DOM UI — no framework, keeps the bundle tiny for cheap phones)
- **Firebase AI Logic** — hybrid on-device / cloud inference with per-request mode routing
- **Firebase App Check** — abuse protection for cloud inference
- **Local storage** — saved flashcard decks live on the device, available offline

## License

MIT — see [LICENSE](LICENSE).
