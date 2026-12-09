"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MotionDiv, panelEnter } from "./motion";
import { btn } from "./ui";
import LoadingSpinner from "./LoadingSpinner";
import GuestName from "./GuestName";
import { fetchInHouse } from "@/lib/pms/api/front-office-api";
import { formatDate } from "@/lib/pms/format";
import { hasPassedLagosHour, todayISO } from "@/lib/pms/dates";
import { useWebSocketContext } from "./live/PmsLive";
import useAtLagosHours from "./live/useAtLagosHours";

// The 4pm stop: a guest due out today is still in their room (owner,
// 2026-12-09). By 4pm every one of them has to be checked out or have their
// stay extended, and the desk can't carry on until it is done - the same
// lock as the shift selector, so it can't be clicked away.
//
// The In-House page is where either is done, so the lock stands down there
// (that page already flags each overdue guest in red). Anywhere else it comes
// back until the list is empty.
const LOCK_HOUR = 16;

const roomsOf = (stay) =>
  (stay.room_assignments || [])
    .map((ra) => ra.room_number)
    .filter(Boolean)
    .join(", ");

// Due out before 4pm on its own check-out date, and still here.
const isPastCheckOut = (stay) => {
  const checkOut = String(stay.check_out || "").slice(0, 10);
  return Boolean(checkOut) && hasPassedLagosHour(checkOut, LOCK_HOUR);
};

const daysLate = (checkOut) => {
  const due = new Date(`${String(checkOut).slice(0, 10)}T00:00:00Z`).getTime();
  const days = Math.round((new Date(`${todayISO()}T00:00:00Z`).getTime() - due) / 86400000);
  if (days <= 0) return "due out today";
  return days === 1 ? "1 day late" : `${days} days late`;
};

export default function OverdueCheckoutsGate() {
  const pathname = usePathname();
  const router = useRouter();
  const { subscribe } = useWebSocketContext();
  const [overdue, setOverdue] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await fetchInHouse();
      setOverdue((Array.isArray(rows) ? rows : []).filter(isPastCheckOut));
    } catch {
      // No answer (a deploy, a lost connection): keep the last list rather
      // than open a lock nobody can clear.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // The first answer, and a fresh one every time the desk moves page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load, pathname]);

  // A checkout or an extension at another desk clears a row straight away.
  useEffect(() => subscribe(() => load(), "reservations"), [subscribe, load]);

  // Asked once when 4pm comes round - the moment a guest due out today first
  // counts as overdue - and once each day after. No polling: a checkout or an
  // extension arrives over the socket above, and the button below asks again.
  useAtLagosHours(load, [LOCK_HOUR]);

  if (pathname === "/pms/in-house") return null;
  if (overdue.length === 0) return null;

  const openStay = (id) => router.push(`/pms/in-house?reservation_id=${id}`);

  return (
    <div
      className="pms-overlay fixed inset-0 z-[2600] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label="Guests past check-out"
    >
      <MotionDiv
        {...panelEnter}
        className="pms-dialog-panel bg-(--card) rounded-2xl w-full max-w-4xl max-h-full overflow-y-auto shadow-2xl p-8 flex flex-col gap-6"
      >
        <div className="flex flex-col gap-2">
          <h2 className="text-3xl font-bold text-(--black)">Guests past check-out</h2>
          <p className="text-xl text-(--text-color)/76">
            It is past 4:00 PM. {overdue.length === 1 ? "This guest was" : "These guests were"} due out by noon and{" "}
            {overdue.length === 1 ? "is" : "are"} still in the room. Check {overdue.length === 1 ? "them" : "each one"} out, or
            extend the stay, before you do anything else.
          </p>
        </div>

        <div className="flex flex-col divide-y divide-[color:var(--accent-2)] border border-(--accent-2) rounded-xl overflow-hidden">
          {overdue.map((stay) => (
            <div key={stay.id} className="flex items-center justify-between gap-4 flex-wrap px-5 py-4">
              <div className="flex flex-col gap-1 min-w-0">
                <GuestName name={stay.guest_name} tags={stay.guest_tags} />
                <span className="text-base text-[color:var(--text-color)]/68">
                  Room {roomsOf(stay) || "—"} · due out {formatDate(stay.check_out)} · {daysLate(stay.check_out)}
                </span>
              </div>
              <button type="button" onClick={() => openStay(stay.id)} className={btn.primary}>
                Check out or extend
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <p className="text-lg text-(--text-color)/60 flex-1 min-w-56">
            The In-House page opens with the guest&apos;s stay, where checkout and extending are done. This message goes
            away by itself once nobody is left.
          </p>
          <button type="button" onClick={() => { setLoading(true); load(); }} disabled={loading} className={btn.secondary}>
            {loading && <LoadingSpinner size="sm" />}
            Check again
          </button>
        </div>
      </MotionDiv>
    </div>
  );
}
