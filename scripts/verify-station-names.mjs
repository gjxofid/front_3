// Finds, for each station, the exact name the Seoul real-time subway API accepts,
// and which lines it actually serves. Results go to data/station-api-names.json,
// which build-stations.mjs reads. Resumable: already-checked stations are skipped.
//
//   node scripts/verify-station-names.mjs [--all] [--limit=N]
//
// Uses SEOUL_SUBWAY_API_KEY from .env.local. Each try is one API call (daily quota: 1,000),
// so by default only stations inside Seoul are checked: the API does not cover stations outside it.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const OUT = "data/station-api-names.json";
const args = new Set(process.argv.slice(2));
const LIMIT = Number([...args].find((a) => a.startsWith("--limit="))?.split("=")[1] ?? Infinity);

// Names the API uses that cannot be derived from the CSV (from the API notice; checked live).
const EXTRA = {
  응암: ["응암순환(상선)"],
  공릉: ["공릉(서울산업대입구)"],
  천호: ["천호(풍납토성)"],
  몽촌토성: ["몽촌토성(평화의문)"],
  이수: ["총신대입구(이수)"],
  "4.19민주묘지": ["4.19 민주묘지"],
  상도: ["상도(중앙대앞)"],
};

function apiKey() {
  const env = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
  const k = process.env.SEOUL_SUBWAY_API_KEY ?? env.match(/^SEOUL_SUBWAY_API_KEY=(.+)$/m)?.[1]?.trim();
  if (!k) throw new Error("SEOUL_SUBWAY_API_KEY is not set");
  return k;
}

const inSeoul = (s) => s.lat > 37.425 && s.lat < 37.705 && s.lng > 126.76 && s.lng < 127.185;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function query(key, name) {
  const url = `http://swopenapi.seoul.go.kr/api/subway/${key}/json/realtimeStationArrival/0/40/${encodeURIComponent(name)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const j = await res.json();
  const code = j.errorMessage?.code ?? j.code;
  if (code === "INFO-000") return { ok: true, lines: [...new Set(j.realtimeArrivalList.map((r) => r.subwayId))].sort() };
  if (code === "INFO-200") return { ok: false };
  throw new Error(`${name}: ${code} ${j.message ?? j.errorMessage?.message ?? ""}`);
}

async function main() {
  const key = apiKey();
  const stations = JSON.parse(readFileSync("src/data/stations.json", "utf8"));
  const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
  const todo = stations.filter((s) => !(s.key in done) && (args.has("--all") || inSeoul(s))).slice(0, LIMIT);
  console.log(`to check: ${todo.length} (already: ${Object.keys(done).length})`);

  let calls = 0;
  for (const s of todo) {
    const candidates = [...new Set([s.name, ...s.aliases, ...(EXTRA[s.name] ?? [])])];
    let result = { ok: false, apiName: s.name, tried: candidates.length };
    for (const name of candidates) {
      calls++;
      const r = await query(key, name);
      await sleep(250);
      if (r.ok) { result = { ok: true, apiName: name, lines: r.lines }; break; }
    }
    done[s.key] = result;
    writeFileSync(OUT, JSON.stringify(done, null, 1) + "\n"); // save as we go: resumable
    if (!result.ok) console.log(`  no data: ${s.name} (tried ${candidates.join(", ")})`);
  }
  const vals = Object.values(done);
  console.log(`calls ${calls}. verified ${vals.filter((v) => v.ok).length}, no data ${vals.filter((v) => !v.ok).length}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
