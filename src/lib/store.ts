/**
 * Firestore deck persistence — fully guarded.
 *
 * Placeholder config (or any Firestore failure) → functions no-op
 * gracefully: `saveDeck` returns false, `listDecks` returns [].
 * No auth wall: decks are stored in the top-level "decks" collection.
 */

import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";
import { app, isPlaceholder } from "./firebase";

let db: Firestore | null = null;

function getDb(): Firestore | null {
  if (isPlaceholder || !app) return null;
  if (db) return db;
  try {
    db = getFirestore(app);
    return db;
  } catch (err) {
    console.warn("[PocketTutor] Firestore init failed:", err);
    return null;
  }
}

export async function saveDeck(
  name: string,
  cards: { front: string; back: string }[],
): Promise<boolean> {
  const firestore = getDb();
  if (!firestore) return false;
  try {
    await addDoc(collection(firestore, "decks"), {
      name,
      cards,
      count: cards.length,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn("[PocketTutor] saveDeck failed:", err);
    return false;
  }
}

export async function listDecks(): Promise<
  { id: string; name: string; count: number }[]
> {
  const firestore = getDb();
  if (!firestore) return [];
  try {
    const snap = await getDocs(collection(firestore, "decks"));
    const decks: { id: string; name: string; count: number }[] = [];
    snap.forEach((doc) => {
      const data = doc.data() as Record<string, unknown>;
      const cards = Array.isArray(data.cards) ? data.cards : [];
      const count =
        typeof data.count === "number" ? data.count : cards.length;
      decks.push({
        id: doc.id,
        name: typeof data.name === "string" ? data.name : "Untitled deck",
        count,
      });
    });
    return decks;
  } catch (err) {
    console.warn("[PocketTutor] listDecks failed:", err);
    return [];
  }
}
