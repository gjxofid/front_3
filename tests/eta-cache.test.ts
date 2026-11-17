import { describe, it, expect, vi } from "vitest";
import { tierOf, formatEta, byEta } from "@/lib/transit/eta";
import { createTtlCache } from "@/lib/server/cache";
import type { Arrival } from "@/lib/transit/types";

const a = (over: Partial<Arrival>): Arrival => ({
  id: "x", mode: "subway", line: "2호선", lineId: "1002", lineColor: "#000", direction: "", etaSec: 300,
  etaSource: "exact", status: "approaching", message: "", express: false, isLast: false,
  observedAt: 0, stale: false, stopsAway: null, at: null, ...over,
});

describe("tierOf (favourite card sizes)", () => {
  it("uses 3 and 10 minute boundaries", () => {
    expect(tierOf(a({ etaSec: 180 }))).toBe("imminent");
    expect(tierOf(a({ etaSec: 181 }))).toBe("soon");
    expect(tierOf(a({ etaSec: 600 }))).toBe("soon");
    expect(tierOf(a({ etaSec: 601 }))).toBe("later");
  });
  it("arriving is always imminent; unknown, waiting and ended are later", () => {
    expect(tierOf(a({ status: "arriving", etaSec: null }))).toBe("imminent");
    expect(tierOf(a({ etaSec: null }))).toBe("later");
    expect(tierOf(a({ status: "waiting", etaSec: null }))).toBe("later");
    expect(tierOf(a({ status: "ended", etaSec: null }))).toBe("later");
  });
});

describe("formatEta", () => {
  it("reads naturally", () => {
    expect(formatEta(a({ etaSec: 30 }))).toBe("곧 도착");
    expect(formatEta(a({ etaSec: 150 }))).toBe("2분 30초");
    expect(formatEta(a({ etaSec: 720 }))).toBe("12분");
    expect(formatEta(a({ etaSec: 230, etaSource: "estimated" }))).toBe("약 3분");
    expect(formatEta(a({ status: "ended", etaSec: null }))).toBe("운행 종료");
    expect(formatEta(a({ status: "waiting", etaSec: null }))).toBe("출발 대기");
  });
});

describe("byEta", () => {
  it("puts arriving first and ended last", () => {
    const list = [
      a({ id: "end", status: "ended", etaSec: null }),
      a({ id: "far", etaSec: 900 }),
      a({ id: "now", status: "arriving", etaSec: 0 }),
      a({ id: "unk", etaSec: null }),
      a({ id: "near", etaSec: 120 }),
    ].sort(byEta);
    expect(list.map((x) => x.id)).toEqual(["now", "near", "far", "unk", "end"]);
  });
});

describe("createTtlCache", () => {
  it("serves hits within the TTL and reloads after it", async () => {
    let t = 0;
    const cache = createTtlCache<number>({ ttlMs: 1000, now: () => t });
    const load = vi.fn(async () => 42);
    expect((await cache.get("k", load)).hit).toBe(false);
    t = 999;
    expect((await cache.get("k", load)).hit).toBe(true);
    t = 1001;
    await cache.get("k", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one upstream call between concurrent requests", async () => {
    const cache = createTtlCache<number>({ ttlMs: 1000 });
    let resolve!: (v: number) => void;
    const load = vi.fn(() => new Promise<number>((r) => { resolve = r; }));
    const p1 = cache.get("k", load), p2 = cache.get("k", load);
    resolve(7);
    expect((await p1).value).toBe(7);
    expect((await p2).value).toBe(7);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("serves a recently expired value when the upstream fails, but does not cache errors", async () => {
    let t = 0;
    const cache = createTtlCache<number>({ ttlMs: 1000, staleIfErrorMs: 5000, now: () => t });
    await cache.get("k", async () => 1);
    t = 2000;
    const r = await cache.get("k", async () => { throw new Error("down"); });
    expect(r).toEqual({ value: 1, hit: true, stale: true, storedAt: 0 });
    t = 7000;
    await expect(cache.get("k", async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect((await cache.get("k", async () => 2)).value).toBe(2);
  });
});

import { formatEta as fmt, isExpectedArrival } from "@/lib/transit/eta";
describe("arrival texts", () => {
  it("says 도착 only when it is confirmed or the countdown ran out (then tagged 예상)", () => {
    expect(fmt({ status: "arrived", etaSec: 0, etaSource: "estimated" })).toBe("도착");
    expect(isExpectedArrival({ status: "arrived" }, 0)).toBe(false);
    expect(fmt({ status: "approaching", etaSec: 0, etaSource: "exact" })).toBe("도착");
    expect(isExpectedArrival({ status: "approaching" }, 0)).toBe(true);
    expect(fmt({ status: "approaching", etaSec: 40, etaSource: "exact" })).toBe("곧 도착");
    expect(fmt({ status: "arriving", etaSec: 15, etaSource: "estimated", message: "강남 진입" })).toBe("진입 중");
    expect(fmt({ status: "arriving", etaSec: 50, etaSource: "exact", message: "곧 도착" })).toBe("곧 도착");
  });
});
