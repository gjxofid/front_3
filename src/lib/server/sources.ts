// Upstream calls. Server-only: API keys live in environment variables and never reach the browser.
// The subway API is plain http, which a browser on an https page would block anyway.

import "server-only";
import { createTtlCache } from "./cache";
import { normalizeSubway } from "@/lib/transit/subway";
import { ageArrivals } from "@/lib/transit/eta";
import { parseBusBody, normalizeBusArrivals, normalizeBusStops } from "@/lib/transit/bus";
import { SourceError, type Arrival, type BusStop } from "@/lib/transit/types";
import { cleanStationName } from "@/lib/transit/station";
import { resolveStation, type Station } from "@/lib/transit/stations";
import stationList from "@/data/stations.json";

const STATIONS = stationList as Station[];

const TIMEOUT_MS = 8000;

function key(name: "SEOUL_SUBWAY_API_KEY" | "DATA_GO_KR_SERVICE_KEY"): string {
  const v = process.env[name];
  if (!v) throw new SourceError("BAD_KEY", `서버에 ${name} 환경변수가 설정되지 않았어요.`);
  return v;
}

async function getText(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    // Log the real cause (timeout, reset, DNS…) to the server log; the key is in the query string, so log the host only.
    const e = err as Error & { cause?: { code?: string } };
    console.error("[transit] fetch failed", new URL(url).host, e.name, e.cause?.code ?? e.message);
    throw new SourceError("UPSTREAM", "교통 정보 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  const body = await res.text();
  if (res.status === 401) throw new SourceError("BAD_KEY", "API 인증키가 올바르지 않아요.");
  if (!res.ok && !body.trim().startsWith("<") && !body.trim().startsWith("{")) {
    throw new SourceError("UPSTREAM", `교통 정보 서버 오류 (${res.status})`);
  }
  return body;
}

// Raw upstream payloads are cached; normalization runs per request so lag correction uses the current time.
const subwayCache = createTtlCache<unknown>({ ttlMs: 10_000, staleIfErrorMs: 120_000 });
/** A manual refresh may skip the cache, but never more often than this per station. */
const FORCED_MIN_AGE_MS = 3_000;
const busArrivalCache = createTtlCache<string>({ ttlMs: 10_000, staleIfErrorMs: 120_000 });
const stopCache = createTtlCache<string>({ ttlMs: 24 * 3600_000, max: 1000 });

export async function getSubwayArrivals(
  stationInput: string,
  lines?: string[],
  opts: { fresh?: boolean } = {},
): Promise<{ station: string; stationId: string | null; arrivals: Arrival[]; stale: boolean }> {
  const cleaned = cleanStationName(stationInput);
  // "천호" -> "천호(풍납토성)" etc.: use the name verified against the live API when we know the station
  const known = resolveStation(STATIONS, cleaned, lines);
  if (known?.realtime === false) {
    throw new SourceError("NO_DATA", `${known.name}역은 실시간 도착 정보가 제공되지 않는 역이에요 (서울시 구간만 제공).`);
  }
  const station = known?.apiName ?? cleaned;
  const { value, stale, storedAt } = await subwayCache.get(station, async () => {
    const url = `http://swopenapi.seoul.go.kr/api/subway/${key("SEOUL_SUBWAY_API_KEY")}/json/realtimeStationArrival/0/40/${encodeURIComponent(station)}`;
    const body = await getText(url);
    try { return JSON.parse(body); } catch { throw new SourceError("UPSTREAM", "지하철 정보 응답 형식이 예상과 달라요."); }
  }, opts.fresh ? { maxAgeMs: FORCED_MIN_AGE_MS } : undefined);
  const now = Date.now();
  // barvlDt counts from the upstream fetch; if that came from our cache, take the cache age off
  let arrivals = ageArrivals(normalizeSubway(value as Parameters<typeof normalizeSubway>[0], now), (now - storedAt) / 1000);
  // Two different stations share this name (양평): the API mixes them, so keep this station's lines
  const keep = known?.ambiguous ? known.lines : lines?.length ? lines : null;
  if (keep) arrivals = arrivals.filter((a) => keep.includes(a.lineId));
  return { station: known?.name ?? station, stationId: known?.id ?? null, arrivals, stale };
}

const BUS_BASE = "http://ws.bus.go.kr/api/rest/stationinfo";

export async function getBusArrivals(arsId: string, opts: { fresh?: boolean } = {}): Promise<{ arsId: string; stopName: string | null; arrivals: Arrival[]; stale: boolean }> {
  if (!/^\d{5}$/.test(arsId)) throw new SourceError("BAD_INPUT", "정류장 번호는 숫자 5자리예요.");
  const { value, stale, storedAt } = await busArrivalCache.get(arsId, () =>
    getText(`${BUS_BASE}/getStationByUid?serviceKey=${key("DATA_GO_KR_SERVICE_KEY")}&arsId=${arsId}`),
    opts.fresh ? { maxAgeMs: FORCED_MIN_AGE_MS } : undefined,
  );
  const items = parseBusBody(value);
  if (!items.length) throw new SourceError("NO_DATA", "해당 정류장의 도착 정보가 없어요.");
  // traTime counts from when the upstream answered; if that answer came from our cache, take its age off.
  const arrivals = ageArrivals(normalizeBusArrivals(items, storedAt), (Date.now() - storedAt) / 1000);
  return { arsId, stopName: items[0]?.stNm ?? null, arrivals, stale };
}

export async function searchBusStops(q: string): Promise<BusStop[]> {
  const term = q.trim();
  if (term.length < 2) throw new SourceError("BAD_INPUT", "두 글자 이상 입력해 주세요.");
  if (term.length > 30) throw new SourceError("BAD_INPUT", "검색어가 너무 길어요.");
  const { value } = await stopCache.get(`name:${term}`, () =>
    getText(`${BUS_BASE}/getStationByName?serviceKey=${key("DATA_GO_KR_SERVICE_KEY")}&stSrch=${encodeURIComponent(term)}`),
  );
  return normalizeBusStops(parseBusBody(value));
}

export async function nearbyBusStops(lat: number, lng: number, radius = 400): Promise<BusStop[]> {
  // Rough bounding box around Seoul and the capital area
  if (!(lat > 37.2 && lat < 37.8 && lng > 126.6 && lng < 127.3)) {
    throw new SourceError("BAD_INPUT", "서울 지역에서만 주변 정류장을 찾을 수 있어요.");
  }
  const r = Math.min(Math.max(Math.round(radius), 100), 1000);
  // ~100 m grid so nearby users share cache entries
  const la = lat.toFixed(3), ln = lng.toFixed(3);
  const { value } = await stopCache.get(`pos:${la},${ln},${r}`, () =>
    getText(`${BUS_BASE}/getStationByPos?serviceKey=${key("DATA_GO_KR_SERVICE_KEY")}&tmX=${ln}&tmY=${la}&radius=${r}`),
  );
  return normalizeBusStops(parseBusBody(value)).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
}
