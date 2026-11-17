import { Suspense } from "react";
import { BackButton } from "@/components/BackButton";
import { ArrivalDetail } from "@/components/detail/ArrivalDetail";

export default function Page({ params }: PageProps<"/stop/[arsId]">) {
  return (
    <>
      <div className="pt-2"><BackButton /></div>
      <Suspense fallback={<div className="h-24" />}>
        {params.then(({ arsId }) => <ArrivalDetail kind="bus" id={arsId} />)}
      </Suspense>
    </>
  );
}
