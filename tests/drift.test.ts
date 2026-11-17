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

  it("labels a train that is later than the countdown predicted (real data from 강남)", () => {
    const a = (eta: number) => ({ id: "1002-3473-외선", etaSec: eta, etaSource: "exact", status: "approaching" }) as Arrival;
    annotateDelays([a(106)], 1_000_000);
    // 31 s later the API still said 107 s: predicted 75 s, so +32 s
    expect(annotateDelays([a(107)], 1_031_000)[0].delayedSec).toBe(32);
    // a normal update (counted down as expected) is not labelled
    expect(annotateDelays([a(80)], 1_061_000)[0].delayedSec).toBeUndefined();
  });
});
