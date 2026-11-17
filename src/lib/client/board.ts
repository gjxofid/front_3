"use client";
// Fetches every favourite in ONE query so the whole board updates at once:
// cards resize and reorder together on each refresh instead of jumping one by one.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Arrival } from "@/lib/transit/types";
import { fetchJson } from "./api";
import { favKey, type Favorite } from "./favorites";
import { annotateDelays } from "./delay";

/** Subway quota is 1,000 calls/day, so refresh every 30 s (the countdown fills the gaps). */
export const REFRESH_MS = 30_000;

export type CardResult =
  | { ok: true; arrivals: Arrival[]; stale: boolean; fetchedAt?: number }
  | { ok: false; message: string };

export async function fetchArrivals(fav: Pick<Favorite, "kind" | "id">, signal?: AbortSignal) {
  const url = fav.kind === "subway"
    ? `/api/subway/arrivals?station=${encodeURIComponent(fav.id)}`
    : `/api/bus/arrivals?arsId=${encodeURIComponent(fav.id)}`;
  return fetchJson<{ arrivals: Arrival[]; stale: boolean; fetchedAt?: number }>(url, signal);
}

export function useBoard(list: Favorite[]) {
  return useQuery({
    queryKey: ["board", list.map(favKey).sort()],
    queryFn: async ({ signal }) => {
      const settled = await Promise.allSettled(list.map((f) => fetchArrivals(f, signal)));
      const out: Record<string, CardResult> = {};
      settled.forEach((r, i) => {
        out[favKey(list[i])] = r.status === "fulfilled"
          ? { ok: true, arrivals: annotateDelays(r.value.arrivals, r.value.fetchedAt), stale: r.value.stale, fetchedAt: r.value.fetchedAt }
          : { ok: false, message: (r.reason as Error)?.message ?? "정보를 불러오지 못했어요." };
      });
      return out;
    },
    enabled: list.length > 0,
    refetchInterval: REFRESH_MS,
    // coming back from the background: refresh right away, however recent the last fetch looks
    refetchOnWindowFocus: "always",
    placeholderData: keepPreviousData,
    retry: false,
  });
}
