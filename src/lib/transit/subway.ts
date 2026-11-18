// Normalizes the Seoul real-time subway arrival API (realtimeStationArrival, JSON).
//
// Two things the raw data needs, both confirmed against real responses:
// 1. `barvlDt` (seconds to arrival) is often "0" even for trains two stations away,
//    so timing is estimated from `arvlCd` and the message text when it is missing.
// 2. `barvlDt` counts from when we fetched it, NOT from `recptnDt`. Measured on 2026-11-17 at 강남
//    (44 polls, 15 s apart, compared with each train's actual 도착): counting from recptnDt
//    predicted arrival 55 s early on average (MAE 57 s); counting from our fetch, 28 s early
//    (MAE 38 s). recptnDt is re-stamped every ~16 s while barvlDt stays put, so it is not the
//    moment barvlDt was true. The source still runs early, which errs on the side of not
//    missing the train. See docs/eta-accuracy.md.
// 3. recptnDt is still used to spot old data (stale) and trains that have probably left.
//    Some lines stamp it in the future (Sinbundang ~4 min), so a future value means "now".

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
 * barvlDt is biased differently per line, measured against real arrivals (docs/eta-accuracy.md).
 * - 2호선 says trains come earlier than they do: ×1.2 (rush hour 49→33 s, night 36→27 s).
 * - 5호선 says trains come about 75 s LATER than they do, the same amount whether 2 or 8 minutes
 *   away, so a fixed offset fits and a factor doesn't (evening, 17 trains, arrival taken from the
 *   train-position API: raw 72 s → offset 25 s; ×0.95 was 61 s). Far trains (8 min+) are off less.
 *   Showing 5호선 trains earlier is also the safe side: you get to the platform in time.
 * Lines not measured yet are left as they are.
 */
const ADJUST: Record<string, (sec: number) => number> = {
  "1002": (s) => s * 1.2,
  "1005": (s) => (s < 480 ? Math.max(0, s - 75) : s - 35),
};
export const MEASURED_LINES = Object.keys(ADJUST);
export const adjustEta = (lineId: string, sec: number) => Math.round(ADJUST[lineId]?.(sec) ?? sec);

export function normalizeSubway(json: RawSubwayResponse, now: number): Arrival[] {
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
    const observedAt = stamped;
    const lagSec = Math.max(0, Math.round((now - observedAt) / 1000));

    // A train shown as "arriving" in data that is over 90s old has most likely left.
    if ((timing.status === "arriving" || timing.status === "arrived") && lagSec > 90) continue;

    // counted from the fetch (the caller ages it by the cache age), not from recptnDt: see note 2
    const etaSec = timing.sec === null || timing.source !== "exact" ? timing.sec : adjustEta(r.subwayId, timing.sec);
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
