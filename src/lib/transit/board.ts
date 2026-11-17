// Pure helpers for the favourites board: group arrivals, pick each card's size tier, order cards.
// Kept free of React so they are unit-tested (tests/board.test.ts).

import type { Arrival } from "./types";
import { byEta, tierOf, type Tier } from "./eta";

export interface ArrivalGroup {
  key: string;
  line: string;
  lineId: string;
  lineColor: string;
  direction: string;
  mode: Arrival["mode"];
  /** Soonest first; at most two (this train/bus and the next). */
  next: Arrival[];
}

/** One row per line + direction (subway) or per route (bus), soonest group first. */
export function groupArrivals(arrivals: Arrival[]): ArrivalGroup[] {
  const map = new Map<string, ArrivalGroup>();
  for (const a of [...arrivals].sort(byEta)) {
    const key = a.mode === "bus" ? a.lineId : `${a.lineId}|${a.direction}`;
    let g = map.get(key);
    if (!g) {
      g = { key, line: a.line, lineId: a.lineId, lineColor: a.lineColor, direction: a.direction, mode: a.mode, next: [] };
      map.set(key, g);
    }
    if (g.next.length < 2) g.next.push(a);
  }
  return [...map.values()].sort((x, y) => byEta(x.next[0], y.next[0]));
}

/**
 * What a pin remembers. Subway: line + the side of the platform ("역삼방면"), not the
 * destination, because trains on the same side alternate destinations (성수행, 신도림행…).
 * Bus: the route.
 */
export function pinKey(g: Pick<ArrivalGroup, "mode" | "lineId" | "direction">): string {
  if (g.mode === "bus") return `bus:${g.lineId}`;
  const side = g.direction.split("·").pop()!.trim();
  return `${g.lineId}|${side}`;
}

/** Pinned groups first (soonest of them first), everything else after in its usual order. */
export function applyPin(groups: ArrivalGroup[], pin: string | undefined): ArrivalGroup[] {
  if (!pin) return groups;
  const on = groups.filter((g) => pinKey(g) === pin);
  return on.length ? [...on, ...groups.filter((g) => pinKey(g) !== pin)] : groups;
}

const TIER_RANK: Record<Tier, number> = { imminent: 0, soon: 1, later: 2 };

/** A card's tier is its soonest arrival's tier; cards without data go last as "later". */
export function cardTier(groups: ArrivalGroup[]): Tier {
  const first = groups[0]?.next[0];
  return first ? tierOf(first) : "later";
}

/**
 * Order cards: by tier, then by soonest arrival. Ties keep the user's own order (stable sort),
 * so cards don't shuffle when nothing meaningful changed.
 */
export function orderCards<T extends { tier: Tier; groups: ArrivalGroup[] }>(cards: T[]): T[] {
  const eta = (c: T) => {
    const a = c.groups[0]?.next[0];
    if (!a || a.status === "ended" || a.status === "waiting") return Infinity;
    return a.status === "arrived" ? -2 : a.status === "arriving" ? -1 : a.etaSec ?? Infinity;
  };
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => TIER_RANK[a.c.tier] - TIER_RANK[b.c.tier] || eta(a.c) - eta(b.c) || a.i - b.i)
    .map((x) => x.c);
}

/**
 * Subway countdown speed between refreshes. The source repeats the same "남은 시간" for 30-50 s
 * while a train sits at a station, so counting down 1 s per second made every refresh jump back
 * up (up to 15 s, 70 of 82 refreshes in the 강남 recording). At 1/4 speed the jumps are at most
 * ~4 s and the average error is the same (36 vs 38 s): see docs/eta-accuracy.md.
 */
export const SUBWAY_COUNTDOWN_RATE = 0.25;

/**
 * Seconds left now, counting down from the value we got `elapsedSec` ago.
 * Estimated times ("약 3분", guessed from "[3]번째 전역") stay put until the next refresh.
 * Exact subway times count down slowly (see above); bus times in real seconds.
 */
export function liveEta(
  a: Pick<Arrival, "etaSec" | "status"> & { etaSource?: Arrival["etaSource"]; mode?: Arrival["mode"] },
  elapsedSec: number,
): number | null {
  if (a.etaSec === null || a.status === "ended" || a.status === "waiting") return a.etaSec;
  if (a.etaSource === "estimated") return a.etaSec;
  const rate = a.mode === "subway" ? SUBWAY_COUNTDOWN_RATE : 1;
  return Math.max(0, Math.round(a.etaSec - elapsedSec * rate));
}
