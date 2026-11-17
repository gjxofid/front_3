// Subway station lookup over the static station list (src/data/stations.json).
// Pure functions: used by the server (to resolve names) and the browser (search, nearby).

export interface Station {
  id: string;
  name: string;          // "잠실"
  aliases: string[];     // "잠실(송파구청)", other names of the same station
  lines: string[];       // subwayIds, e.g. ["1002", "1008"]
  lat: number;
  lng: number;
  ambiguous: boolean;    // another, different station has the same name
  apiName: string;       // what the real-time API accepts, e.g. "천호(풍납토성)"
  realtime: boolean | null; // true = verified live, false = API has no data, null = not checked
}

const CHOSEONG = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];

/** "강남" -> "ㄱㄴ"; non-Hangul characters are kept. */
export function choseong(s: string): string {
  return [...s].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHOSEONG[Math.floor(c / 588)] : ch;
  }).join("");
}

const isChoseongOnly = (q: string) => /^[ㄱ-ㅎ]+$/.test(q);
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** "강남역" / "강남" both search for 강남. */
function cleanQuery(q: string) {
  const s = norm(q);
  return s.length > 1 && s.endsWith("역") ? s.slice(0, -1) : s;
}

/**
 * Ranked search: exact name > name prefix > alias prefix > contains > initial consonants.
 * Stations the API is known not to cover sort last.
 */
export function searchStations(list: Station[], q: string, limit = 10): Station[] {
  const query = cleanQuery(q);
  if (!query) return [];
  const cho = isChoseongOnly(query);
  const scored: { s: Station; score: number }[] = [];
  for (const s of list) {
    const name = norm(s.name);
    const aliases = s.aliases.map(norm);
    let score = 0;
    if (cho) {
      const c = choseong(name);
      score = c.startsWith(query) ? 40 : c.includes(query) ? 20 : 0;
    } else if (name === query) score = 100;
    else if (name.startsWith(query)) score = 80;
    else if (aliases.some((a) => a.startsWith(query))) score = 60;
    else if (name.includes(query) || aliases.some((a) => a.includes(query))) score = 40;
    if (!score) continue;
    if (s.realtime === false) score -= 30;
    scored.push({ s, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length || a.s.name.localeCompare(b.s.name, "ko"))
    .slice(0, limit)
    .map((x) => x.s);
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function nearbyStations(list: Station[], at: { lat: number; lng: number }, radiusM = 1000, limit = 5) {
  return list
    .map((s) => ({ station: s, distance: Math.round(distanceM(at, s)) }))
    .filter((x) => x.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/** Find the station a typed name or id refers to. Ambiguous names need `lines` to pick one. */
export function resolveStation(list: Station[], input: string, lines?: string[]): Station | null {
  const q = cleanQuery(input);
  if (!q) return null;
  const byId = list.find((s) => s.id === input.trim());
  if (byId) return byId;
  const matches = list.filter((s) =>
    norm(s.name) === q || norm(s.apiName) === q || s.aliases.some((a) => norm(a) === q),
  );
  if (matches.length <= 1) return matches[0] ?? null;
  if (lines?.length) return matches.find((s) => s.lines.some((l) => lines.includes(l))) ?? matches[0];
  return matches.find((s) => s.realtime) ?? matches[0];
}
