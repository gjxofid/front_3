// Builds src/data/stations.json from the Seoul station master CSV.
//
//   node scripts/build-stations.mjs
//
// Input
//   data/raw/seoul-station-master.csv   역사_ID, 역사명, 호선, 위도, 경도 (one row per station per line)
//   data/station-api-names.json         optional: live-verified names the real-time API accepts
//                                       (written by scripts/verify-station-names.mjs)
// Output
//   src/data/stations.json              one entry per physical station, lines merged
//
// Source: 서울 열린데이터광장, 공공누리 1유형 (출처표시)

import { readFileSync, writeFileSync, existsSync } from "node:fs";

// Operating-line names in the CSV -> the line passengers know (subwayId used by the real-time API).
// Lines run by other operators are not in the Seoul real-time API and are left out.
const LINE = {
  "1호선": "1001", "경부선": "1001", "경원선": "1001", "경인선": "1001", "장항선": "1001",
  "2호선": "1002",
  "3호선": "1003", "일산선": "1003",
  "4호선": "1004", "안산선": "1004", "과천선": "1004", "진접선": "1004",
  "5호선": "1005", "6호선": "1006",
  "7호선": "1007", "7호선(인천)": "1007",
  "8호선": "1008", "별내선": "1008",
  "9호선": "1009", "9호선(연장)": "1009",
  "수도권 광역급행철도": "1032",
  "경의중앙선": "1063", "중앙선": "1063",
  "공항철도1호선": "1065",
  "경춘선": "1067",
  "분당선": "1075", "수인선": "1075",
  "신분당선": "1077", "신분당선(연장)": "1077", "신분당선(연장2)": "1077",
  "경강선": "1081",
  "우이신설선": "1092",
  "서해선": "1093",
  "신림선": "1094",
};
const EXCLUDED = new Set(["김포골드라인", "의정부선", "에버라인선", "인천1호선", "인천2호선"]);

/** Same name within this distance = one station (transfer). Farther = different stations. */
const MERGE_KM = 2;

export function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/).map((line) =>
    [...line.matchAll(/"((?:[^"]|"")*)"|([^,]+)/g)].map((m) => (m[1] ?? m[2]).replace(/""/g, '"')),
  );
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

/** "잠실(송파구청)" -> "잠실", "서울역" -> "서울" */
export function baseName(name) {
  const noParen = name.replace(/\(.*\)$/, "").trim();
  return noParen.length > 1 && noParen.endsWith("역") ? noParen.slice(0, -1) : noParen;
}

export function km(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function buildStations(rows, apiNames = {}) {
  const skipped = new Set();
  const clusters = []; // { base, members: [] }
  for (const r of rows) {
    const line = r["호선"];
    if (EXCLUDED.has(line)) { skipped.add(line); continue; }
    const subwayId = LINE[line];
    if (!subwayId) throw new Error(`Unknown line in CSV: ${line}`);
    const m = { id: r["역사_ID"], name: r["역사명"], subwayId, lat: Number(r["위도"]), lng: Number(r["경도"]) };
    const base = baseName(m.name);
    const c = clusters.find((c) => c.base === base && c.members.some((x) => km(x, m) <= MERGE_KM));
    if (c) c.members.push(m); else clusters.push({ base, members: [m] });
  }

  const nameCount = {};
  for (const c of clusters) nameCount[c.base] = (nameCount[c.base] ?? 0) + 1;

  const stations = clusters.map((c) => {
    const lat = c.members.reduce((s, m) => s + m.lat, 0) / c.members.length;
    const lng = c.members.reduce((s, m) => s + m.lng, 0) / c.members.length;
    const csvLines = [...new Set(c.members.map((m) => m.subwayId))].sort();
    const fullNames = [...new Set(c.members.map((m) => m.name))];
    const key = `${c.base}@${csvLines.join(",")}`;
    const verified = apiNames[key];
    // The CSV misses some lines (e.g. 회기 is listed only on the Jungang Line, not Line 1):
    // add lines the live API showed trains for. Ambiguous names keep their own lines only,
    // because the API mixes both same-name stations.
    const lines = [...new Set([...csvLines, ...(nameCount[c.base] > 1 ? [] : verified?.lines ?? [])])].sort();
    return {
      id: c.members.map((m) => m.id).sort()[0],
      name: c.base,
      // Sub-names such as 송파구청 help search ("송파구청" finds 잠실)
      aliases: fullNames.filter((n) => n !== c.base),
      lines,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      // Two different stations share this name (e.g. 양평 on Line 5 vs 양평 in Yangpyeong County):
      // the API returns both, so arrivals must be filtered to this station's lines.
      ambiguous: nameCount[c.base] > 1,
      apiName: verified?.apiName ?? c.base,
      realtime: verified ? verified.ok : null, // null = not verified yet
      key,
    };
  });
  return { stations: mergeSameApiName(stations), skipped: [...skipped] };
}

/**
 * One physical station can appear under two CSV names (이수 on Line 7, 총신대입구(이수) on Line 4).
 * When live verification found the same API name for nearby entries, merge them.
 */
export function mergeSameApiName(stations) {
  const out = [];
  for (const s of stations) {
    const twin = s.realtime && out.find((o) => o.realtime && o.apiName === s.apiName && km(o, s) <= MERGE_KM);
    if (!twin) { out.push(s); continue; }
    twin.aliases = [...new Set([...twin.aliases, s.name, ...s.aliases])].filter((n) => n !== twin.name);
    twin.lines = [...new Set([...twin.lines, ...s.lines])].sort();
    twin.lat = Number(((twin.lat + s.lat) / 2).toFixed(6));
    twin.lng = Number(((twin.lng + s.lng) / 2).toFixed(6));
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = parseCsv(readFileSync("data/raw/seoul-station-master.csv", "utf8"));
  const apiNames = existsSync("data/station-api-names.json")
    ? JSON.parse(readFileSync("data/station-api-names.json", "utf8"))
    : {};
  const { stations, skipped } = buildStations(rows, apiNames);
  stations.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  writeFileSync("src/data/stations.json", JSON.stringify(stations) + "\n");
  const amb = stations.filter((s) => s.ambiguous);
  console.log(`rows ${rows.length} -> stations ${stations.length}`);
  console.log(`skipped lines (other operators): ${skipped.join(", ")}`);
  console.log(`ambiguous names: ${[...new Set(amb.map((s) => s.name))].join(", ")}`);
  console.log(`verified: ${stations.filter((s) => s.realtime === true).length}, unsupported: ${stations.filter((s) => s.realtime === false).length}, unverified: ${stations.filter((s) => s.realtime === null).length}`);
}
