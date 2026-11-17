// Normalizes the Seoul real-time subway arrival API (realtimeStationArrival, JSON).
//
// Two things the raw data needs, both confirmed against real responses:
// 1. `barvlDt` (seconds to arrival) is often "0" even for trains two stations away,
//    so timing is estimated from `arvlCd` and the message text when it is missing.
// 2. Data can be old. Per the API notice, the gap between `recptnDt`
//    (when the data was generated) and now must be subtracted from the arrival time.
// 3. Some lines report `recptnDt` ahead of real time (Sinbundang was ~4 min fast in a
//    live check), so a future timestamp is treated as "now": lag 0, never negative.

import { subwayLine } from "./lines";
import { SourceError, type Arrival, type ArrivalStatus, type EtaSource } from "./types";

interface RawSubwayRow {
  subwayId: string;
  updnLine: string;
  trainLineNm: string;
  statnNm: string;
  btrainSttus?: string | null;
  barvlDt: string;
  btrainNo: string;
  bstatnNm?: string | null;
  recptnDt: string;
  arvlMsg2: string;
  arvlMsg3?: string | null;
  arvlCd: string;
  lstcarAt?: string | null;
  /** e.g. "02004성수0": direction, order, stations away (3 digits), destination, express flag. */
  ordkey?: string | null;
}

/**
 * How many stations away the train is. `ordkey` carries it for every row (checked against
 * "[N]번째 전역" messages and the line maps); fall back to the arrival code and the message.
 */
export function subwayStopsAway(r: Pick<RawSubwayRow, "ordkey" | "arvlCd" | "arvlMsg2">): number | null {
  if (r.arvlCd === "0" || r.arvlCd === "1") return 0;
  const fromKey = r.ordkey?.match(/^\d{2}(\d{3})/);
  if (fromKey) return Number(fromKey[1]);
  if (r.arvlCd === "3" || r.arvlCd === "4" || r.arvlCd === "5") return 1;
  const fromMsg = r.arvlMsg2.match(/\[(\d+)\]번째 전역/);
  return fromMsg ? Number(fromMsg[1]) : null;
}

interface RawSubwayResponse {
  errorMessage?: { code: string; message: string };
  // error responses put these at the top level instead
  code?: string;
  message?: string;
  realtimeArrivalList?: RawSubwayRow[];
}

/** Seconds per station used when only "N stations away" is known. */
const SEC_PER_STATION = 120;
/** Data older than this is shown with a warning. */
const STALE_SEC = 10 * 60;

/** recptnDt is Korea time without an offset: "2026-11-17 19:12:56". */
export function parseKst(s: string): number {
  const iso = s.trim().replace(" ", "T") + "+09:00";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? NaN : t;
}

/** Raw timing before lag correction, or null when the train already left. */
function rawTiming(r: RawSubwayRow): { sec: number | null; source: EtaSource; status: ArrivalStatus } | null {
  const given = Number(r.barvlDt);
  const code = r.arvlCd;

  if (code === "2") return null; // 출발: already leaving this station
  if (code === "0") return { sec: 15, source: "estimated", status: "arriving" }; // 진입
  if (code === "1") return { sec: 0, source: "estimated", status: "arrived" };   // 도착

  if (given > 0) return { sec: given, source: "exact", status: "approaching" };

  if (code === "3") return { sec: 90, source: "estimated", status: "approaching" };  // 전역 출발
  if (code === "4") return { sec: 120, source: "estimated", status: "approaching" }; // 전역 진입
  if (code === "5") return { sec: 150, source: "estimated", status: "approaching" }; // 전역 도착

  const stations = r.arvlMsg2.match(/\[(\d+)\]번째 전역/);
  if (stations) return { sec: Number(stations[1]) * SEC_PER_STATION, source: "estimated", status: "running" };
  const minutes = r.arvlMsg2.match(/(\d+)분\s*후/);
  if (minutes) return { sec: Number(minutes[1]) * 60, source: "estimated", status: "running" };

  return { sec: null, source: "unknown", status: "running" };
}

/**
 * Measured live (강남, 2026-11-17): `recptnDt` is re-stamped every ~16 s, but `barvlDt` keeps the
 * same value for 30-50 s until the train reports a new position. Treating recptnDt as "when
 * barvlDt was true" made every refresh jump the time back up. So the countdown is anchored to the
 * first time we saw this train with this exact position/value; `anchors` keeps those first sightings.
 */
export type AnchorStore = Map<string, number>;

const anchorKey = (r: RawSubwayRow) =>
  `${r.subwayId}|${r.btrainNo}|${r.updnLine}|${r.barvlDt}|${r.arvlCd}|${r.arvlMsg3 ?? ""}`;

function anchoredObservedAt(r: RawSubwayRow, observedAt: number, anchors?: AnchorStore): number {
  if (!anchors) return observedAt;
  const k = anchorKey(r);
  const first = anchors.get(k);
  if (first !== undefined && first <= observedAt) return first;
  anchors.set(k, observedAt);
  return observedAt;
}

/** Drop sightings older than `maxAgeMs` so the store stays small on a long-lived server. */
export function pruneAnchors(anchors: AnchorStore, now: number, maxAgeMs = 15 * 60_000) {
  for (const [k, t] of anchors) if (now - t > maxAgeMs) anchors.delete(k);
}

export function normalizeSubway(json: RawSubwayResponse, now: number, anchors?: AnchorStore): Arrival[] {
  const code = json.errorMessage?.code ?? json.code;
  if (code === "INFO-200") throw new SourceError("NO_DATA", "해당 역의 도착 정보가 없어요. 역 이름을 확인해 주세요.");
  if (code && code.startsWith("ERROR") ) throw new SourceError("UPSTREAM", json.errorMessage?.message ?? json.message ?? "지하철 정보를 불러오지 못했어요.");
  if (code && code !== "INFO-000") throw new SourceError("UPSTREAM", json.errorMessage?.message ?? json.message ?? "지하철 정보를 불러오지 못했어요.");

  const rows = json.realtimeArrivalList ?? [];
  const out: Arrival[] = [];
  for (const r of rows) {
    const timing = rawTiming(r);
    if (!timing) continue;

    const parsed = parseKst(r.recptnDt);
    const stamped = Number.isNaN(parsed) ? now : Math.min(parsed, now); // clock skew: never in the future
    const observedAt = anchoredObservedAt(r, stamped, anchors);
    const lagSec = Math.max(0, Math.round((now - observedAt) / 1000));

    // A train shown as "arriving" in data that is over 90s old has most likely left.
    if ((timing.status === "arriving" || timing.status === "arrived") && lagSec > 90) continue;

    const etaSec = timing.sec === null ? null : Math.max(0, timing.sec - lagSec);
    const line = subwayLine(r.subwayId);
    out.push({
      id: `${r.subwayId}-${r.btrainNo}-${r.updnLine}`,
      mode: "subway",
      line: line.name,
      lineId: r.subwayId,
      lineColor: line.color,
      direction: r.trainLineNm.replace(/\s*-\s*/, " · ").replace(/\s*\((급행|특급)\)\s*$/, ""),
      etaSec,
      etaSource: timing.source,
      status: timing.status,
      message: r.arvlMsg2,
      stopsAway: subwayStopsAway(r),
      at: r.arvlMsg3?.trim() || null,
      express: /급행|특급/.test(r.btrainSttus ?? "") || /\((급행|특급)\)/.test(r.trainLineNm),
      isLast: r.lstcarAt === "1",
      observedAt,
      stale: lagSec > STALE_SEC,
    });
  }
  return out;
}
