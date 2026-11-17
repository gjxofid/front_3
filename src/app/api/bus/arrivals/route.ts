import type { NextRequest } from "next/server";
import { getBusArrivals } from "@/lib/server/sources";
import { ok, fail } from "@/lib/server/respond";

// GET /api/bus/arrivals?arsId=02003
export async function GET(req: NextRequest) {
  // Read the request outside try/catch: during the build Next.js interrupts prerendering here
  // with an internal error that must not be caught.
  const arsId = req.nextUrl.searchParams.get("arsId") ?? "";
  // fresh=1: the user pressed refresh; skip our cache (see FORCED_MIN_AGE_MS) and the CDN
  const fresh = req.nextUrl.searchParams.has("fresh");
  try {
    const data = await getBusArrivals(arsId, { fresh });
    return ok({ ...data, fetchedAt: Date.now() }, fresh ? 0 : 5);
  } catch (err) {
    return fail(err);
  }
}
