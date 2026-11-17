"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useRef, useState } from "react";

type Action = { label: string; onClick: () => void };

/** Minimal one-at-a-time toast that sits above the tab bar, with an optional action (undo). */
export function useToast() {
  const [toast, setToast] = useState<{ id: number; msg: string; action?: Action } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((msg: string, action?: Action) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), msg, action });
    timer.current = setTimeout(() => setToast(null), action ? 4000 : 2400);
  }, []);
  const node = (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            className="pointer-events-auto flex items-center gap-3 rounded-full bg-fg py-2.5 pl-4 pr-2.5 text-sm font-semibold text-bg shadow-card"
          >
            {toast.msg}
            {toast.action && (
              <button
                onClick={() => { toast.action!.onClick(); clearTimeout(timer.current); setToast(null); }}
                className="rounded-full bg-bg/15 px-3 py-1 font-bold text-accent"
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
  return { show, node };
}
