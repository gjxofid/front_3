"use client";
// Theme rule (decided with the user): automatic by time of day (dark 19:00–07:00) by default;
// the button cycles auto -> light -> dark, and a fixed choice stays until changed.

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "auto" | "light" | "dark";
export const THEME_KEY = "theme-mode";
export const NIGHT_START = 19;
export const NIGHT_END = 7;

export const isNight = (d = new Date()) => d.getHours() >= NIGHT_START || d.getHours() < NIGHT_END;
export const resolveDark = (mode: ThemeMode, d = new Date()) => mode === "dark" || (mode === "auto" && isNight(d));

/** Runs in <head> before first paint so there is no flash of the wrong theme. Keep in sync with resolveDark. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem("${THEME_KEY}");if(m!=="light"&&m!=="dark")m="auto";var h=new Date().getHours();var d=m==="dark"||(m==="auto"&&(h>=${NIGHT_START}||h<${NIGHT_END}));var e=document.documentElement;e.classList.toggle("dark",d);e.dataset.mode=m;}catch(_){}})()`;

function readMode(): ThemeMode {
  try {
    const m = localStorage.getItem(THEME_KEY);
    return m === "light" || m === "dark" ? m : "auto";
  } catch {
    return "auto";
  }
}

function apply(mode: ThemeMode) {
  const dark = resolveDark(mode);
  const el = document.documentElement;
  el.classList.toggle("dark", dark);
  el.dataset.mode = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#06080b" : "#f4f5f7");
}

/** Circular reveal from (x, y) when the browser supports View Transitions and motion is allowed. */
function withReveal(change: () => void, origin?: { x: number; y: number }) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || reduce || !origin) { change(); return; }
  const t = doc.startViewTransition(change);
  const r = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
  t.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${r}px at ${origin.x}px ${origin.y}px)`] },
      { duration: 650, easing: "cubic-bezier(0.16, 1, 0.3, 1)", pseudoElement: "::view-transition-new(root)" },
    );
  });
}

// The theme lives outside React (the <html> class + localStorage), so components read it
// as an external store. This also keeps every ThemeButton on the page in sync.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const snapshot = () => `${readMode()}|${document.documentElement.classList.contains("dark") ? 1 : 0}`;
const serverSnapshot = () => "auto|0";

export function useTheme() {
  const [mode, darkFlag] = useSyncExternalStore(subscribe, snapshot, serverSnapshot).split("|") as [ThemeMode, string];
  const dark = darkFlag === "1";

  // In auto mode, re-check every minute so 19:00 / 07:00 switch without a reload.
  useEffect(() => {
    if (mode !== "auto") return;
    const id = setInterval(() => {
      if (resolveDark("auto") !== document.documentElement.classList.contains("dark")) {
        withReveal(() => { apply("auto"); notify(); }, { x: innerWidth / 2, y: 0 });
      }
    }, 60_000);
    return () => clearInterval(id);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode, origin?: { x: number; y: number }) => {
    try { localStorage.setItem(THEME_KEY, next); } catch { /* storage blocked: still apply for this visit */ }
    withReveal(() => { apply(next); notify(); }, origin);
  }, []);

  const cycle = useCallback(
    (origin?: { x: number; y: number }) => setMode(mode === "auto" ? "light" : mode === "light" ? "dark" : "auto", origin),
    [mode, setMode],
  );

  return { mode, dark, setMode, cycle };
}
