"use client";

import { Tip } from "@/components/pms/Tip";
import { serverNow } from "@/lib/pms/dates";

// "Record as previous shift" on the F&B order forms (owner, 2026-12-02):
// last night's waitron often still sells at 9 am, and those sales belong to
// last night's shift. From 6 am to 12 noon (Lagos) a sale can be put on the
// previous business day; after 12 noon it can't. The server checks the same
// times; this only decides what the form shows.

/** Lagos hour now, by the server's clock. */
const lagosHour = () => (serverNow().getUTCHours() + 1) % 24;

/** The previous business day while the tick is open (6 am to 12 noon), else null. */
export function previousShiftDay() {
  const hour = lagosHour();
  if (hour < 6 || hour >= 12) return null;
  const lagos = new Date(serverNow().getTime() + 60 * 60 * 1000);
  const yesterday = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() - 1));
  return yesterday.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export default function PreviousShiftTick({ id, checked, onChange }) {
  const hour = lagosHour();
  const day = previousShiftDay();
  // Midnight to 6 am is still the previous business day: nothing to choose.
  if (hour < 6) return null;
  if (!day) {
    return <p className="text-lg text-(--text-color)/68">Sales can&apos;t be recorded for the previous day after 12 noon.</p>;
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-3 text-xl cursor-pointer w-fit">
        <input id={id} type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 cursor-pointer" />
        Record as previous shift ({day})
        <Tip id="fnb.previousShift" />
      </label>
      <p className="text-lg text-(--text-color)/68">Sales can&apos;t be recorded for the previous day after 12 noon.</p>
    </div>
  );
}
