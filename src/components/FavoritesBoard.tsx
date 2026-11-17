"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { useFavorites } from "@/lib/client/favorites";

export function FavoritesBoard() {
  const { list } = useFavorites();
  if (!list.length) {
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
  return <p className="text-muted">즐겨찾기 {list.length}개 (카드 화면은 다음 단계)</p>;
}
