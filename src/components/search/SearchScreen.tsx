"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { Bus, Search, TrainFront, X } from "lucide-react";
import stationsData from "@/data/stations.json";
import { searchStations, type Station } from "@/lib/transit/stations";
import type { BusStop } from "@/lib/transit/types";
import { LineBadge } from "@/components/LineBadge";
import { FavoriteToggle } from "@/components/FavoriteToggle";
import { useToast } from "@/components/Toast";
import { fetchJson } from "@/lib/client/api";

const STATIONS = stationsData as Station[];
type Filter = "all" | "subway" | "bus";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "subway", label: "지하철" },
  { id: "bus", label: "버스" },
];
const EXAMPLES = ["강남", "서울역", "ㅎㄷ", "여의도"];
const BUS_PAGE = 12;

/** A different name for the station worth showing ("강변(동서울터미널)"), not just "강변역". */
const altName = (s: Station) => s.aliases.find((a) => a !== s.name && a !== `${s.name}역`);

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Bold the first match of the query inside a name (skipped for initial-consonant queries). */
function Highlight({ text, q }: { text: string; q: string }) {
  const full = q.trim();
  // "서울역" highlights all of "서울역" in a bus stop name, and "서울" in a station name
  const term = text.includes(full) ? full : full.replace(/역$/, "");
  const i = term && !/^[ㄱ-ㅎ]+$/.test(term) ? text.indexOf(term) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-extrabold text-accent-ink">{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}

export function SearchScreen() {
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [filter, setFilter] = useState<Filter>("all");
  const [busLimit, setBusLimit] = useState(BUS_PAGE);
  const { show, node: toast } = useToast();

  // Subway search is local and instant; deferring keeps typing smooth on slow phones.
  const deferredQ = useDeferredValue(q);
  const subway = useMemo(() => searchStations(STATIONS, deferredQ, 8), [deferredQ]);

  // Bus search hits the API, so wait for a pause in typing.
  const busQ = useDebounced(q.trim(), 300);
  const busEnabled = filter !== "subway" && busQ.length >= 2 && !/^[ㄱ-ㅎ]+$/.test(busQ);
  const bus = useQuery({
    queryKey: ["bus-stops", busQ],
    queryFn: ({ signal }) => fetchJson<{ stops: BusStop[] }>(`/api/bus/stops?q=${encodeURIComponent(busQ)}`, signal),
    enabled: busEnabled,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

  // Keep the query in the URL so "back" from a detail page restores the results.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (busQ) url.searchParams.set("q", busQ);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }, [busQ]);

  const onLimit = () => show("즐겨찾기는 최대 20개까지 담을 수 있어요");
  const hasQuery = q.trim().length > 0;
  const showSubway = filter !== "bus" && hasQuery;
  const showBus = filter !== "subway" && hasQuery;
  const stops = bus.data?.stops ?? [];

  return (
    <div>
      {/* Search field */}
      <div className="sticky top-0 z-20 -mx-4 bg-bg/85 px-4 pb-3 pt-1 backdrop-blur-xl">
        <label className="flex h-13 items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 shadow-card transition focus-within:border-accent">
          <Search className="size-5 shrink-0 text-muted" aria-hidden />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setBusLimit(BUS_PAGE); }}
            placeholder="역 이름, 정류장 이름 (초성도 돼요)"
            aria-label="역 또는 정류장 검색"
            enterKeyHint="search"
            autoFocus
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:text-muted"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="검색어 지우기" className="grid size-7 place-items-center rounded-full bg-surface-2 text-muted">
              <X className="size-4" aria-hidden />
            </button>
          )}
        </label>

        <div role="tablist" aria-label="검색 대상" className="mt-3 flex gap-1 rounded-full bg-surface-2 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`relative flex-1 rounded-full py-2 text-sm font-semibold transition-colors ${filter === f.id ? "text-fg" : "text-muted"}`}
            >
              {filter === f.id && (
                <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-full bg-surface shadow-card" transition={{ type: "spring", stiffness: 500, damping: 38 }} />
              )}
              <span className="relative">{f.label}</span>
            </button>
          ))}
        </div>
      </div>

      {!hasQuery && (
        <div className="mt-6">
          <p className="mb-3 text-sm font-semibold text-muted">이렇게 찾아보세요</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <button key={e} onClick={() => setQ(e)} className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold transition active:scale-95">
                {e}
              </button>
            ))}
          </div>
          <p className="mt-6 text-sm leading-relaxed text-muted">
            ☆를 누르면 즐겨찾기에 담겨요. 즐겨찾기 화면에서는 곧 도착하는 차일수록 카드가 크게 보여요.
          </p>
        </div>
      )}

      {showSubway && (
        <Section icon={<TrainFront className="size-4" aria-hidden />} title="지하철역" count={subway.length}>
          {subway.length === 0 && <Empty>일치하는 역이 없어요</Empty>}
          {subway.map((s, i) => (
            <Row key={s.id} i={i} href={`/station/${s.id}`}>
              <div className="min-w-0 flex-1 py-1.5">
                <p className="truncate text-[16px] font-bold"><Highlight text={s.name} q={deferredQ} />역</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {s.lines.map((l) => <LineBadge key={l} id={l} />)}
                  {s.realtime === false ? (
                    <span className="ml-0.5 text-xs text-muted">실시간 미제공</span>
                  ) : altName(s) ? (
                    <span className="ml-0.5 truncate text-xs text-muted">{altName(s)}</span>
                  ) : null}
                </div>
              </div>
              <FavoriteToggle fav={{ kind: "subway", id: s.id, name: s.name, lines: s.lines }} onLimit={onLimit} />
            </Row>
          ))}
        </Section>
      )}

      {showBus && (
        <Section icon={<Bus className="size-4" aria-hidden />} title="버스 정류장" count={busEnabled ? stops.length : undefined}>
          {!busEnabled && q.trim().length > 0 && <Empty>{/^[ㄱ-ㅎ]+$/.test(q.trim()) ? "정류장은 초성 검색이 안 돼요" : "두 글자 이상 입력해 주세요"}</Empty>}
          {busEnabled && bus.isPending && <Skeleton />}
          {busEnabled && bus.isError && <Empty>{bus.error.message}</Empty>}
          {busEnabled && bus.isSuccess && stops.length === 0 && <Empty>일치하는 정류장이 없어요</Empty>}
          {stops.slice(0, busLimit).map((s, i) => (
            <Row key={s.arsId} i={i} href={`/stop/${s.arsId}`}>
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">
                <Bus className="size-[18px]" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-bold"><Highlight text={s.name} q={busQ} /></p>
                <p className="text-xs tabular-nums text-muted">정류장 번호 {s.arsId}</p>
              </div>
              <FavoriteToggle fav={{ kind: "bus", id: s.arsId, name: s.name }} onLimit={onLimit} />
            </Row>
          ))}
          {stops.length > busLimit && (
            <li>
              <button onClick={() => setBusLimit((n) => n + BUS_PAGE)} className="w-full py-3 text-sm font-semibold text-muted">
                {stops.length - busLimit}개 더 보기
              </button>
            </li>
          )}
        </Section>
      )}
      {toast}
    </div>
  );
}

function Section({ icon, title, count, children }: { icon: React.ReactNode; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 flex items-center gap-1.5 px-1 text-sm font-bold text-muted">
        {icon}
        {title}
        {count !== undefined && count > 0 && <span className="tabular-nums">{count}</span>}
      </h2>
      <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </section>
  );
}

function Row({ i, href, children }: { i: number; href: string; children: React.ReactNode }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.025 } }}
      exit={{ opacity: 0 }}
      className="border-b border-line last:border-0"
    >
      <Link href={href} className="flex items-center gap-3 py-1.5 pl-4 pr-1.5 transition active:bg-surface-2">
        {children}
      </Link>
    </motion.li>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <li className="px-4 py-5 text-center text-sm text-muted">{children}</li>;
}

function Skeleton() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-0">
          <div className="size-9 animate-pulse rounded-xl bg-surface-2" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-1/4 animate-pulse rounded bg-surface-2" />
          </div>
        </li>
      ))}
    </>
  );
}
