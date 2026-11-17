import type { NextRequest } from "next/server";
import { getBusArrivals } from "@/lib/server/sources";
import { ok, fail } from "@/lib/server/respond";

// GET /api/bus/arrivals?arsId=02003
export async function GET(req: NextRequest) {
  // Read the request outside try/catch: during the build Next.js interrupts prerendering here
  // with an internal error that must not be caught.
  const arsId = req.nextUrl.searchParams.get("arsId") ?? "";
  try {
    const data = await getBusArrivals(arsId);
    return ok({ ...data, fetchedAt: Date.now() }, 15);
  } catch (err) {
    return fail(err);
  }
}
