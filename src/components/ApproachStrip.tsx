"use client";

import { motion } from "motion/react";
import { Bus, TrainFront } from "lucide-react";
import type { ArrivalGroup } from "@/lib/transit/board";
import { liveEta } from "@/lib/transit/board";
import { tierOf } from "@/lib/transit/eta";
import { textOn } from "@/lib/transit/lines";
import type { Arrival } from "@/lib/transit/types";

/** Stations drawn: this one + the five before it. Vehicles further away wait at the left edge. */
const SLOTS = 5;

/**
 * Where to draw a vehicle, in stations from here. Whole numbers come from the data;
 * the small offsets only show which way it is moving ("출발" = just left that station,
 * "진입" = about to reach it). No guessing beyond what the source says.
 */
export function stripPosition(a: Pick<Arrival, "stopsAway" | "message">): number | null {
  if (a.stopsAway === null) return null;
  let p = a.stopsAway;
  if (p >= 1 && /출발/.test(a.message)) p -= 0.4;
  else if (/진입/.test(a.message)) p += 0.2;
  return Math.min(p, SLOTS);
}

const xOf = (p: number) => `${(1 - p / SLOTS) * 100}%`;

export function ApproachStrip({ g, here, elapsed }: { g: ArrivalGroup; here: string; elapsed: number }) {
  const vehicles = g.next
    .map((a) => ({ a, p: stripPosition(a) }))
    .filter((v): v is { a: Arrival; p: number } => v.p !== null);
  if (!vehicles.length) return null;

  const lead = vehicles[0];
  const hot = tierOf({ ...lead.a, etaSec: liveEta(lead.a, elapsed) }) === "imminent";
  const ink = textOn(g.lineColor);
  const Icon = g.mode === "bus" ? Bus : TrainFront;
  const far = lead.a.stopsAway !== null && lead.a.stopsAway > SLOTS;

  return (
    <div
      className="relative mx-3 mb-1 mt-2 h-16"
      role="img"
      aria-label={`${lead.a.at ? `${lead.a.at}에 있는 ` : ""}${g.mode === "bus" ? "버스" : "열차"}, ${lead.a.stopsAway === 0 ? "이번 정류장 도착 중" : `${lead.a.stopsAway}번째 전`}`}
    >
      {/* the line itself */}
      <div className="absolute inset-x-0 top-7 h-1 -translate-y-1/2 rounded-full opacity-25" style={{ backgroundColor: g.lineColor }} />

      {/* the stretch between the nearest vehicle and here lights up, brighter as it gets closer;
          a vehicle beyond the drawn stations doesn't light anything yet */}
      <motion.div
        className={`absolute right-0 top-7 h-1.5 -translate-y-1/2 rounded-full ${hot ? "animate-line-glow" : ""}`}
        style={{ backgroundColor: g.lineColor, boxShadow: `0 0 ${hot ? 14 : 6}px ${g.lineColor}` }}
        initial={false}
        animate={{ left: xOf(lead.p), opacity: far ? 0 : 0.45 + 0.55 * (1 - lead.p / SLOTS) }}
        transition={{ type: "spring", stiffness: 90, damping: 20 }}
      />

      {/* station dots: previous stations, then this one (big ring) */}
      {Array.from({ length: SLOTS + 1 }, (_, i) => (
        <span
          key={i}
          className={`absolute top-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-surface ${i === 0 ? "size-4" : "size-2.5"}`}
          style={{ left: xOf(i), borderColor: g.lineColor }}
        />
      ))}
      <span className="absolute -right-2 top-11 whitespace-nowrap text-[11px] font-bold">{here}</span>

      {/* vehicles; the furthest first so the nearest is drawn on top */}
      {[...vehicles].reverse().map(({ a, p }, i, arr) => {
        const isLead = i === arr.length - 1;
        return (
          <motion.div
            key={a.id}
            className="absolute top-7 -translate-x-1/2 -translate-y-1/2"
            initial={false}
            animate={{ left: xOf(p), opacity: isLead ? 1 : 0.55 }}
            transition={{ type: "spring", stiffness: 90, damping: 20 }}
          >
            <span
              className={`grid place-items-center rounded-full shadow-card ring-2 ring-surface ${isLead ? "size-7" : "size-5"}`}
              style={{ backgroundColor: g.lineColor, color: ink }}
            >
              <Icon className={isLead ? "size-4" : "size-3"} aria-hidden />
            </span>
          </motion.div>
        );
      })}

      {/* where the nearest vehicle is, unless that's here */}
      {lead.a.stopsAway !== 0 && (lead.a.at || far) && (
        <motion.span
          className="absolute top-0 max-w-28 truncate whitespace-nowrap text-[11px] font-semibold text-muted"
          initial={false}
          // keep the label inside the strip: left-aligned near the far end, right-aligned near here
          animate={{ left: xOf(lead.p), x: lead.p >= 4 ? "-12px" : lead.p <= 1 ? "-85%" : "-50%" }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
        >
          {far ? `${lead.a.stopsAway}전 ` : ""}{lead.a.at}
        </motion.span>
      )}
    </div>
  );
}
