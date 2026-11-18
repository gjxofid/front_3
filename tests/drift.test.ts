import { describe, expect, it } from "vitest";
import { createTtlCache } from "@/lib/server/cache";
import { ageArrivals } from "@/lib/transit/eta";
import { dataAge } from "@/lib/client/now";

describe("time drift fixes", () => {
  it("cache reports when a value was fetched, also on hits", async () => {
    let t = 1_000;
    const c = createTtlCache<string>({ ttlMs: 20_000, now: () => t });
    expect((await c.get("k", async () => "v")).storedAt).toBe(1_000);
    t = 15_000;
    const hit = await c.get("k", async () => "new");
    expect(hit).toMatchObject({ hit: true, value: "v", storedAt: 1_000 });
  });

  it("ages bus times by the cache age, leaving waiting/ended alone", () => {
    const out = ageArrivals([
      { etaSec: 300, status: "running" },
      { etaSec: 10, status: "running" },
      { etaSec: null, status: "waiting" },
    ], 15);
    expect(out.map((a) => a.etaSec)).toEqual([285, 0, null]);
  });

  it("counts from server time, not receive time, when clocks agree", () => {
    const now = 100_000;
    // CDN served a response made 12 s ago that reached the phone 1 s ago
    expect(dataAge(now, now - 12_000, now - 1_000)).toBe(12);
    // phone clock far off: fall back to receive time
    expect(dataAge(now, now + 60_000, now - 1_000)).toBe(1);
    expect(dataAge(now, now - 600_000, now - 1_000)).toBe(1);
    expect(dataAge(now, undefined, now - 3_000)).toBe(3);
  });
});

import { liveEta } from "@/lib/transit/board";

describe("jumps after refresh", () => {
  it("does not count estimated times down", () => {
    expect(liveEta({ etaSec: 150, status: "approaching", etaSource: "estimated" }, 30)).toBe(150);
    expect(liveEta({ etaSec: 150, status: "approaching", etaSource: "exact" }, 30)).toBe(120);
  });

});

import { normalizeSubway } from "@/lib/transit/subway";
import polls from "./fixtures/gangnam_polls_20261117.json";

describe("subway ETA model, checked against real arrivals (강남, 2026-11-17, 44 polls, 3 trains)", () => {
  // For every train that reached 도착 during the recording, compare each earlier prediction
  // (when the screen said it would arrive) with when it actually did.
  type Poll = { fetchedAt: number; rows: Record<string, string>[] };
  const errors = (predict: (row: Record<string, string>, fetchedAt: number) => number | null) => {
    const byTrain = new Map<string, { t: number; row: Record<string, string> }[]>();
    for (const p of polls as Poll[]) for (const row of p.rows) {
      const k = `${row.subwayId}|${row.btrainNo}|${row.updnLine}`;
      byTrain.set(k, [...(byTrain.get(k) ?? []), { t: p.fetchedAt, row }]);
    }
    const out: number[] = [];
    for (const samples of byTrain.values()) {
      // arrival = first 도착 (somewhere in the 14 s before that poll) or, failing that, first 진입 + ~8 s
      const arrived = samples.find((s) => s.row.arvlCd === "1");
      const entering = samples.find((s) => s.row.arvlCd === "0");
      if (!arrived && !entering) continue;
      const actual = arrived ? arrived.t - 7_000 : entering!.t + 8_000;
      for (const s of samples) {
        if (s.t >= actual || Number(s.row.barvlDt) <= 0 || actual - s.t > 900_000) continue;
        const at = predict(s.row, s.t);
        if (at !== null) out.push((at - actual) / 1000);
      }
    }
    return out;
  };
  const mae = (e: number[]) => e.reduce((a, b) => a + Math.abs(b), 0) / e.length;

  it("our model (count from the fetch) beats counting from recptnDt", () => {
    const ours = errors((row, t) => {
      const a = normalizeSubway({ errorMessage: { code: "INFO-000" }, realtimeArrivalList: [row] } as never, t)[0];
      return a?.etaSec == null ? null : t + a.etaSec * 1000;
    });
    const fromRecptn = errors((row, t) => Math.min(Date.parse(row.recptnDt.replace(" ", "T") + "+09:00"), t) + Number(row.barvlDt) * 1000);
    expect(ours.length).toBeGreaterThan(50);
    expect(mae(ours)).toBeLessThan(40);          // measured 37.7 s
    expect(mae(ours)).toBeLessThan(mae(fromRecptn) - 15); // recptnDt-based was 56.8 s
  });
});

describe("cache", () => {
  it("a manual refresh can skip a cache entry that is still inside its TTL", async () => {
    let t = 0;
    const c = createTtlCache<number>({ ttlMs: 10_000, now: () => t });
    await c.get("k", async () => 1);
    t = 5_000;
    expect((await c.get("k", async () => 2)).value).toBe(1);
    expect((await c.get("k", async () => 3, { maxAgeMs: 3_000 })).value).toBe(3);
  });
});

import rush from "./fixtures/balsan_gangnam_rush_20261118.json";
import { adjustEta } from "@/lib/transit/subway";
import evening from "./fixtures/evening_positions_20261118.json";

describe("per-line correction, checked on the rush-hour recording (발산·강남, 2026-11-18 07:40–08:42)", () => {
  type Poll = { station: string; fetchedAt: number; rows: Record<string, string>[] };
  // predicted-vs-actual arrival error for one line, with or without the correction
  const mae = (line: string, useFactor: boolean) => {
    const byTrain = new Map<string, { t: number; row: Record<string, string> }[]>();
    for (const p of rush as Poll[]) for (const row of p.rows) {
      if (row.subwayId !== line) continue;
      const k = `${p.station}|${row.btrainNo}|${row.updnLine}`;
      byTrain.set(k, [...(byTrain.get(k) ?? []), { t: p.fetchedAt, row }]);
    }
    const errs: number[] = [];
    for (const ss of byTrain.values()) {
      const arrived = ss.find((s) => s.row.arvlCd === "1");
      const entering = ss.find((s) => s.row.arvlCd === "0");
      if (!arrived && !entering) continue;
      const actual = arrived ? arrived.t - 10_000 : entering!.t + 10_000; // 20 s polling
      for (const s of ss) {
        if (s.t >= actual || Number(s.row.barvlDt) <= 0 || actual - s.t > 900_000) continue;
        const a = normalizeSubway({ errorMessage: { code: "INFO-000" }, realtimeArrivalList: [s.row] } as never, s.t)[0];
        if (a?.etaSec == null || a.etaSource !== "exact") continue;
        const eta = useFactor ? a.etaSec : Number(s.row.barvlDt);
        errs.push(Math.abs(s.t + eta * 1000 - actual) / 1000);
      }
    }
    return { mae: errs.reduce((x, y) => x + y, 0) / errs.length, n: errs.length };
  };

  // 2호선 is checked here; 5호선 below against the position API, which records arrivals 30–90 s
  // earlier than this recording's 도착 codes (see docs/eta-accuracy.md, "두 API의 도착 시각 차이").
  it.each(["1002"])("line %s: the correction lowers the error", (line) => {
    const before = mae(line, false), after = mae(line, true);
    expect(before.n).toBeGreaterThan(100);
    expect(after.mae).toBeLessThan(before.mae - 2);
  });
});

describe("5호선 offset, checked against arrival times from the train-position API (evening 2026-11-18)", () => {
  type Poll = { kind: "pos" | "arr"; key: string; fetchedAt: number; rows: Record<string, string>[] };
  const polls = evening as Poll[];
  const kst = (s: string) => Date.parse(s.replace(" ", "T") + "+09:00");
  // first time the position API saw each 5호선 train at 발산 with status 1 (도착), else 0 (진입) + 15 s
  const arrivedAt = new Map<string, number>();
  for (const p of polls) if (p.kind === "pos") for (const r of p.rows) {
    if (r.subwayId !== "1005" || r.statnNm !== "발산" || !["0", "1"].includes(r.trainSttus)) continue;
    const t = Math.min(kst(r.recptnDt), p.fetchedAt) + (r.trainSttus === "0" ? 15_000 : 0);
    if (!arrivedAt.has(r.trainNo) || t < arrivedAt.get(r.trainNo)!) arrivedAt.set(r.trainNo, t);
  }
  const err = (fn: (s: number) => number) => {
    const e: number[] = [];
    for (const p of polls) if (p.kind === "arr" && p.key === "발산") for (const r of p.rows) {
      const truth = arrivedAt.get(r.btrainNo), b = Number(r.barvlDt);
      if (r.subwayId !== "1005" || !truth || b <= 0 || truth <= p.fetchedAt || truth - p.fetchedAt > 900_000) continue;
      e.push(Math.abs(p.fetchedAt + fn(b) * 1000 - truth) / 1000);
    }
    return { mae: e.reduce((a, x) => a + x, 0) / e.length, n: e.length };
  };

  it("the offset beats both the raw value and the old ×0.95", () => {
    const raw = err((b) => b), old = err((b) => b * 0.95), now = err((b) => adjustEta("1005", b));
    expect(raw.n).toBeGreaterThan(100);
    expect(now.mae).toBeLessThan(35);            // measured ~25 s
    expect(now.mae).toBeLessThan(old.mae - 20);  // ×0.95 was ~61 s
    expect(now.mae).toBeLessThan(raw.mae - 30);  // raw was ~72 s
  });
});
