"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Star, Search, MapPin, Settings } from "lucide-react";

const TABS = [
  { href: "/", label: "즐겨찾기", Icon: Star },
  { href: "/search", label: "검색", Icon: Search },
  { href: "/nearby", label: "내 주변", Icon: MapPin },
  { href: "/settings", label: "설정", Icon: Settings },
];

/**
 * The current path is URL data, which isn't known when a dynamic route's shell is prerendered
 * (/station/[id]). So the bar renders without a highlight first, then highlights in the browser.
 */
export function TabBar() {
  return (
    <Suspense fallback={<Nav path={null} />}>
      <ActiveNav />
    </Suspense>
  );
}

function ActiveNav() {
  return <Nav path={usePathname()} />;
}

function Nav({ path }: { path: string | null }) {
  const active = (href: string) => path !== null && (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <nav
      aria-label="주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {TABS.map(({ href, label, Icon }) => {
          const on = active(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-accent ${on ? "text-fg" : "text-muted"}`}
              >
                {on && (
                  <motion.span
                    layoutId="tab-indicator"
                    className="absolute top-0 h-[3px] w-8 rounded-full bg-accent"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon className="size-[22px]" strokeWidth={on ? 2.4 : 1.8} fill={on && href === "/" ? "currentColor" : "none"} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
