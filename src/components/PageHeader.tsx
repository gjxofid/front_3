import { ThemeButton } from "./ThemeButton";

export function PageHeader({ title, sub, back }: { title: string; sub?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        {back}
        <h1 className="truncate text-[28px] font-extrabold tracking-[-0.03em]">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      <ThemeButton />
    </header>
  );
}
