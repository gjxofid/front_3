// Shared data model. Every source (subway JSON, bus XML) is normalized into these
// shapes so the UI never deals with raw API fields.

export type Mode = "subway" | "bus";

/** How sure we are about `etaSec`. */
export type EtaSource =
  | "exact"     // the API gave a seconds value
  | "estimated" // derived from status codes / "N번째 전역" style messages
  | "unknown";  // no usable timing (e.g. 출발대기)

export type ArrivalStatus =
  | "arrived"   // the source says it is at the platform/stop now (subway 도착, bus isArrive)
  | "arriving"  // entering, or "곧 도착" (under a minute)
  | "approaching"
  | "running"
  | "waiting"   // bus waiting at its depot (출발대기)
  | "ended";    // service over for the day (운행종료)

export interface Arrival {
  id: string;
  mode: Mode;
  /** Short label shown on the badge: "2호선", "6001". */
  line: string;
  /** subwayId ("1002") or bus route id. */
  lineId: string;
  lineColor: string;
  /** e.g. "성수행 · 역삼방면" or "인천공항 방면" */
  direction: string;
  /** Seconds until arrival at `now` after lag correction; null when unknown. */
  etaSec: number | null;
  etaSource: EtaSource;
  status: ArrivalStatus;
  /** Original message from the API, kept for transparency ("[2]번째 전역 (양재시민의숲)"). */
  message: string;
  /** Stations/stops between the vehicle and here (0 = at or entering this one); null when unknown. */
  stopsAway: number | null;
  /** Name of the station/stop the vehicle is at or last passed, when the source says. */
  at: string | null;
  /** Set in the browser: how much later than our countdown predicted this train now is (seconds). */
  delayedSec?: number;
  express: boolean;
  isLast: boolean;
  /** When the source generated this data (ms). Used to show "N초 전 정보". */
  observedAt: number;
  /** True when the source data is too old to trust. */
  stale: boolean;
}

export interface BusStop {
  arsId: string;     // 5-digit stop number shown on the sign, e.g. "02003"
  stationId: string;
  name: string;
  lat: number;
  lng: number;
  /** Metres from the query point, when searched by position. */
  distance?: number;
}

/** Thrown for problems the UI should explain to the user. */
export class SourceError extends Error {
  constructor(
    public code: "NO_DATA" | "BAD_KEY" | "UPSTREAM" | "BAD_INPUT",
    message: string,
  ) {
    super(message);
    this.name = "SourceError";
  }
}
