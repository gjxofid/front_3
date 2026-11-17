import { PageHeader } from "@/components/PageHeader";
import { FavoritesBoard } from "@/components/FavoritesBoard";

export default function Home() {
  return (
    <>
      <PageHeader title="즐겨찾기" sub="도착이 가까울수록 크게 보여요" />
      <FavoritesBoard />
    </>
  );
}
