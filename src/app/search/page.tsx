import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { SearchScreen } from "@/components/search/SearchScreen";

export default function Page() {
  return (
    <>
      <PageHeader title="검색" sub="역·정류장을 찾아 즐겨찾기에 담아요" />
      {/* SearchScreen reads ?q=, so it renders in the browser behind this boundary */}
      <Suspense fallback={<div className="h-13 rounded-2xl border border-line bg-surface" />}>
        <SearchScreen />
      </Suspense>
    </>
  );
}
