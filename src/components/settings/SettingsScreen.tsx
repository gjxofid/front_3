"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Moon, Sun, SunMoon, Trash2 } from "lucide-react";
import { NIGHT_END, NIGHT_START, useTheme, type ThemeMode } from "@/lib/client/theme";
import { useFavorites } from "@/lib/client/favorites";

const MODES: { id: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { id: "auto", label: "자동", Icon: SunMoon },
  { id: "light", label: "라이트", Icon: Sun },
  { id: "dark", label: "다크", Icon: Moon },
];

export function SettingsScreen() {
  const { mode, setMode } = useTheme();
  const { list, clear, max } = useFavorites();
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="space-y-6">
      <Group title="화면 테마">
        <div role="radiogroup" aria-label="화면 테마" className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1">
          {MODES.map(({ id, label, Icon }) => (
            <button
              key={id}
              role="radio"
              aria-checked={mode === id}
              onClick={(e) => setMode(id, { x: e.clientX, y: e.clientY })}
              className={`relative flex flex-col items-center gap-1 rounded-xl py-3 text-sm font-semibold transition-colors ${mode === id ? "text-fg" : "text-muted"}`}
            >
              {mode === id && <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-xl bg-surface shadow-card" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <Icon className="relative size-5" aria-hidden />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 px-1 text-sm text-muted">
          자동은 {NIGHT_START}시부터 다음 날 {NIGHT_END}시까지 어두운 화면으로 바뀌어요. 화면 오른쪽 위 버튼으로도 바꿀 수 있어요.
        </p>
      </Group>

      <Group title="즐겨찾기">
        <div className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3">
          <p className="text-sm"><span className="font-bold tabular-nums">{list.length}</span> / {max}개 · 이 기기에만 저장돼요</p>
          <button
            disabled={!list.length}
            onClick={() => (confirm ? (clear(), setConfirm(false)) : setConfirm(true))}
            onBlur={() => setConfirm(false)}
            className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-bold transition disabled:opacity-40 ${confirm ? "bg-accent text-white" : "bg-surface-2 text-fg"}`}
          >
            <Trash2 className="size-4" aria-hidden />{confirm ? "정말 지울까요?" : "모두 지우기"}
          </button>
        </div>
      </Group>

      <Group title="정보 출처">
        <ul className="divide-y divide-line rounded-2xl bg-surface text-sm">
          <li className="px-4 py-3"><p className="font-semibold">지하철 실시간 도착</p><p className="text-muted">서울시 열린데이터광장 · 서울시 구간만 제공</p></li>
          <li className="px-4 py-3"><p className="font-semibold">버스 도착 · 정류장</p><p className="text-muted">서울특별시 버스정보시스템 (공공데이터포털)</p></li>
          <li className="px-4 py-3"><p className="font-semibold">역 위치</p><p className="text-muted">서울 열린데이터광장 서울시 역사마스터 정보 (공공누리 제1유형)</p></li>
        </ul>
        <p className="mt-3 px-1 text-xs leading-relaxed text-muted">
          도착 시간은 운영기관이 보내는 정보를 기준으로 하며 실제와 다를 수 있어요. 「약」이 붙은 시간은 몇 번째 전역인지로 추정한 값이에요.
        </p>
      </Group>

      <p className="pb-4 text-center text-xs text-muted">곧와 (가칭) · 포트폴리오 프로젝트</p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-sm font-bold text-muted">{title}</h2>
      {children}
    </section>
  );
}
