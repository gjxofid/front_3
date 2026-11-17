import type { MetadataRoute } from "next";

// Lets phones install the app to the home screen (Android: "앱 설치", iOS: 공유 → 홈 화면에 추가).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "곧와 — 서울 지하철·버스 도착 정보",
    short_name: "곧와",
    description: "즐겨찾는 역과 정류장의 실시간 도착 정보를, 도착이 가까울수록 크게 보여줍니다.",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f1115",
    theme_color: "#0f1115",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "검색", url: "/search", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "내 주변", url: "/nearby", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
