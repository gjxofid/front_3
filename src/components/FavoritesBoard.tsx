"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LayoutGroup, motion, AnimatePresence } from "motion/react";
import { AlertTriangle, Bus, ChevronRight, Pin, RefreshCw, Star } from "lucide-react";
import { favKey, useFavorites, type Favorite } from "@/lib/client/favorites";
import { markFresh, REFRESH_MS, useBoard, type CardResult } from "@/lib/client/board";
import { dataAge, useNow } from "@/lib/client/now";
import { applyPin, cardTier, groupArrivals, liveEta, orderCards, pinKey, type ArrivalGroup } from "@/lib/transit/board";
import { IMMINENT_SEC, type Tier } from "@/lib/transit/eta";
import { LineBadge } from "@/components/LineBadge";
import { RouteChip, Tags, etaText } from "@/components/ArrivalBits";
import { useToast } from "@/components/Toast";
import { ApproachStrip } from "@/components/ApproachStrip";

interface Card {
  fav: Favorite;
  result?: CardResult;
  groups: ArrivalGroup[];
  tier: Tier;
}

const SPRING = { type: "spring", stiffness: 380, damping: 34 } as const;

export function FavoritesBoard() {
  const { list, remove, restore, setPin } = useFavorites();
  const board = useBoard(list);
  const now = useNow();
  const { show, node: toast } = useToast();

  // Tiers and order come only from fetched data, so cards change size/position only on refresh.
  const cards = useMemo(() => {
    const built: Card[] = list.map((fav) => {
      const result = board.data?.[favKey(fav)];
      // a pinned line/direction (tapped by the user) goes first and decides the card size
      const groups = result?.ok ? applyPin(groupArrivals(result.arrivals), fav.pin) : [];
      return { fav, result, groups, tier: cardTier(groups) };
    });
    return orderCards(built);
  }, [list, board.data]);

  if (!list.length) return <EmptyState />;

  // Seconds since this data arrived in the browser; drives the refresh ring.
  // Each card's countdown uses its own server time instead (see FavCard).
  const elapsed = now && board.dataUpdatedAt ? Math.max(0, (now - board.dataUpdatedAt) / 1000) : 0;

  const onRemove = (fav: Favorite) => {
    const index = list.findIndex((f) => favKey(f) === favKey(fav));
    remove(fav);
    show(`${withObjectParticle(displayName(fav))} 뺐어요`, { label: "되돌리기", onClick: () => restore(fav, index) });
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between px-1">
        <p className="text-sm text-muted">
          <span className="font-bold text-fg tabular-nums">{list.length}</span>곳 · 30초마다 갱신
        </p>
        <RefreshButton
          progress={board.dataUpdatedAt ? Math.min(1, elapsed / (REFRESH_MS / 1000)) : 0}
          spinning={board.isFetching}
          onClick={() => { markFresh(); board.refetch(); }}
        />
      </div>

      <LayoutGroup>
        <ul className="flex flex-col gap-3">
          <AnimatePresence initial={false} mode="popLayout">
            {cards.map((c) => (
              <motion.li
                key={favKey(c.fav)}
                layout
                transition={SPRING}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              >
                <FavCard card={c} now={now} receivedAt={board.dataUpdatedAt} loading={!c.result} onRemove={() => onRemove(c.fav)}
                  onPin={(pin) => setPin(c.fav, pin)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </LayoutGroup>
      {toast}
    </div>
  );
}

/** "강남역" -> "강남역을", "서울" -> "서울을", "버스" -> "버스를" (Korean object particle). */
function withObjectParticle(word: string) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinal = c >= 0 && c < 11172 && c % 28 !== 0;
  return word + (hasFinal ? "을" : "를");
}

const displayName = (f: Favorite) => (f.kind === "subway" ? `${f.name}역` : f.name);
const href = (f: Favorite) => (f.kind === "subway" ? `/station/${f.id}` : `/stop/${f.id}`);

/** Older than this, the numbers are shown faded until fresh data arrives (e.g. back from the background). */
const OLD_SEC = 45;

function FavCard({ card, now, receivedAt, loading, onRemove, onPin }: {
  card: Card; now: number; receivedAt: number; loading: boolean; onRemove: () => void; onPin: (pin: string | null) => void;
}) {
  const { fav, result, groups, tier } = card;
  const elapsed = dataAge(now, result?.ok ? result.fetchedAt : undefined, receivedAt);
  const old = result?.ok && elapsed > OLD_SEC;
  // A pinned direction always gets the big top layout (the same as the "곧 도착" one),
  // whatever its time; the glow stays reserved for under-3-minutes.
  const pinnedOnTop = !!fav.pin && groups.length > 0 && pinKey(groups[0]) === fav.pin;
  const big = groups.length > 0 && (tier === "imminent" || pinnedOnTop);
  const compact = tier === "later" && !big;
  const shell =
    tier === "imminent" && groups.length
      ? "border-accent/50 bg-gradient-to-br from-accent-soft via-surface to-surface shadow-glow"
      : "border-line bg-surface";

  return (
    <motion.article
      layout
      transition={SPRING}
      className={`relative overflow-hidden rounded-[28px] border ${shell} ${compact ? "px-4 py-3" : "p-4"}`}
      aria-label={displayName(fav)}
    >
      {/* Header: name, lines, unfavourite */}
      <motion.div layout="position" className="flex items-center gap-2">
        {/* not a link: taps on the card stay on this screen; the › button opens the detail page */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {fav.kind === "bus" && (
            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
              <Bus className="size-3.5" aria-hidden />
            </span>
          )}
          <h2 className={`truncate font-extrabold tracking-[-0.02em] ${compact ? "text-[16px]" : "text-[18px]"}`}>
            {displayName(fav)}
          </h2>
          {fav.kind === "subway" && !compact && (
            <span className="flex shrink-0 gap-0.5">{fav.lines.slice(0, 4).map((l) => <LineBadge key={l} id={l} />)}</span>
          )}
          {fav.kind === "bus" && <span className="shrink-0 text-xs tabular-nums text-muted">{fav.id}</span>}
        </div>
        {old && (
          <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-muted tabular-nums" aria-live="polite">
            {Math.round(elapsed)}초 전 정보 · 업데이트 중
          </span>
        )}
        {result?.ok && result.stale && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-muted">
            <AlertTriangle className="size-3" aria-hidden />지연
          </span>
        )}
        {compact && groups[0] && <CompactNext g={groups[0]} more={groups.length - 1} elapsed={elapsed} />}
        <Link
          href={href(fav)}
          aria-label={`${displayName(fav)} 자세히 보기`}
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition active:scale-90 active:bg-surface-2"
        >
          <ChevronRight className="size-5" aria-hidden />
        </Link>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${displayName(fav)} 즐겨찾기 해제`}
          className="-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-accent transition active:scale-90"
        >
          <Star className="size-[18px]" fill="currentColor" strokeWidth={0} aria-hidden />
        </button>
      </motion.div>

      {loading && <SkeletonRows />}
      {result && !result.ok && (
        <motion.p layout="position" className="mt-2 text-sm text-muted">{result.message}</motion.p>
      )}
      {result?.ok && groups.length === 0 && (
        <motion.p layout="position" className="mt-2 text-sm text-muted">지금은 도착 예정 정보가 없어요</motion.p>
      )}

      <div className={`transition-opacity ${old ? "opacity-50" : ""}`}>
      {big && (
        <Hero key={pinKey(groups[0])} g={groups[0]} elapsed={elapsed} tier={tier} here={fav.kind === "subway" ? fav.name : "이 정류장"}
          pinned={fav.pin === pinKey(groups[0])} onUnpin={() => onPin(null)} />
      )}
      {!compact && groups.length > 0 && (
        <motion.ul layout="position" className={`mt-2 divide-y divide-line ${big ? "border-t border-line" : ""}`}>
          {groups.slice(big ? 1 : 0, big ? 5 : 3).map((g, i) => {
            const first = !big && i === 0;
            const pinned = fav.pin === pinKey(g);
            return (
              <GroupRow key={g.key} g={g} elapsed={elapsed} emphasis={first}
                pinned={first && pinned}
                // tapping a lower row brings that direction to the top; tapping the pinned top row un-pins it
                onTap={() => onPin(first && pinned ? null : pinKey(g))} />
            );
          })}
        </motion.ul>
      )}
      {fav.pin && groups.length > 0 && !groups.some((g) => pinKey(g) === fav.pin) && (
        <p className="mt-1 text-xs text-muted">고정한 방면은 지금 도착 정보가 없어요 ·{" "}
          <button className="font-semibold underline" onClick={() => onPin(null)}>고정 해제</button></p>
      )}
      </div>
    </motion.article>
  );
}

const HERO_COLOR = { imminent: "text-accent", soon: "text-soon", later: "text-fg" } as const;

function Hero({ g, elapsed, tier, here, pinned, onUnpin }: {
  g: ArrivalGroup; elapsed: number; tier: Tier; here: string; pinned: boolean; onUnpin: () => void;
}) {
  const a = g.next[0];
  const left = liveEta(a, elapsed);
  // 0 → just appeared at the 3-minute mark, 1 → at the platform/stop
  const progress = a.status === "arriving" || a.status === "arrived" || left === null ? 1 : 1 - Math.min(left, IMMINENT_SEC) / IMMINENT_SEC;
  return (
    <motion.div layout="position" className="mt-3 pb-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <div className="flex items-center gap-1.5 text-sm">
        {/* No shared-element flight between row and top: it hid the swapped rows' names
            for a moment. The top is keyed by direction and simply fades in when it changes. */}
        <span className="flex min-w-0 items-center gap-1.5">
          <RouteChip g={g} size="md" />
          <span className="truncate font-semibold">{g.direction}</span>
        </span>
        <Tags a={a} elapsed={elapsed} />
        {pinned && <PinBadge onClick={onUnpin} />}
      </div>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className={`text-[44px] font-black leading-none tracking-[-0.04em] tabular-nums ${HERO_COLOR[tier]}`} aria-live="off">
          {etaText(a, elapsed)}
        </p>
        {g.next[1] && <p className="pb-1 text-sm text-muted">다음 <span className="font-bold text-fg tabular-nums">{etaText(g.next[1], elapsed)}</span></p>}
      </div>
      {a.stopsAway !== null ? (
        <ApproachStrip g={g} here={here} elapsed={elapsed} />
      ) : (
        <>
          {/* Approach track: the dot slides toward the station as the countdown runs */}
          <div className="relative mx-2 mt-4 h-2 rounded-full bg-surface-2" aria-hidden>
            <div className="absolute inset-y-0 left-0 rounded-full bg-accent/30 transition-[width] duration-1000 ease-linear" style={{ width: `${progress * 100}%` }} />
            <span className="absolute left-full top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface" />
            {/* the vehicle dot is drawn after the station so it sits on top when it arrives */}
            <div
              className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-accent shadow-glow transition-[left] duration-1000 ease-linear"
              style={{ left: `${progress * 100}%` }}
            />
          </div>
        </>
      )}
      <p className="mt-2 truncate text-xs text-muted">{a.message}</p>
    </motion.div>
  );
}

function GroupRow({ g, elapsed, emphasis, pinned, onTap }: {
  g: ArrivalGroup; elapsed: number; emphasis: boolean; pinned: boolean; onTap: () => void;
}) {
  const a = g.next[0];
  return (
    <motion.li layout="position">
      <button
        type="button"
        onClick={onTap}
        aria-label={pinned ? `${g.direction} 고정 해제` : `${g.direction} 맨 위에 고정`}
        className="-mx-2 flex w-[calc(100%+16px)] items-center gap-2 rounded-xl px-2 py-2.5 text-left transition active:scale-[0.98] active:bg-surface-2"
      >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <RouteChip g={g} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{g.direction}</span>
      </span>
      <Tags a={a} elapsed={elapsed} />
      {pinned && <Pin className="size-3.5 shrink-0 text-accent" aria-hidden />}
      <span className={`shrink-0 font-extrabold tabular-nums ${emphasis ? "text-[22px] text-soon" : "text-[16px]"}`}>{etaText(a, elapsed)}</span>
      {/* always reserve the column so the main times line up */}
      <span className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">{g.next[1] ? etaText(g.next[1], elapsed) : ""}</span>
      </button>
    </motion.li>
  );
}

function PinBadge({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="방면 고정 해제"
      className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-ink transition active:scale-95">
      <Pin className="size-3" aria-hidden />고정
    </button>
  );
}

function CompactNext({ g, more, elapsed }: { g: ArrivalGroup; more: number; elapsed: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <RouteChip g={g} />
      <span className="font-bold tabular-nums">{etaText(g.next[0], elapsed)}</span>
      {more > 0 && <span className="text-xs text-muted">+{more}</span>}
    </span>
  );
}

function RefreshButton({ progress, spinning, onClick }: { progress: number; spinning: boolean; onClick: () => void }) {
  const r = 15, c = 2 * Math.PI * r;
  return (
    <button type="button" onClick={onClick} aria-label="지금 새로고침" className="relative grid size-10 place-items-center rounded-full bg-surface text-muted shadow-card transition active:scale-90">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--line)" strokeWidth="2.5" />
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - progress)} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
      </svg>
      <RefreshCw className={`size-4 ${spinning ? "animate-spin" : ""}`} aria-hidden />
    </button>
  );
}

function SkeletonRows() {
  return (
    <div className="mt-3 space-y-2.5">
      {[0, 1].map((i) => <div key={i} className="h-5 animate-pulse rounded-lg bg-surface-2" style={{ width: `${80 - i * 25}%` }} />)}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface px-6 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Star className="size-7" fill="currentColor" aria-hidden />
      </div>
      <p className="text-lg font-bold">아직 즐겨찾기가 없어요</p>
      <p className="mt-1 text-sm text-muted">자주 타는 역이나 정류장을 추가하면<br />여기서 바로 도착 정보를 볼 수 있어요.</p>
      <Link href="/search" className="mt-6 rounded-full bg-fg px-5 py-3 text-sm font-bold text-bg transition active:scale-95">
        역·정류장 찾기
      </Link>
    </div>
  );
}
