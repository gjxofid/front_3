import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { etaFactor, normalizeSubway, parseKst, subwayStopsAway } from "@/lib/transit/subway";
import { cleanStationName } from "@/lib/transit/station";
import { SourceError } from "@/lib/transit/types";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const gangnam = fixture("subway_gangnam.json");

// Real response captured at Gangnam. Newest recptnDt in it is 19:17:42 KST.
const NOW = parseKst("2026-11-17 19:17:52");

describe("parseKst", () => {
  it("reads recptnDt as Korea time regardless of the server's time zone", () => {
    expect(new Date(parseKst("2026-11-17 19:17:42")).toISOString()).toBe("2026-11-17T10:17:42.000Z");
  });
});

describe("normalizeSubway with a real Gangnam response", () => {
  const list = normalizeSubway(gangnam, NOW);
  const byNo = (no: string) => list.find((a) => a.id.includes(`-${no}-`))!;

  it("maps line ids to names and colours", () => {
    expect(byNo("2383").line).toBe("2호선");
    expect(byNo("2383").lineColor).toBe("#00A84D");
    expect(byNo("6").line).toBe("신분당");
  });

  it("formats the direction", () => {
    expect(byNo("2383").direction).toBe("성수행 · 역삼방면");
  });

  it("counts barvlDt from the fetch, not from recptnDt (measured: see tests/drift + docs/eta-accuracy.md)", () => {
    // Line 2 row stamped 296 s before NOW with barvlDt 420: still 420 from the moment we fetched it
    const t = byNo("2385");
    expect(t.etaSource).toBe("exact");
    expect(t.etaSec).toBe(Math.round(420 * 1.2)); // 2호선 correction, see ETA_FACTOR
  });

  it("estimates '[2]번째 전역' when barvlDt is 0", () => {
    // barvlDt "0" in the raw data even though the train is two stations away
    const t = byNo("13");
    expect(t.etaSource).toBe("estimated");
    expect(t.etaSec).toBe(2 * 120);
  });

  it("treats arvlCd 1 (도착) as a confirmed arrival", () => {
    expect(byNo("6").status).toBe("arrived");
    expect(byNo("6").etaSec).toBe(0);
  });

  it("never returns negative times", () => {
    expect(list.every((a) => a.etaSec === null || a.etaSec >= 0)).toBe(true);
  });
});

describe("normalizeSubway edge cases", () => {
  const row = (over: Record<string, string>) => ({
    subwayId: "1002", updnLine: "내선", trainLineNm: "잠실행 - 교대방면", statnNm: "강남",
    btrainSttus: "일반", barvlDt: "0", btrainNo: "1", recptnDt: "2026-11-17 19:17:52",
    arvlMsg2: "", arvlCd: "99", lstcarAt: "0", ...over,
  });
  const run = (...rows: ReturnType<typeof row>[]) =>
    normalizeSubway({ errorMessage: { code: "INFO-000", message: "" }, realtimeArrivalList: rows }, NOW);

  it("drops trains already departing (arvlCd 2)", () => {
    expect(run(row({ arvlCd: "2" }))).toHaveLength(0);
  });

  it("estimates from status codes 3, 4, 5", () => {
    const [a, b, c] = run(row({ arvlCd: "3", btrainNo: "a" }), row({ arvlCd: "4", btrainNo: "b" }), row({ arvlCd: "5", btrainNo: "c" }));
    expect([a.etaSec, b.etaSec, c.etaSec]).toEqual([90, 120, 150]);
  });

  it("parses 'N분 후'", () => {
    expect(run(row({ arvlMsg2: "7분 후" }))[0].etaSec).toBe(420);
  });

  it("keeps a train with no usable timing as unknown", () => {
    const [a] = run(row({ arvlMsg2: "운행중" }));
    expect(a.etaSec).toBeNull();
    expect(a.etaSource).toBe("unknown");
  });

  it("drops an 'arriving' train when the data is over 90 s old", () => {
    expect(run(row({ arvlCd: "1", recptnDt: "2026-11-17 19:15:00" }))).toHaveLength(0);
  });

  it("flags data older than 10 minutes as stale", () => {
    expect(run(row({ barvlDt: "900", recptnDt: "2026-11-17 19:05:00" }))[0].stale).toBe(true);
  });

  it("treats a recptnDt in the future (clock skew) as now", () => {
    // seen live: Sinbundang timestamps ~4 minutes ahead of real time
    const [a] = run(row({ barvlDt: "300", recptnDt: "2026-11-17 19:21:57" }));
    expect(a.etaSec).toBe(Math.round(300 * etaFactor(a.lineId)));
    expect(a.observedAt).toBe(NOW);
  });

  it("marks express and last trains", () => {
    const [a] = run(row({ btrainSttus: "급행", lstcarAt: "1", barvlDt: "300" }));
    expect(a.express).toBe(true);
    expect(a.isLast).toBe(true);
  });

  it("turns 'no data' into a NO_DATA error", () => {
    const bad = fixture("subway_bad.json");
    expect(() => normalizeSubway(bad, NOW)).toThrowError(SourceError);
    try { normalizeSubway(bad, NOW); } catch (e) { expect((e as SourceError).code).toBe("NO_DATA"); }
  });
});

describe("cleanStationName", () => {
  it("strips a trailing 역 and spaces", () => {
    expect(cleanStationName("강남역")).toBe("강남");
    expect(cleanStationName(" 서울역 ")).toBe("서울");
    expect(cleanStationName("4.19 민주묘지")).toBe("4.19 민주묘지");
    expect(cleanStationName("역삼")).toBe("역삼");
  });
  it("rejects empty and overly long input", () => {
    expect(() => cleanStationName("  ")).toThrow(SourceError);
    expect(() => cleanStationName("가".repeat(21))).toThrow(SourceError);
  });
});

describe("stops away", () => {
  it("reads ordkey and agrees with the [N]번째 전역 messages in the Gangnam fixture", () => {
    const raw = fixture("subway_gangnam.json") as { realtimeArrivalList: Parameters<typeof subwayStopsAway>[0][] };
    const got = raw.realtimeArrivalList.map((r) => [r.arvlMsg2, subwayStopsAway(r)]);
    expect(got).toContainEqual(["강남 도착", 0]);
    expect(got).toContainEqual(["전역 도착", 1]);
    expect(got).toContainEqual(["[2]번째 전역 (양재시민의숲)", 2]);
    expect(got).toContainEqual(["[3]번째 전역 (신사)", 3]);
  });
  it("falls back to the code and the message without ordkey", () => {
    expect(subwayStopsAway({ arvlCd: "3", arvlMsg2: "전역 출발" })).toBe(1);
    expect(subwayStopsAway({ arvlCd: "99", arvlMsg2: "[5]번째 전역 (A)" })).toBe(5);
    expect(subwayStopsAway({ arvlCd: "99", arvlMsg2: "3분 후" })).toBeNull();
  });
});
