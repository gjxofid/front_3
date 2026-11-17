import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseBusBody, normalizeBusArrivals, normalizeBusStops } from "@/lib/transit/bus";
import { SourceError } from "@/lib/transit/types";

const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const NOW = 1_800_000_000_000;

describe("bus arrivals (real response for stop 02003, 서울역버스환승센터)", () => {
  const items = parseBusBody(fx("bus_uid.xml"));
  const list = normalizeBusArrivals(items, NOW);

  it("keeps leading zeros in stop numbers", () => {
    expect(items[0].arsId).toBe("02003");
  });

  it("produces up to two buses per route", () => {
    expect(items).toHaveLength(3);
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.length).toBeLessThanOrEqual(6);
  });

  it("uses traTime as seconds and the route type colour", () => {
    const first = list.find((a) => a.line === "6001")!;
    expect(first.etaSec).toBe(561);
    expect(first.etaSource).toBe("exact");
    expect(first.direction).toBe("인천공항 방면");
    expect(first.lineColor).toBe("#6E7BBD"); // routeType 1 = 공항
  });
});

describe("bus status messages", () => {
  const base = { routeType: "3", rtNm: "100", busRouteId: "1", adirection: "", nxtStn: "남대문" };
  const one = (over: Record<string, string>) => normalizeBusArrivals([{ ...base, ...over }], NOW);

  it("운행종료 is kept once, without a time", () => {
    const list = one({ arrmsg1: "운행종료", arrmsg2: "운행종료", traTime1: "0", traTime2: "0" });
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe("ended");
    expect(list[0].etaSec).toBeNull();
  });

  it("출발대기 is waiting with unknown time", () => {
    const [a] = one({ arrmsg1: "출발대기", traTime1: "0" });
    expect(a.status).toBe("waiting");
    expect(a.etaSource).toBe("unknown");
  });

  it("곧 도착 is arriving", () => {
    const [a] = one({ arrmsg1: "곧 도착", traTime1: "40" });
    expect(a.status).toBe("arriving");
    expect(a.etaSec).toBe(40);
  });

  it("falls back to the next stop for the direction", () => {
    expect(one({ arrmsg1: "3분후[1번째 전]", traTime1: "180" })[0].direction).toBe("남대문 방향");
  });
});

describe("parseBusBody errors", () => {
  it("returns an empty list for 'no results' (headerCd 4)", () => {
    expect(parseBusBody(fx("bus_uid_empty.xml"))).toEqual([]);
  });
  it("turns the JSON 401 body into BAD_KEY", () => {
    try { parseBusBody(fx("bus_badkey.xml")); expect.fail("should throw"); }
    catch (e) { expect(e).toBeInstanceOf(SourceError); expect((e as SourceError).code).toBe("BAD_KEY"); }
  });
  it("rejects unexpected formats", () => {
    expect(() => parseBusBody("<html>oops</html>")).toThrow(SourceError);
  });
});

describe("bus stops", () => {
  it("normalizes search-by-name results", () => {
    const stops = normalizeBusStops(parseBusBody(fx("bus_name.xml")));
    expect(stops.length).toBeGreaterThan(0);
    for (const s of stops) {
      expect(s.arsId).toMatch(/^\d{5}$/);
      expect(s.lat).toBeGreaterThan(37);
      expect(s.lng).toBeGreaterThan(126);
      expect(s.name).toBeTruthy();
    }
  });
  it("normalizes nearby results with distance", () => {
    const stops = normalizeBusStops(parseBusBody(fx("bus_pos.xml")));
    expect(stops[0].arsId).toBe("02003");
    expect(stops[0].name).toBe("서울역버스환승센터");
    expect(stops[0].distance).toBe(146);
  });
  it("drops stops without a public 5-digit number", () => {
    expect(normalizeBusStops([{ arsId: "0", stId: "1", stNm: "x", tmX: "127", tmY: "37.5" }])).toEqual([]);
  });
});

describe("bus stops away", () => {
  it("matches the [N번째 전] message and names where the bus is", () => {
    const items = parseBusBody(fx("bus_uid.xml"));
    const list = normalizeBusArrivals(items, Date.now());
    const a = list.find((x) => x.message === "9분후[2번째 전]");
    expect(a?.stopsAway).toBe(2);
    expect(a?.at).toBe("남대문시장");
    for (const x of list) {
      const m = x.message.match(/\[(\d+)번째 전\]/);
      if (m) expect(x.stopsAway).toBe(Number(m[1]));
      if (x.status === "waiting" || x.status === "ended") expect(x.at).toBeNull();
    }
  });
});
