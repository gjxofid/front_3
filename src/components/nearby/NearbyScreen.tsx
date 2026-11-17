"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Bus, LocateFixed, MapPin, TrainFront } from "lucide-react";
import stationsData from "@/data/stations.json";
import { nearbyStations, type Station } from "@/lib/transit/stations";
import type { BusStop } from "@/lib/transit/types";
import { fetchJson } from "@/lib/client/api";
import { LineBadge } from "@/components/LineBadge";
import { FavoriteToggle } from "@/components/FavoriteToggle";
import { useToast } from "@/components/Toast";

const STATIONS = stationsData as Station[];
type Pos = { lat: number; lng: number; accuracy: number };
type State = { kind: "idle" } | { kind: "locating" } | { kind: "ok"; pos: Pos } | { kind: "error"; message: string };

const GEO_ERRORS: Record<number, string> = {
  1: "위치 권한이 꺼져 있어요. 브라우저 설정에서 이 사이트의 위치 접근을 허용해 주세요.",
  2: "현재 위치를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.",
  3: "위치 확인이 너무 오래 걸려요. 다시 시도해 주세요.",
};

/** Walking time at ~67 m/min (4 km/h), rounded up. */
const walk = (m: number) => `${m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`} · 도보 ${Math.max(1, Math.ceil(m / 67))}분`;

export function NearbyScreen() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const { show, node: toast } = useToast();

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setState({ kind: "error", message: "이 브라우저는 위치 기능을 지원하지 않아요." });
      return;
    }
    setState({ kind: "locating" });
    navigator.geolocation.getCurrentPosition(
      (p) => setState({ kind: "ok", pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) } }),
      (e) => setState({ kind: "error", message: GEO_ERRORS[e.code] ?? GEO_ERRORS[2] }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  // If permission was already given, find the position right away; otherwise wait for a tap.
  useEffect(() => {
    let cancelled = false;
    navigator.permissions?.query({ name: "geolocation" }).then((s) => {
      if (!cancelled && s.state === "granted") locate();
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [locate]);

  const pos = state.kind === "ok" ? state.pos : null;
  const subway = useMemo(() => (pos ? nearbyStations(STATIONS, pos, 1500, 5) : []), [pos]);
  // ~100 m grid: small moves reuse the cached answer
  const key = pos ? [pos.lat.toFixed(3), pos.lng.toFixed(3)] : null;
  const bus = useQuery({
    queryKey: ["bus-nearby", key],
    queryFn: ({ signal }) => fetchJson<{ stops: BusStop[] }>(`/api/bus/stops?lat=${key![0]}&lng=${key![1]}&radius=400`, signal),
    enabled: !!key,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const onLimit = () => show("즐겨찾기는 최대 20개까지 담을 수 있어요");

  if (!pos) {
    return (
      <div className="mt-6 flex flex-col items-center rounded-3xl border border-line bg-surface px-6 py-12 text-center">
        <motion.div
          className="mb-5 grid size-16 place-items-center rounded-full bg-accent-soft text-accent"
          animate={state.kind === "locating" ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={state.kind === "locating" ? { repeat: Infinity, duration: 1.2 } : undefined}
        >
          <MapPin className="size-8" aria-hidden />
        </motion.div>
        <p className="text-lg font-bold">{state.kind === "locating" ? "위치를 확인하고 있어요" : "가까운 역과 정류장을 찾아요"}</p>
        <p className="mt-1 text-sm text-muted" role={state.kind === "error" ? "alert" : undefined}>
          {state.kind === "error" ? state.message : "위치는 이 기기에서만 쓰이고 저장하지 않아요."}
        </p>
        <button
          onClick={locate}
          disabled={state.kind === "locating"}
          className="mt-6 flex items-center gap-2 rounded-full bg-fg px-5 py-3 text-sm font-bold text-bg transition active:scale-95 disabled:opacity-50"
        >
          <LocateFixed className="size-4" aria-hidden />
          {state.kind === "error" ? "다시 시도" : "내 위치로 찾기"}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between px-1 text-sm text-muted">
        <span>오차 약 {pos.accuracy}m</span>
        <button onClick={locate} className="flex items-center gap-1 font-semibold text-fg"><LocateFixed className="size-4" aria-hidden />위치 새로고침</button>
      </div>

      <h2 className="mb-2 mt-4 flex items-center gap-1.5 px-1 text-sm font-bold text-muted"><TrainFront className="size-4" aria-hidden />지하철역 · 1.5km 이내</h2>
      <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
        {subway.length === 0 && <li className="px-4 py-5 text-center text-sm text-muted">가까운 지하철역이 없어요</li>}
        {subway.map(({ station: s, distance }, i) => (
          <NearRow key={s.id} i={i} href={`/station/${s.id}`}
            title={`${s.name}역`}
            sub={<><span className="flex gap-0.5">{s.lines.map((l) => <LineBadge key={l} id={l} />)}</span><span>{walk(distance)}</span></>}
            toggle={<FavoriteToggle fav={{ kind: "subway", id: s.id, name: s.name, lines: s.lines }} onLimit={onLimit} />}
          />
        ))}
      </ul>

      <h2 className="mb-2 mt-6 flex items-center gap-1.5 px-1 text-sm font-bold text-muted"><Bus className="size-4" aria-hidden />버스 정류장 · 400m 이내</h2>
      <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
        {bus.isPending && <li className="px-4 py-5 text-center text-sm text-muted">정류장을 찾는 중…</li>}
        {bus.isError && <li className="px-4 py-5 text-center text-sm text-muted">{bus.error.message}</li>}
        {bus.isSuccess && bus.data.stops.length === 0 && <li className="px-4 py-5 text-center text-sm text-muted">가까운 정류장이 없어요</li>}
        {bus.data?.stops.slice(0, 10).map((s, i) => (
          <NearRow key={s.arsId} i={i} href={`/stop/${s.arsId}`}
            title={s.name}
            sub={<><span className="tabular-nums">{s.arsId}</span>{s.distance !== undefined && <span>{walk(s.distance)}</span>}</>}
            toggle={<FavoriteToggle fav={{ kind: "bus", id: s.arsId, name: s.name }} onLimit={onLimit} />}
          />
        ))}
      </ul>
      {toast}
    </div>
  );
}

function NearRow({ i, href, title, sub, toggle }: { i: number; href: string; title: string; sub: React.ReactNode; toggle: React.ReactNode }) {
  return (
    <motion.li initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.04 } }} className="border-b border-line last:border-0">
      <Link href={href} className="flex items-center gap-3 py-2 pl-4 pr-1.5 transition active:bg-surface-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-bold">{title}</p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">{sub}</div>
        </div>
        {toggle}
      </Link>
    </motion.li>
  );
}
