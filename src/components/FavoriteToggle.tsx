"use client";

import { Star } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useFavorites, type Favorite } from "@/lib/client/favorites";

/** Star button. Returns false through onLimit when the list is full. */
export function FavoriteToggle({ fav, onLimit, className = "" }: { fav: Favorite; onLimit?: () => void; className?: string }) {
  const { has, toggle } = useFavorites();
  const on = has(fav.kind, fav.id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `${fav.name} 즐겨찾기 해제` : `${fav.name} 즐겨찾기 추가`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!toggle(fav)) onLimit?.();
      }}
      className={`relative grid size-11 shrink-0 place-items-center rounded-full transition active:scale-90 ${on ? "text-accent" : "text-muted hover:text-fg"} ${className}`}
    >
      <motion.span key={on ? "on" : "off"} initial={on ? { scale: 0.4, rotate: -30 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 15 }}>
        <Star className="size-[22px]" fill={on ? "currentColor" : "none"} strokeWidth={on ? 0 : 2} aria-hidden />
      </motion.span>
      {/* burst ring when turned on */}
      <AnimatePresence>
        {on && (
          <motion.span
            key="ring"
            className="pointer-events-none absolute inset-1 rounded-full border-2 border-accent"
            initial={{ scale: 0.5, opacity: 0.8 }}
            animate={{ scale: 1.3, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>
    </button>
  );
}
