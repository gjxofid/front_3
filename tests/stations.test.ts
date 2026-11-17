import { describe, it, expect } from "vitest";
import { searchStations, nearbyStations, resolveStation, choseong, type Station } from "@/lib/transit/stations";
import stationList from "@/data/stations.json";
import { parseCsv, baseName, buildStations } from "../scripts/build-stations.mjs";

const STATIONS = stationList as Station[];

describe("build-stations", () => {
  it("parses quoted CSV rows", () => {
    const rows = parseCsv('"역사_ID","역사명","호선","위도","경도"\n"0222","강남","2호선","37.49799","127.027912"\n');
    expect(rows).toEqual([{ 역사_ID: "0222", 역사명: "강남", 호선: "2호선", 위도: "37.49799", 경도: "127.027912" }]);
  });

  it("strips sub-names and a trailing 역", () => {
    expect(baseName("잠실(송파구청)")).toBe("잠실");
    expect(baseName("서울역")).toBe("서울");
    expect(baseName("역삼")).toBe("역삼");
  });

  it("merges one station across lines but keeps far-apart same-name stations separate", () => {
    const row = (id: string, name: string, line: string, lat: number, lng: number) =>
      ({ 역사_ID: id, 역사명: name, 호선: line, 위도: String(lat), 경도: String(lng) });
    const { stations } = buildStations([
      row("0222", "강남", "2호선", 37.49799, 127.027912),
      row("4307", "강남", "신분당선", 37.496837, 127.028104),
      row("2523", "양평", "5호선", 37.525569, 126.886129),
      row("1217", "양평", "중앙선", 37.492773, 127.491837), // Yangpyeong County, ~50 km away
      row("3120", "부평", "인천1호선", 37.49, 126.72),        // other operator: skipped
    ]);
    const gangnam = stations.filter((s: Station) => s.name === "강남");
    expect(gangnam).toHaveLength(1);
    expect(gangnam[0].lines).toEqual(["1002", "1077"]);
    const yp = stations.filter((s: Station) => s.name === "양평");
    expect(yp).toHaveLength(2);
    expect(yp.every((s: Station) => s.ambiguous)).toBe(true);
    expect(stations.some((s: Station) => s.name === "부평")).toBe(false);
  });
});

describe("generated station list", () => {
  const find = (n: string) => STATIONS.filter((s) => s.name === n);

  it("uses live-verified API names for exceptions", () => {
    expect(find("천호")[0].apiName).toBe("천호(풍납토성)");
    expect(find("상도")[0].apiName).toBe("상도(중앙대앞)");
    expect(find("4.19민주묘지")[0].apiName).toBe("4.19 민주묘지");
    expect(find("대모산입구")[0].apiName).toBe("대모산입구"); // the API notice says 대모산, which does not work
  });

  it("adds lines missing from the CSV (회기 is also on Line 1)", () => {
    expect(find("회기")[0].lines).toContain("1001");
  });

  it("merges 이수 and 총신대입구 into one station", () => {
    expect(find("총신대입구")).toHaveLength(0);
    expect(find("이수")[0].aliases).toContain("총신대입구");
    expect(find("이수")[0].lines).toEqual(["1004", "1007"]);
  });

  it("has unique ids and coordinates inside the capital region", () => {
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(STATIONS.length);
    for (const s of STATIONS) {
      expect(s.lat).toBeGreaterThan(36.7);
      expect(s.lat).toBeLessThan(38.2);
      expect(s.lng).toBeGreaterThan(126.4);
      expect(s.lng).toBeLessThan(127.8);
    }
  });
});

describe("searchStations", () => {
  const names = (q: string) => searchStations(STATIONS, q).map((s) => s.name);

  it("puts the exact match first and accepts a trailing 역", () => {
    expect(names("강남")[0]).toBe("강남");
    expect(names("강남역")[0]).toBe("강남");
  });

  it("finds a station by its sub-name", () => {
    expect(names("송파구청")).toContain("잠실");
  });

  it("supports initial-consonant search", () => {
    expect(choseong("강남")).toBe("ㄱㄴ");
    expect(names("ㄱㄴ")).toContain("강남");
  });

  it("returns nothing for empty input", () => {
    expect(searchStations(STATIONS, "  ")).toEqual([]);
  });
});

describe("nearbyStations", () => {
  it("finds 시청 first near Seoul City Hall", () => {
    const r = nearbyStations(STATIONS, { lat: 37.5663, lng: 126.9779 }, 800);
    expect(r[0].station.name).toBe("시청");
    // the merged station sits between the Line 1 and Line 2 platforms (~250 m apart)
    expect(r[0].distance).toBeLessThan(300);
    expect(r.every((x, i) => i === 0 || x.distance >= r[i - 1].distance)).toBe(true);
  });
});

describe("resolveStation", () => {
  it("maps typed names to the station", () => {
    expect(resolveStation(STATIONS, "천호역")?.apiName).toBe("천호(풍납토성)");
    expect(resolveStation(STATIONS, "총신대입구")?.name).toBe("이수");
  });

  it("uses lines to pick between same-name stations", () => {
    expect(resolveStation(STATIONS, "양평", ["1063"])?.lines).toEqual(["1063"]);
    expect(resolveStation(STATIONS, "양평", ["1005"])?.lines).toEqual(["1005"]);
    expect(resolveStation(STATIONS, "양평")?.lines).toEqual(["1005"]); // default: the verified one
  });

  it("returns null for unknown names", () => {
    expect(resolveStation(STATIONS, "없는역")).toBeNull();
  });
});
