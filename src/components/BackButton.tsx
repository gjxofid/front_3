"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";

/** Goes back when we came from inside the app, otherwise to the favourites screen. */
export function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 && document.referrer.startsWith(location.origin) ? router.back() : router.push("/"))}
      className="-ml-2 mb-1 flex items-center gap-0.5 rounded-full py-1 pl-1 pr-3 text-sm font-semibold text-muted transition active:scale-95"
    >
      <ChevronLeft className="size-5" aria-hidden />뒤로
    </button>
  );
}
