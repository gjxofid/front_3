"use client";
// Our countdown assumes a train keeps moving; real ones wait at stations and get held. When the
// next refresh says "later than we counted", the time jumps up. We can't predict that, but we can
// say so: mark the arrival with how much it slipped, so the jump reads as a delay, not a bug.

import type { Arrival } from "@/lib/transit/types";

const seen = new Map<string, { eta: number; at: number }>();
const MIN_DELAY_SEC = 20; // smaller slips are normal noise in the source data

export function annotateDelays(arrivals: Arrival[], fetchedAt: number | undefined): Arrival[] {
  const at = fetchedAt ?? Date.now();
  return arrivals.map((a) => {
    if (a.etaSec === null || a.etaSource !== "exact") return a;
    const prev = seen.get(a.id);
    seen.set(a.id, { eta: a.etaSec, at });
    if (seen.size > 500) seen.delete(seen.keys().next().value as string);
    if (!prev || at <= prev.at) return a;
    const predicted = prev.eta - (at - prev.at) / 1000;
    const slip = Math.round(a.etaSec - Math.max(0, predicted));
    return slip >= MIN_DELAY_SEC ? { ...a, delayedSec: slip } : a;
  });
}
