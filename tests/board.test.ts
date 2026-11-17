import { describe, expect, it } from "vitest";
import { applyPin, cardTier, groupArrivals, liveEta, orderCards, pinKey } from "@/lib/transit/board";
import { textOn } from "@/lib/transit/lines";
import type { Arrival } from "@/lib/transit/types";

let n = 0;
const arr = (p: Partial<Arrival>): Arrival => ({
  id: String(n++), mode: "subway", line: "2호선", lineId: "1002", lineColor: "#00A84D", direction: "성수행",
  etaSec: 300, etaSource: "exact", status: "running", message: "", express: false, isLast: false,
  observedAt: 0, stale: false, stopsAway: null, at: null, ...p,
});

describe("groupArrivals", () => {
  it("groups subway by line + direction, keeps two per group, soonest group first", () => {
    const g = groupArrivals([
      arr({ etaSec: 900 }), arr({ etaSec: 100 }), arr({ etaSec: 500 }),
      arr({ direction: "신도림행", etaSec: 60 }),
    ]);
    expect(g.map((x) => x.direction)).toEqual(["신도림행", "성수행"]);
    expect(g[1].next.map((a) => a.etaSec)).toEqual([100, 500]);
  });

  it("groups bus by route regardless of direction text", () => {
    const g = groupArrivals([
      arr({ mode: "bus", lineId: "100", direction: "A 방면", etaSec: 200 }),
      arr({ mode: "bus", lineId: "100", direction: "A 방면", etaSec: 800 }),
      arr({ mode: "bus", lineId: "200", direction: "B 방면", etaSec: 50 }),
    ]);
    expect(g.map((x) => x.lineId)).toEqual(["200", "100"]);
  });

  it("puts ended and waiting after running", () => {
    const g = groupArrivals([
      arr({ lineId: "1", status: "ended", etaSec: null }),
      arr({ lineId: "2", status: "waiting", etaSec: null }),
      arr({ lineId: "3", etaSec: 1200 }),
    ]);
    expect(g.map((x) => x.lineId)).toEqual(["3", "2", "1"]);
  });
});

describe("cardTier / orderCards", () => {
  it("tiers by the soonest arrival", () => {
    expect(cardTier(groupArrivals([arr({ etaSec: 120 })]))).toBe("imminent");
    expect(cardTier(groupArrivals([arr({ etaSec: 420 })]))).toBe("soon");
    expect(cardTier(groupArrivals([arr({ etaSec: 1200 })]))).toBe("later");
    expect(cardTier(groupArrivals([arr({ status: "arriving", etaSec: null })]))).toBe("imminent");
    expect(cardTier([])).toBe("later");
  });

  it("orders by tier, then eta, and keeps user order on ties", () => {
    const card = (name: string, etaSec: number | null) => {
      const groups = etaSec === null ? [] : groupArrivals([arr({ etaSec })]);
      return { name, groups, tier: cardTier(groups) };
    };
    const out = orderCards([card("a", 1500), card("b", null), card("c", 400), card("d", 90), card("e", 1500)]);
    expect(out.map((c) => c.name)).toEqual(["d", "c", "a", "e", "b"]);
  });
});

describe("liveEta", () => {
  it("counts down and stops at zero", () => {
    expect(liveEta({ etaSec: 100, status: "running" }, 30)).toBe(70);
    expect(liveEta({ etaSec: 10, status: "running" }, 30)).toBe(0);
    expect(liveEta({ etaSec: null, status: "waiting" }, 30)).toBeNull();
  });
});

describe("textOn", () => {
  it("keeps white on dark line colours and switches to dark text on light ones", () => {
    expect(textOn("#0052A4")).toBe("#ffffff"); // 1호선
    expect(textOn("#00A84D")).toBe("#ffffff"); // 2호선
    expect(textOn("#FABE00")).toBe("#111111"); // 수인분당
    expect(textOn("#B0CE18")).toBe("#111111"); // 우이신설
    expect(textOn("#BDB092")).toBe("#111111"); // 9호선
  });
});

describe("pinned direction", () => {
  it("pins by line + platform side so alternating destinations stay together", () => {
    const g = groupArrivals([
      arr({ direction: "신도림행 · 교대방면", etaSec: 60 }),
      arr({ direction: "성수행 · 역삼방면", etaSec: 400 }),
      arr({ direction: "잠실행 · 역삼방면", etaSec: 200 }),
    ]);
    const pin = pinKey(g.find((x) => x.direction.startsWith("성수행"))!);
    expect(pin).toBe("1002|역삼방면");
    expect(applyPin(g, pin).map((x) => x.direction)).toEqual(["잠실행 · 역삼방면", "성수행 · 역삼방면", "신도림행 · 교대방면"]);
    // the card size now follows the pinned side (200 s = soon), not the 60 s train on the other side
    expect(cardTier(g)).toBe("imminent");
    expect(cardTier(applyPin(g, pin))).toBe("soon");
  });
  it("leaves the order alone when nothing matches the pin", () => {
    const g = groupArrivals([arr({ etaSec: 60 }), arr({ direction: "x · y방면", etaSec: 90 })]);
    expect(applyPin(g, "9999|없음")).toEqual(g);
    expect(pinKey({ mode: "bus", lineId: "100100412", direction: "인천공항 방면" })).toBe("bus:100100412");
  });
});

describe("subway countdown speed", () => {
  it("counts exact subway times down at 1/4 speed, bus times in real seconds", () => {
    expect(liveEta({ etaSec: 100, status: "approaching", etaSource: "exact", mode: "subway" }, 40)).toBe(90);
    expect(liveEta({ etaSec: 100, status: "approaching", etaSource: "exact", mode: "bus" }, 40)).toBe(60);
  });
});
