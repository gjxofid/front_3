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

/**
 * Seconds since the server produced this data. Uses the server's `fetchedAt`, not when the
 * browser received it: a CDN-cached response can already be some seconds old on arrival.
 * Falls back to the receive time if the phone's clock disagrees badly with the server's.
 */
export function dataAge(now: number, fetchedAt: number | undefined, receivedAt: number): number {
  if (!now) return 0;
  const recv = Math.max(0, (now - receivedAt) / 1000);
  if (!fetchedAt) return recv;
  const age = (now - fetchedAt) / 1000;
  return age < recv - 2 || age > recv + 120 ? recv : Math.max(0, age);
}
