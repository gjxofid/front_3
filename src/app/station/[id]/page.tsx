import { Suspense } from "react";
import { BackButton } from "@/components/BackButton";
import { ArrivalDetail } from "@/components/detail/ArrivalDetail";

export default function Page({ params }: PageProps<"/station/[id]">) {
  return (
    <>
      <div className="pt-2"><BackButton /></div>
      {/* params are awaited inside the boundary so the shell (back button) prerenders */}
      <Suspense fallback={<div className="h-24" />}>
        {params.then(({ id }) => <ArrivalDetail kind="subway" id={id} />)}
      </Suspense>
    </>
  );
}
