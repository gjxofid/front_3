import type { NextRequest } from "next/server";
import { getSubwayArrivals } from "@/lib/server/sources";
import { ok, fail } from "@/lib/server/respond";

// GET /api/subway/arrivals?station=강남
// GET /api/subway/arrivals?station=양평&lines=1005   (optional: only these lines)
export async function GET(req: NextRequest) {
  // Read the request outside try/catch: during the build Next.js interrupts prerendering here
  // with an internal error that must not be caught.
  const station = req.nextUrl.searchParams.get("station") ?? "";
  const lines = (req.nextUrl.searchParams.get("lines") ?? "").split(",").filter((l) => /^\d{4}$/.test(l));
  try {
    const data = await getSubwayArrivals(station, lines);
    return ok({ ...data, fetchedAt: Date.now() }, 15);
  } catch (err) {
    return fail(err);
  }
}
