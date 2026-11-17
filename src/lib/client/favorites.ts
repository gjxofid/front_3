"use client";
// Favourites live in this browser only (localStorage), shared across tabs and components
// through useSyncExternalStore. Same swappable idea as the Rootfolio demo: only this file
// knows where favourites are stored.

import { useSyncExternalStore, useCallback } from "react";

export type Favorite =
  | { kind: "subway"; id: string; name: string; lines: string[]; pin?: string }
  | { kind: "bus"; id: string; name: string; pin?: string }; // id = 5-digit arsId
// pin = the line/direction the user tapped to keep on top of the card (see pinKey in transit/board)

const KEY = "favorites-v1";
const MAX = 20;
const listeners = new Set<() => void>();
let cache: Favorite[] | null = null;

function isFavorite(x: unknown): x is Favorite {
  const f = x as Favorite;
  return !!f && typeof f.name === "string" && typeof f.id === "string" &&
    ((f.kind === "subway" && Array.isArray(f.lines)) || (f.kind === "bus" && /^\d{5}$/.test(f.id)));
}

function read(): Favorite[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(raw) ? raw.filter(isFavorite).slice(0, MAX) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Favorite[]) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: keep in memory */ }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; cb(); } }; // other tabs
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
}

const EMPTY: Favorite[] = [];
export const favKey = (f: Pick<Favorite, "kind" | "id">) => `${f.kind}:${f.id}`;

export function useFavorites() {
  // server render and first client render agree on "no favourites" (no hydration mismatch)
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  const has = useCallback((kind: Favorite["kind"], id: string) => list.some((f) => f.kind === kind && f.id === id), [list]);
  const toggle = useCallback((f: Favorite) => {
    const cur = read();
    const exists = cur.some((x) => favKey(x) === favKey(f));
    if (!exists && cur.length >= MAX) return false;
    write(exists ? cur.filter((x) => favKey(x) !== favKey(f)) : [...cur, f]);
    return true;
  }, []);
  const remove = useCallback((f: Pick<Favorite, "kind" | "id">) => write(read().filter((x) => favKey(x) !== favKey(f))), []);
  /** Put a removed favourite back where it was (undo). */
  const restore = useCallback((f: Favorite, index: number) => {
    const cur = read().filter((x) => favKey(x) !== favKey(f));
    if (cur.length >= MAX) return;
    write([...cur.slice(0, index), f, ...cur.slice(index)]);
  }, []);
  const clear = useCallback(() => write([]), []);
  /** Keep one line/direction at the top of this favourite's card; null goes back to "soonest first". */
  const setPin = useCallback((f: Pick<Favorite, "kind" | "id">, pin: string | null) => {
    write(read().map((x) => {
      if (favKey(x) !== favKey(f)) return x;
      const next = { ...x };
      if (pin) next.pin = pin;
      else delete next.pin;
      return next;
    }));
  }, []);
  return { list, has, toggle, remove, restore, clear, setPin, max: MAX };
}
