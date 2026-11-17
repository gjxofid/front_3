"use client";
// One shared 1-second clock for every countdown on the page (one timer, not one per card).

import { useSyncExternalStore } from "react";

let now = 0;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  subs.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => { now = Date.now(); subs.forEach((f) => f()); }, 1000);
  }
  return () => {
    subs.delete(cb);
    if (!subs.size) { clearInterval(timer); timer = undefined; }
  };
}

export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now || (now = Date.now()), () => 0);
}
