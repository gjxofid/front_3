import type { NextRequest } from "next/server";
import { searchBusStops, nearbyBusStops } from "@/lib/server/sources";
import { ok, fail } from "@/lib/server/respond";
import { SourceError } from "@/lib/transit/types";

// GET /api/bus/stops?q=서울역          (search by name)
// GET /api/bus/stops?lat=37.55&lng=126.97&radius=400   (nearby)
export async function GET(req: NextRequest) {
  // Read the request outside try/catch (see subway/arrivals/route.ts)
  const p = req.nextUrl.searchParams;
  try {
    if (p.has("lat") || p.has("lng")) {
      const lat = Number(p.get("lat")), lng = Number(p.get("lng"));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new SourceError("BAD_INPUT", "위치 값이 올바르지 않아요.");
      const radius = p.has("radius") ? Number(p.get("radius")) : undefined;
      return ok({ stops: await nearbyBusStops(lat, lng, radius) }, 300);
    }
    return ok({ stops: await searchBusStops(p.get("q") ?? "") }, 86400);
  } catch (err) {
    return fail(err);
  }
}
