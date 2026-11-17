"use client";

import { Sun, Moon, SunMoon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "@/lib/client/theme";

const LABEL = { auto: "자동 (19시~7시 다크)", light: "라이트 고정", dark: "다크 고정" } as const;

export function ThemeButton() {
  const { mode, cycle } = useTheme();
  const Icon = mode === "auto" ? SunMoon : mode === "light" ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        cycle({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      aria-label={`테마: ${LABEL[mode]}. 눌러서 바꾸기`}
      title={LABEL[mode]}
      className="relative grid size-10 place-items-center overflow-hidden rounded-full border border-line bg-surface text-fg shadow-card transition active:scale-95 focus-visible:outline-2 focus-visible:outline-accent"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={mode}
          initial={{ y: 16, rotate: -60, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -16, rotate: 60, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 28 }}
          className="grid place-items-center"
        >
          <Icon className="size-[18px]" aria-hidden />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
