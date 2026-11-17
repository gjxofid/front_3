"use client";

import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useEffect, useState } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
            refetchOnWindowFocus: true,
            // refetchInterval pauses while the tab is hidden (default), saving the daily API quota
          },
        },
      }),
  );
  // "Came back to the app" has more than one signal. visibilitychange (TanStack's default) misses the
  // case where the browser restores a closed page from its back/forward cache (pageshow persisted),
  // which is how a reopened app could show old times. Listen to all of them.
  useEffect(() => {
    focusManager.setEventListener((setFocused) => {
      const onVisible = () => setFocused(document.visibilityState === "visible");
      const onShow = (e: PageTransitionEvent) => { if (e.persisted) { setFocused(false); setFocused(true); } };
      const onFocus = () => setFocused(true);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("pageshow", onShow);
      window.addEventListener("focus", onFocus);
      return () => {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("pageshow", onShow);
        window.removeEventListener("focus", onFocus);
      };
    });
  }, []);

  return (
    <QueryClientProvider client={client}>
      {/* respect the OS "reduce motion" setting for every Motion animation */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </QueryClientProvider>
  );
}
