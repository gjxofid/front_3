// Normalizes the Seoul bus APIs (ws.bus.go.kr, XML).
//   - stationinfo/getStationByUid   : arrivals for one stop (by 5-digit arsId)
//   - stationinfo/getStationByName  : stop search by name
//   - stationinfo/getStationByPos   : stops near a coordinate

import { XMLParser } from "fast-xml-parser";
import { busRouteType } from "./lines";
import { SourceError, type Arrival, type ArrivalStatus, type BusStop } from "./types";

const parser = new XMLParser({
  parseTagValue: false, // keep "02003" as a string: arsIds have leading zeros
  trimValues: true,
  isArray: (name) => name === "itemList",
});

type Item = Record<string, string>;

/** Parse a response body. Bad keys come back as JSON, not XML. */
export function parseBusBody(body: string): Item[] {
  const text = body.trim();
  if (text.startsWith("{")) {
    let msg = "버스 정보를 불러오지 못했어요.";
    try {
      const j = JSON.parse(text);
      if (j.status === 401 || /서비스키/.test(j.message ?? "")) {
        throw new SourceError("BAD_KEY", "버스 API 인증키가 올바르지 않아요.");
      }
      msg = j.message ?? msg;
    } catch (e) {
      if (e instanceof SourceError) throw e;
    }
    throw new SourceError("UPSTREAM", msg);
  }

  const doc = parser.parse(text);
  const header = doc?.ServiceResult?.msgHeader;
  if (!header) throw new SourceError("UPSTREAM", "버스 정보 응답 형식이 예상과 달라요.");
  const code = String(header.headerCd);
  if (code === "4") return []; // 결과가 없습니다
  if (code !== "0") throw new SourceError("UPSTREAM", String(header.headerMsg || "버스 정보를 불러오지 못했어요."));
  return (doc.ServiceResult.msgBody?.itemList ?? []) as Item[];
}

function busStatus(msg: string, isArrive: string): ArrivalStatus {
  if (/운행종료/.test(msg)) return "ended";
  if (/출발대기/.test(msg)) return "waiting";
  // Not isArrive: the guide describes it as the bus's arrival at its *final* stop, not this one
  // (unconfirmed; it was always 0 in our samples), so it can't say "the bus is here".
  // Buses therefore never get a confirmed "arrived"; the countdown shows 도착 + 예상 at zero.
  void isArrive;
  if (/곧 도착/.test(msg)) return "arriving";
  return "running";
}

/** Each route row holds the next two buses (suffix 1 and 2). */
export function normalizeBusArrivals(items: Item[], now: number): Arrival[] {
  const out: Arrival[] = [];
  for (const it of items) {
    const type = busRouteType(it.routeType);
    const direction = it.adirection ? `${it.adirection} 방면` : it.nxtStn ? `${it.nxtStn} 방향` : "";
    for (const n of ["1", "2"] as const) {
      const msg = it[`arrmsg${n}`] ?? "";
      if (!msg) continue;
      const status = busStatus(msg, it[`isArrive${n}`]);
      // "운행종료"/"출발대기" repeat for both buses; keep one
      if (n === "2" && (status === "ended" || status === "waiting")) continue;
      const tra = Number(it[`traTime${n}`]);
      // stops away = this stop's order on the route minus the bus's current section order
      const away = Number(it.staOrd) - Number(it[`sectOrd${n}`]);
      const msgAway = msg.match(/\[(\d+)번째 전\]/);
      const hasTime = status === "running" || status === "arriving" || status === "arrived";
      out.push({
        id: `${it.busRouteId}-${it[`vehId${n}`] || n}`,
        mode: "bus",
        line: it.rtNm,
        lineId: it.busRouteId,
        lineColor: type.color,
        direction,
        etaSec: status === "arrived" ? 0
          : hasTime && Number.isFinite(tra) ? (status === "arriving" ? Math.min(tra, 60) : tra) : null,
        etaSource: hasTime && Number.isFinite(tra) ? "exact" : "unknown",
        status,
        message: msg,
        stopsAway: status === "arriving" || status === "arrived" ? 0
          : msgAway ? Number(msgAway[1])
          : hasTime && Number.isFinite(away) && away >= 0 ? away : null,
        at: hasTime ? it[`stationNm${n}`] || null : null,
        express: false,
        isLast: it[`isLast${n}`] === "1",
        observedAt: now,
        stale: false,
      });
    }
  }
  return out;
}

const ARS = /^\d{5}$/;

/** Rows from getStationByName (stId/stNm/tmX/tmY) or getStationByPos (stationId/stationNm/gpsX/gpsY/dist). */
export function normalizeBusStops(items: Item[]): BusStop[] {
  return items
    .filter((it) => ARS.test(it.arsId ?? "")) // stops without a public number have no arrival info
    .map((it) => ({
      arsId: it.arsId,
      stationId: it.stId ?? it.stationId,
      name: it.stNm ?? it.stationNm,
      lat: Number(it.tmY ?? it.gpsY),
      lng: Number(it.tmX ?? it.gpsX),
      ...(it.dist !== undefined ? { distance: Number(it.dist) } : {}),
    }));
}
