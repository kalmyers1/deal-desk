/**
 * Saves live in the browser's IndexedDB (SPEC section 3). A save is the seed
 * and the list of actions, with a format version, so it is small and can be
 * exported as a file and imported on another computer.
 */
import { openDB } from "idb";
import type { SaveFile } from "../game";

const DATABASE = "deal-desk";
const STORE = "saves";
const AUTOSAVE = "autosave";

async function database() {
  return openDB(DATABASE, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
  });
}

export async function storeAutosave(save: SaveFile): Promise<void> {
  const db = await database();
  await db.put(STORE, save, AUTOSAVE);
  db.close();
}

export async function loadAutosave(): Promise<unknown> {
  const db = await database();
  const value: unknown = await db.get(STORE, AUTOSAVE);
  db.close();
  return value ?? null;
}

export async function clearAutosave(): Promise<void> {
  const db = await database();
  await db.delete(STORE, AUTOSAVE);
  db.close();
}
