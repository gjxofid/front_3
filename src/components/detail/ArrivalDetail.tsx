"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { RefreshCw } from "lucide-react";
import stationsData from "@/data/stations.json";
import type { Station } from "@/lib/transit/stations";
import { subwayLine } from "@/lib/transit/lines";
import { groupArrivals, liveEta, type ArrivalGroup } from "@/lib/transit/board";
import { tierOf } from "@/lib/transit/eta";
import type { Arrival } from "@/lib/transit/types";
import { fetchArrivals, REFRESH_MS } from "@/lib/client/board";
import { useFavorites, type Favorite } from "@/lib/client/favorites";
import { dataAge, useNow } from "@/lib/client/now";
import { LineBadge } from "@/components/LineBadge";
import { FavoriteToggle } from "@/components/FavoriteToggle";
import { RouteChip, Tags, etaText } from "@/components/ArrivalBits";
import { useToast } from "@/components/Toast";
import { ApproachStrip } from "@/components/ApproachStrip";

const STATIONS = stationsData as Station[];
// refresh button → newest data (skips caches); see markFresh in lib/client/board
let detailFresh = false;
const takeDetailFresh = () => { const f = detailFresh; detailFresh = false; return f; };
type Data = { arrivals: Arrival[]; stale: boolean; stopName?: string | null; fetchedAt?: number };

export function ArrivalDetail({ kind, id }: { kind: Favorite["kind"]; id: string }) {
  const station = kind === "subway" ? STATIONS.find((s) => s.id === id) : undefined;
  const { list } = useFavorites();
  const now = useNow();
  const { show, node: toast } = useToast();

  const q = useQuery({
    queryKey: ["arrivals", kind, id],
    queryFn: async ({ signal }) => {
      const d = (await fetchArrivals({ kind, id }, signal, takeDetailFresh())) as Data;
      return d;
    },
    enabled: kind === "bus" ? /^\d{5}$/.test(id) : !!station,
    refetchInterval: REFRESH_MS,
    // Back in the app: fetch right away, unless we fetched under 10 s ago (quick app switching
    // would only re-download the same data and reset the countdown).
    refetchOnWindowFocus: (q) => (Date.now() - q.state.dataUpdatedAt > 10_000 ? "always" : false),
    retry: false,
  });
  const groups = useMemo(() => groupArrivals(q.data?.arrivals ?? []), [q.data]);
  const elapsed = dataAge(now, q.data?.fetchedAt, q.dataUpdatedAt);

  const savedName = list.find((f) => f.kind === kind && f.id === id)?.name;
  const name = station?.name ?? q.data?.stopName ?? savedName ?? `정류장 ${id}`;
  const fav: Favorite = kind === "subway"
    ? { kind, id, name, lines: station?.lines ?? [] }
    : { kind, id, name };

  if (kind === "subway" && !station) {
    return <Header title="역을 찾을 수 없어요" sub="주소가 바뀌었거나 없는 역이에요." />;
  }

  // Subway: one section per line, directions inside. Bus: one flat list of routes.
  const sections: { title?: React.ReactNode; groups: ArrivalGroup[] }[] = kind === "subway"
    ? (station!.lines.map((l) => ({
        title: <span className="flex items-center gap-2"><LineBadge id={l} size="md" />{subwayLine(l).name}</span>,
        groups: groups.filter((g) => g.lineId === l),
      })).filter((s) => s.groups.length))
    : [{ groups }];

  return (
    <div>
      <Header
        title={kind === "subway" ? `${name}역` : name}
        sub={
          kind === "subway"
            ? <span className="flex flex-wrap gap-1">{station!.lines.map((l) => <LineBadge key={l} id={l} />)}</span>
            : <span className="tabular-nums">정류장 번호 {id}</span>
        }
        actions={
          <>
            <button type="button" onClick={() => { detailFresh = true; q.refetch(); }} aria-label="지금 새로고침" className="grid size-11 place-items-center rounded-full text-muted transition active:scale-90">
              <RefreshCw className={`size-5 ${q.isFetching ? "animate-spin" : ""}`} aria-hidden />
            </button>
            <FavoriteToggle fav={fav} onLimit={() => show("즐겨찾기는 최대 20개까지 담을 수 있어요")} className="bg-surface shadow-card" />
          </>
        }
      />

      {q.data?.stale && <p className="mb-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">정보 서버 응답이 늦어 조금 전 정보를 보여주고 있어요.</p>}
      {q.isPending && q.fetchStatus !== "idle" && <SkeletonSection />}
      {q.isError && <Notice>{q.error.message}</Notice>}
      {q.isSuccess && groups.length === 0 && <Notice>지금은 도착 예정 정보가 없어요</Notice>}

      <div className="space-y-4">
        {sections.map((s, i) => (
          <section key={i} className="rounded-[28px] border border-line bg-surface p-2">
            {s.title && <h2 className="px-3 pb-1 pt-2 text-[15px] font-bold">{s.title}</h2>}
            <ul>
              {s.groups.map((g, j) => (
                <motion.li key={g.key} className="border-b border-line pb-2 last:border-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: j * 0.04 } }}>
                  <DetailRow g={g} elapsed={elapsed} chip={!s.title} />
                  <ApproachStrip g={g} here={kind === "subway" ? name : "이 정류장"} elapsed={elapsed} />
                </motion.li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {q.isSuccess && (
        <p className="mt-4 text-center text-xs text-muted">
          {kind === "subway" ? "서울시 열린데이터광장 지하철 실시간 도착정보" : "서울시 버스정보시스템"} · 30초마다 갱신
        </p>
      )}
      {toast}
    </div>
  );
}

function Header({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-2">
      <div className="min-w-0">
        <h1 className="truncate text-[28px] font-extrabold tracking-[-0.03em]">{title}</h1>
        {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </div>
  );
}

const TIME_COLOR = { imminent: "text-accent", soon: "text-soon", later: "text-fg" } as const;

function DetailRow({ g, elapsed, chip }: { g: ArrivalGroup; elapsed: number; chip: boolean }) {
  const a = g.next[0];
  // colour follows the live countdown, so it turns red as the train gets close
  const tier = tierOf({ ...a, etaSec: liveEta(a, elapsed) });
  return (
    <div className="flex items-center gap-3 rounded-2xl px-3 py-3">
      {/* subway rows sit under their line's heading, so only bus rows need a chip */}
      {chip && <RouteChip g={g} />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[15px] font-semibold">
          <span className="truncate">{g.direction}</span>
          <Tags a={a} elapsed={elapsed} />
        </p>
        <p className="truncate text-xs text-muted">{a.message}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={`text-[20px] font-extrabold leading-tight tabular-nums ${TIME_COLOR[tier]}`}>{etaText(a, elapsed)}</p>
        {g.next[1] && <p className="text-xs text-muted tabular-nums">다음 {etaText(g.next[1], elapsed)}</p>}
      </div>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-[28px] border border-line bg-surface px-5 py-8 text-center text-sm text-muted">{children}</p>;
}

function SkeletonSection() {
  return (
    <div className="space-y-3 rounded-[28px] border border-line bg-surface p-5">
      {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-surface-2" />)}
    </div>
  );
}
