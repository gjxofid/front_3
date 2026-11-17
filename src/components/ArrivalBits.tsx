// Small pieces shared by the favourites board and the detail pages.

import { LineBadge } from "@/components/LineBadge";
import { textOn } from "@/lib/transit/lines";
import { liveEta, type ArrivalGroup } from "@/lib/transit/board";
import { formatEta, isExpectedArrival } from "@/lib/transit/eta";
import type { Arrival } from "@/lib/transit/types";

/** Route chip: subway line badge or a coloured bus route number. */
export function RouteChip({ g, size = "sm" }: { g: ArrivalGroup; size?: "sm" | "md" }) {
  if (g.mode === "subway") return <LineBadge id={g.lineId} size={size} />;
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-md px-1.5 font-extrabold tabular-nums leading-none ${size === "md" ? "h-6 text-[13px]" : "h-5 text-[11px]"}`}
      style={{ backgroundColor: g.lineColor, color: textOn(g.lineColor) }}
    >
      {g.line}
    </span>
  );
}

export function Tags({ a, elapsed = 0 }: { a: Arrival; elapsed?: number }) {
  return (
    <>
      {isExpectedArrival(a, liveEta(a, elapsed)) && (
        <span className="shrink-0 rounded bg-surface-2 px-1 text-[10px] font-bold text-muted" title="남은 시간이 다 됐지만 아직 도착 정보는 오지 않았어요">
          예상
        </span>
      )}
      {a.delayedSec && (
        <span className="shrink-0 rounded bg-surface-2 px-1 text-[10px] font-bold text-muted" title="직전 갱신보다 늦어졌어요">
          지연 +{a.delayedSec >= 60 ? `${Math.round(a.delayedSec / 60)}분` : `${a.delayedSec}초`}
        </span>
      )}
      {a.express && <span className="rounded bg-surface-2 px-1 text-[10px] font-bold text-fg">급행</span>}
      {a.isLast && <span className="rounded border border-accent/60 px-1 text-[10px] font-bold text-accent-ink">막차</span>}
    </>
  );
}

export const etaText = (a: Arrival, elapsed: number) => formatEta({ ...a, etaSec: liveEta(a, elapsed) });

