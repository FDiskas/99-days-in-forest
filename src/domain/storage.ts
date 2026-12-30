import { DAY_SECONDS } from "./constants";
import { migrateSave, type StoredState } from "./migration";
import type { State } from "./types";
export const SAVE_KEY = "forest99:save:v1";
export const RECORD_KEY = "forest99:record:v1";
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function readSave(storage: Store): State | null {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const state = migrateSave(JSON.parse(raw) as StoredState);
    if (
      !state ||
      state.dead ||
      state.player.hp <= 0 ||
      !Number.isFinite(state.seed) ||
      !Number.isFinite(state.elapsed)
    )
      return null;
    return state;
  } catch {
    return null;
  }
}
export function saveGame(storage: Store, state: State): boolean {
  try {
    if (state.dead) {
      storage.removeItem(SAVE_KEY);
      return true;
    }
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
export function readRecord(storage: Store): number {
  try {
    return Math.max(0, Number(storage.getItem(RECORD_KEY)) || 0);
  } catch {
    return 0;
  }
}
export function recordGame(storage: Store, elapsed: number) {
  const days = Math.floor(elapsed / DAY_SECONDS);
  try {
    const best = Math.max(days, readRecord(storage));
    storage.setItem(RECORD_KEY, String(best));
    return best;
  } catch {
    return days;
  }
}
export function deleteSave(storage: Store) {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    /* storage unavailable */
  }
}
