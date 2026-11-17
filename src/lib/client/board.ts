"use client";
// Fetches every favourite in ONE query so the whole board updates at once:
// cards resize and reorder together on each refresh instead of jumping one by one.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Arrival } from "@/lib/transit/types";
import { fetchJson } from "./api";
import { favKey, type Favorite } from "./favorites";

/** Subway quota is 1,000 calls/day, so refresh every 30 s (the countdown fills the gaps). */
export const REFRESH_MS = 30_000;

export type CardResult =
  | { ok: true; arrivals: Arrival[]; stale: boolean; fetchedAt?: number }
  | { ok: false; message: string };

export async function fetchArrivals(fav: Pick<Favorite, "kind" | "id">, signal?: AbortSignal, fresh = false) {
  const url = (fav.kind === "subway"
    ? `/api/subway/arrivals?station=${encodeURIComponent(fav.id)}`
    : `/api/bus/arrivals?arsId=${encodeURIComponent(fav.id)}`) + (fresh ? "&fresh=1" : "");
  return fetchJson<{ arrivals: Arrival[]; stale: boolean; fetchedAt?: number }>(url, signal);
}

/**
 * The refresh button asks for the newest data (skipping the server and CDN caches); the automatic
 * 30-second refresh may be served from them. One flag, read by the next fetch.
 */
let wantFresh = false;
export function markFresh() { wantFresh = true; }
function takeFresh() { const f = wantFresh; wantFresh = false; return f; }

export function useBoard(list: Favorite[]) {
  return useQuery({
    queryKey: ["board", list.map(favKey).sort()],
    queryFn: async ({ signal }) => {
      const fresh = takeFresh();
      const settled = await Promise.allSettled(list.map((f) => fetchArrivals(f, signal, fresh)));
      const out: Record<string, CardResult> = {};
      settled.forEach((r, i) => {
        out[favKey(list[i])] = r.status === "fulfilled"
          ? { ok: true, arrivals: r.value.arrivals, stale: r.value.stale, fetchedAt: r.value.fetchedAt }
          : { ok: false, message: (r.reason as Error)?.message ?? "정보를 불러오지 못했어요." };
      });
      return out;
    },
    enabled: list.length > 0,
    refetchInterval: REFRESH_MS,
    // coming back from the background: refresh right away, however recent the last fetch looks
    // Back in the app: fetch right away, unless we fetched under 10 s ago (quick app switching
    // would only re-download the same data and reset the countdown).
    refetchOnWindowFocus: (q) => (Date.now() - q.state.dataUpdatedAt > 10_000 ? "always" : false),
    placeholderData: keepPreviousData,
    retry: false,
  });
}
