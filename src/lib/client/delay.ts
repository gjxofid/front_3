"use client";
// Reconcile each refresh with what the screen was already counting down.
//
// The subway source repeats the same remaining time for 30-50 s until a train reports a new
// position, and different server instances can answer a little differently. So a refresh that
// brings no new position must not push the time back up: we keep counting down from the first
// report. When the position does change, the new time wins — and if it is clearly later than
// our countdown, that is a real hold-up, labelled "지연 +N초".

import type { Arrival } from "@/lib/transit/types";

interface Seen { eta: number; at: number; pos: string }
const seen = new Map<string, Seen>();
const MIN_DELAY_SEC = 20; // smaller slips are normal noise in the source data

const posKey = (a: Arrival) => `${a.status}|${a.stopsAway ?? ""}|${a.at ?? ""}`;

export function annotateDelays(arrivals: Arrival[], fetchedAt: number | undefined): Arrival[] {
  const at = fetchedAt ?? Date.now();
  const out = arrivals.map((a) => {
    if (a.etaSec === null || a.etaSource !== "exact") return a;
    const pos = posKey(a);
    const prev = seen.get(a.id);
    if (!prev || at <= prev.at) {
      seen.set(a.id, { eta: a.etaSec, at, pos });
      return a;
    }
    const predicted = Math.max(0, prev.eta - (at - prev.at) / 1000);
    if (pos === prev.pos) {
      // nothing new about where the train is: keep the countdown we were showing
      if (a.etaSec > predicted) return { ...a, etaSec: Math.round(predicted) };
      seen.set(a.id, { eta: a.etaSec, at, pos });
      return a;
    }
    seen.set(a.id, { eta: a.etaSec, at, pos });
    const slip = Math.round(a.etaSec - predicted);
    return slip >= MIN_DELAY_SEC ? { ...a, delayedSec: slip } : a;
  });
  if (seen.size > 500) for (const k of [...seen.keys()].slice(0, seen.size - 500)) seen.delete(k);
  return out;
}
