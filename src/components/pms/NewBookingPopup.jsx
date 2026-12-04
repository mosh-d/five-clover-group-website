"use client";

import { playSound } from "@/lib/pms/sounds";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IoClose, IoGlobeOutline } from "react-icons/io5";
import { usePmsLive } from "./live/PmsLive";

// "New Website Reservation" - a guest just booked on the website (the branch
// PMS's popup, owner 2026-09-16 and 2026-09-28; restyled 2026-12-04: "by the
// top right of the screen which only closes when the staff clicks the close
// icon. It should bounce in an infinite animation loop. It should be bold and
// nicely styled").
//
// Only a booking from the guest-facing site raises it: a walk-in or a future
// booking is being typed at the desk at that very moment. And only someone
// who can open Reservations sees it (`enabled`), since its button opens the
// booking there - the one limitation the owner set. The shell decides that
// from the sidebar's own role matrix.
//
// It stays, bouncing and chiming, on every page until its close icon is
// pressed; opening the booking leaves it up. Several bookings before it is closed: it counts
// them, and Open goes to the newest.
// Just over the 3 s an alert waits before it may play again (lib/pms/sounds.js).
const ALERT_REPEAT_MS = 3200;

export default function NewBookingPopup({ enabled }) {
  const router = useRouter();
  const { subscribe } = usePmsLive();
  const calm = useReducedMotion();
  // The bookings it is about, newest last; empty = closed.
  const [bookings, setBookings] = useState([]);

  // A booking from the website is an alert (lib/pms/sounds.js).
  const onNewBooking = useCallback((data) => {
    setBookings((list) => [...list, data?.reservation_id || null]);
    playSound("alert");
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    return subscribe(onNewBooking, "new_reservation");
  }, [enabled, subscribe, onNewBooking]);

  // The alert keeps sounding while it is open (owner, 2026-12-04: "A sound
  // should also play infinitely while the new website reservation popup is
  // open"): once every ALERT_REPEAT_MS, until it is closed. A sound on this
  // device, not a question to the server.
  const isOpen = bookings.length > 0;
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setInterval(() => playSound("alert"), ALERT_REPEAT_MS);
    return () => clearInterval(timer);
  }, [isOpen]);

  const newest = bookings[bookings.length - 1];
  const count = bookings.length;
  const open = () => router.push(newest ? `/pms/reservations?reservation_id=${newest}` : "/pms/reservations");

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          className="fixed top-12 right-4 sm:top-14 sm:right-6 z-[2600]"
          initial={{ opacity: 0, x: 80, scale: 0.9 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 80, transition: { duration: 0.2 } }}
          transition={{ type: "spring", stiffness: 380, damping: 26 }}
        >
          <motion.div
            // The bounce: up and back down, forever, until it is closed.
            animate={calm ? undefined : { y: [0, -16, 0, -6, 0] }}
            transition={calm ? undefined : { duration: 1.4, times: [0, 0.3, 0.55, 0.75, 1], ease: "easeOut", repeat: Infinity, repeatDelay: 0.4 }}
          >
            {/* Only its own buttons act (owner, 2026-11-25: a tap that
                landed on the card as it slid in opened Reservations). */}
            <div
              role="alert"
              className="relative overflow-hidden rounded-2xl bg-(--emphasis) text-white ring-4 ring-white/70 shadow-[0_24px_60px_rgba(0,0,0,0.35)] w-[min(46rem,calc(100vw-2rem))]"
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
              <div className="relative flex items-start gap-6 p-7 pr-16">
                <div className="relative shrink-0">
                  <span aria-hidden="true" className={`absolute inset-0 rounded-full bg-white/40 ${calm ? "" : "animate-ping"}`} />
                  <span className="relative flex h-18 w-18 items-center justify-center rounded-full bg-white text-(--emphasis)">
                    <IoGlobeOutline size={40} aria-hidden="true" />
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-base font-extrabold uppercase tracking-[0.2em] text-white/85">Website</p>
                  <h4 className="text-3xl font-extrabold leading-tight">
                    {count > 1 ? `${count} New Website Reservations` : "New Website Reservation"}
                  </h4>
                  <p className="text-xl font-semibold text-white/90">
                    {count > 1 ? "Guests just booked on the website." : "A guest just booked on the website."}
                  </p>
                  <button
                    type="button"
                    onClick={open}
                    className="mt-4 self-start rounded-lg bg-white px-6 py-3 text-xl font-extrabold text-(--emphasis) shadow-md transition-transform hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
                  >
                    {count > 1 ? "Open the newest" : "Open booking"}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBookings([])}
                aria-label="Close"
                title="Close"
                className="absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/30 cursor-pointer"
              >
                <IoClose size={30} />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
