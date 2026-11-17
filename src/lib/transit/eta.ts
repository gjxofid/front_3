// Arrival-time helpers shared by the server normalizers and the UI.

import type { Arrival } from "./types";

/** Card size tiers for the favourites screen. */
export type Tier = "imminent" | "soon" | "later";

export const IMMINENT_SEC = 3 * 60;
export const SOON_SEC = 10 * 60;

export function tierOf(a: Pick<Arrival, "etaSec" | "status">): Tier {
  if (a.status === "arrived" || a.status === "arriving") return "imminent";
  if (a.etaSec === null || a.status === "ended" || a.status === "waiting") return "later";
  if (a.etaSec <= IMMINENT_SEC) return "imminent";
  if (a.etaSec <= SOON_SEC) return "soon";
  return "later";
}

/** "곧 도착", "2분 30초", "12분" — what the user reads first. */
export function formatEta(a: Pick<Arrival, "etaSec" | "status" | "etaSource"> & { message?: string }): string {
  if (a.status === "ended") return "운행 종료";
  if (a.status === "waiting") return "출발 대기";
  if (a.status === "arrived") return "도착";
  if (a.status === "arriving") return a.message && /진입/.test(a.message) ? "진입 중" : "곧 도착";
  if (a.etaSec === null) return "정보 없음";
  // the countdown ran out but the source hasn't confirmed yet: shown as 도착 with an 예상 tag (isExpectedArrival)
  if (a.etaSec === 0) return "도착";
  if (a.etaSec < 60) return "곧 도착";
  const min = Math.floor(a.etaSec / 60);
  const sec = a.etaSec % 60;
  const prefix = a.etaSource === "estimated" ? "약 " : "";
  if (min >= 5 || a.etaSource === "estimated") return `${prefix}${min}분`;
  return sec ? `${min}분 ${sec}초` : `${min}분`;
}

/** Earliest arrival first; unknown and ended go last. */
export function byEta(a: Arrival, b: Arrival): number {
  const rank = (x: Arrival) =>
    x.status === "ended" ? 3 : x.status === "waiting" || x.etaSec === null ? 2 : x.status === "arrived" || x.status === "arriving" ? 0 : 1;
  const r = rank(a) - rank(b);
  if (r) return r;
  return (a.etaSec ?? Infinity) - (b.etaSec ?? Infinity);
}

/**
 * Count arrivals down by `ageSec`: for sources whose times are relative to when *they* were
 * fetched (bus traTime), served from a cache that is `ageSec` old.
 */
export function ageArrivals<T extends { etaSec: number | null; status: string }>(list: T[], ageSec: number): T[] {
  if (ageSec <= 0) return list;
  return list.map((a) =>
    a.etaSec === null || a.status === "ended" || a.status === "waiting"
      ? a
      : { ...a, etaSec: Math.max(0, Math.round(a.etaSec - ageSec)) },
  );
}

/**
 * Our countdown reached 0 but the source has not said "도착" yet. Shown as "도착" (the user's
 * request) with a small 예상 tag: a held train would otherwise look like it had already arrived.
 */
export function isExpectedArrival(a: Pick<Arrival, "status">, liveEtaSec: number | null): boolean {
  return a.status !== "arrived" && a.status !== "ended" && a.status !== "waiting" && liveEtaSec === 0;
}
