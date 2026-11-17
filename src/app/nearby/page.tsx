import { PageHeader } from "@/components/PageHeader";
import { NearbyScreen } from "@/components/nearby/NearbyScreen";

export default function Page() {
  return (
    <>
      <PageHeader title="내 주변" sub="가까운 역과 정류장" />
      <NearbyScreen />
    </>
  );
}
