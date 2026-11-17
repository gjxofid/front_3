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
import { annotateDelays } from "@/lib/client/delay";
import type { Arrival } from "@/lib/transit/types";

describe("jumps after refresh", () => {
  it("does not count estimated times down", () => {
    expect(liveEta({ etaSec: 150, status: "approaching", etaSource: "estimated" }, 30)).toBe(150);
    expect(liveEta({ etaSec: 150, status: "approaching", etaSource: "exact" }, 30)).toBe(120);
  });

  it("keeps counting down while the source repeats itself, accepts real news (live 강남 values)", () => {
    const a = (id: string, eta: number, at: string | null = "방배", stopsAway = 3) =>
      ({ id, etaSec: eta, etaSource: "exact", status: "approaching", stopsAway, at }) as Arrival;
    // what the deployed API returned 22:58:14 → 22:58:30 → 22:58:45 (another server answered +10 s)
    expect(annotateDelays([a("t1", 52)], 1_000_000)[0].etaSec).toBe(52);
    expect(annotateDelays([a("t1", 62)], 1_016_000)[0].etaSec).toBe(36); // no new position: no jump up
    expect(annotateDelays([a("t1", 46)], 1_031_000)[0].etaSec).toBe(21);
    // the train reports a new position and is clearly later than we counted: shown, and labelled
    const moved = annotateDelays([a("t1", 60, "서초", 2)], 1_046_000)[0];
    expect(moved.etaSec).toBe(60);
    expect(moved.delayedSec).toBe(54);
    // a normal update (sooner than predicted) is taken as is
    const t2 = annotateDelays([a("t2", 300)], 2_000_000)[0];
    expect(annotateDelays([{ ...t2, etaSec: 200, at: "서초", stopsAway: 2 }], 2_030_000)[0]).toMatchObject({ etaSec: 200 });
  });
});

import { normalizeSubway, pruneAnchors, type AnchorStore } from "@/lib/transit/subway";

describe("subway countdown anchored to the first sighting", () => {
  // Shape of the live 강남 data measured on 2026-11-17: recptnDt re-stamped every 16 s, barvlDt unchanged.
  const row = (recptn: string, barvlDt: string, msg3 = "방배") => ({
    subwayId: "1002", updnLine: "내선", trainLineNm: "성수행 - 역삼방면", statnNm: "강남", btrainNo: "2481",
    barvlDt, recptnDt: `2026-11-17 ${recptn}`, arvlMsg2: "4분 30초 후", arvlMsg3: msg3, arvlCd: "99",
    ordkey: "11003성수0", btrainSttus: "일반", lstcarAt: "0",
  });
  const kst = (t: string) => Date.parse(`2026-11-17T${t}+09:00`);
  const eta = (r: ReturnType<typeof row>, now: number, anchors?: AnchorStore) =>
    normalizeSubway({ errorMessage: { code: "INFO-000" }, realtimeArrivalList: [r] } as never, now, anchors)[0].etaSec;

  it("without anchors every refresh jumps back up (the bug)", () => {
    expect(eta(row("22:52:52", "270"), kst("22:52:53"))).toBe(269);
    expect(eta(row("22:53:24", "270"), kst("22:53:25"))).toBe(269); // 32 s later, same number again
  });

  it("with anchors the time keeps going down while the source repeats itself", () => {
    const anchors: AnchorStore = new Map();
    expect(eta(row("22:52:52", "270"), kst("22:52:53"), anchors)).toBe(269);
    expect(eta(row("22:53:08", "270"), kst("22:53:09"), anchors)).toBe(253);
    expect(eta(row("22:53:24", "270"), kst("22:53:25"), anchors)).toBe(237);
    // the train reports a new position: a new anchor
    expect(eta(row("22:53:40", "180", "서초"), kst("22:53:41"), anchors)).toBe(179);
    pruneAnchors(anchors, kst("23:30:00"));
    expect(anchors.size).toBe(0);
  });

  it("a manual refresh can skip a cache entry that is still inside its TTL", async () => {
    let t = 0;
    const c = createTtlCache<number>({ ttlMs: 10_000, now: () => t });
    await c.get("k", async () => 1);
    t = 5_000;
    expect((await c.get("k", async () => 2)).value).toBe(1);
    expect((await c.get("k", async () => 3, { maxAgeMs: 3_000 })).value).toBe(3);
  });
});
