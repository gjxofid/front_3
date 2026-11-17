import "server-only";
import { SourceError } from "@/lib/transit/types";

const STATUS: Record<SourceError["code"], number> = {
  BAD_INPUT: 400,
  NO_DATA: 404,
  BAD_KEY: 500,
  UPSTREAM: 502,
};

/** JSON response with a CDN cache header so many users share one upstream call. */
export function ok(data: unknown, sMaxAge: number) {
  return Response.json(data, {
    headers: {
      "Cache-Control": sMaxAge > 0 ? `public, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge}` : "no-store",
    },
  });
}

export function fail(err: unknown) {
  if (err instanceof SourceError) {
    // A missing or wrong key is the operator's problem, not the user's: keep details in the logs.
    if (err.code === "BAD_KEY") console.error("[transit]", err.message);
    const message = err.code === "BAD_KEY" ? "서버 설정 문제로 정보를 불러오지 못했어요." : err.message;
    return Response.json({ error: { code: err.code, message } }, { status: STATUS[err.code], headers: { "Cache-Control": "no-store" } });
  }
  console.error("[transit] unexpected", err);
  return Response.json(
    { error: { code: "UPSTREAM", message: "알 수 없는 오류가 발생했어요." } },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
