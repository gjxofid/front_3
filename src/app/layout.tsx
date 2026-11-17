import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/Providers";
import { TabBar } from "@/components/TabBar";
import { THEME_SCRIPT } from "@/lib/client/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "곧와 — 서울 지하철·버스 도착 정보", template: "%s · 곧와" },
  description: "즐겨찾는 서울 지하철역과 버스 정류장의 실시간 도착 정보를, 도착이 가까울수록 크게 보여줍니다.",
  applicationName: "곧와",
  // iOS home-screen app: full screen, own name under the icon
  appleWebApp: { capable: true, title: "곧와", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f4f5f7", // updated on the client when the theme changes
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // the inline script sets the .dark class before React hydrates
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <Providers>
          <main className="mx-auto min-h-dvh max-w-md px-4 pb-[calc(88px+env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))]">
            {children}
          </main>
          <TabBar />
        </Providers>
      </body>
    </html>
  );
}
