import { subwayLine, textOn } from "@/lib/transit/lines";

/** Numbered lines get a round badge ("2"), named lines a pill ("신분당"), both in the line colour. */
export function LineBadge({ id, size = "sm" }: { id: string; size?: "sm" | "md" }) {
  const { name, color } = subwayLine(id);
  const num = /^(\d)호선$/.exec(name)?.[1];
  const h = size === "md" ? "h-6 min-w-6 text-[13px]" : "h-5 min-w-5 text-[11px]";
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full font-bold leading-none ${h} ${num ? "" : "px-1.5"}`}
      style={{ backgroundColor: color, color: textOn(color) }}
      title={name}
    >
      {num ?? name}
    </span>
  );
}
