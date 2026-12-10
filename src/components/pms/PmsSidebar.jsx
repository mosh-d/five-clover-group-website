"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiX } from "react-icons/fi";
import { usePmsSession } from "./PmsSessionContext";
import { groupedNavItems, pageTitle } from "./pmsNavItems";
import { usePmsLive } from "./live/PmsLive";
import { AnimatePresence, MotionDiv, EASE_OUT } from "./motion";
import CountBadge from "./CountBadge";

// The side panel's two widths: the rail of icons, and the full panel.
const RAIL = "w-[7.2rem]";
const FULL = "w-[28rem]";
// A pointer passing over the rail on its way somewhere else doesn't open it;
// one leaving doesn't shut it the instant it slips off the edge.
const OPEN_DELAY_MS = 90;
const CLOSE_DELAY_MS = 160;
const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

function useBadges(role) {
  const { alertCount, alertCounts, otaPendingCount, cashUpDueCount, housekeepingCount, inventoryCount, maintenanceCount, logBookCount } = usePmsLive();
  // Each nav item's `badge` (pmsNavItems): its live count, and what it counts.
  return {
    alerts: { count: alertCount, label: "open alerts" },
    fnbCredits: { count: Number(alertCounts?.non_guest_credits || 0), label: "unclaimed non-guest credit" },
    ota: { count: otaPendingCount, label: "OTA payments still to arrive" },
    cashUp: { count: cashUpDueCount, label: "cash counts still to submit" },
    housekeeping: { count: housekeepingCount, label: role === "housekeeper" ? "rooms to clean" : "rooms waiting for you" },
    inventory: { count: inventoryCount, label: role === "storekeeper" || role === "developer" ? "items low on stock or requests waiting" : "items low on stock" },
    maintenance: { count: maintenanceCount, label: "rooms out of order to fix" },
    logBook: { count: logBookCount, label: "notes not read yet" },
  };
}

// The pages, in their sections. `open`: the full panel (labels showing);
// closed, the rail - the icons stay exactly where they are, so opening it
// never moves what you were about to click.
function NavList({ pathname, role, scope, branch, open, onNavigate }) {
  const badges = useBadges(role);
  const { alertCounts } = usePmsLive();
  const sections = groupedNavItems(role, scope, branch);
  // A section's own alert badge: where its critical work is, without opening
  // every page (owner, 2026-12-10). Front Desk = bookings/check-ins, Sales =
  // unclaimed credit, Money = balances/credit; the other sections already
  // carry per-page badges (housekeeping, stock, maintenance).
  const sectionAlertCount = (section) => {
    const counts = alertCounts || {};
    if (section.key === "desk") {
      return Number(counts.missed_check_ins || 0) + Number(counts.unconfirmed || 0)
        + Number(counts.overdue_checkouts || 0) + Number(counts.awaiting_dates || 0);
    }
    if (section.key === "sales") return Number(counts.non_guest_credits || 0);
    if (section.key === "money") return Number(counts.overdue_balances || 0) + Number(counts.credits || 0);
    const keys = [...new Set(section.items.map((i) => i.badge).filter(Boolean))];
    return keys.reduce((sum, key) => sum + Number(badges[key]?.count || 0), 0);
  };
  return (
    <div className="flex flex-col grow shrink-0 py-4">
      {sections.map((section) => (
        <div key={section.key} className={`flex flex-col ${section.key === "you" ? "mt-auto pt-4" : ""}`}>
          {section.label && (
            // A section's name in the full panel; a hairline on the rail.
            <div className="relative h-[3.4rem] shrink-0" aria-hidden={!open}>
              <span className={`absolute left-[2.4rem] right-6 bottom-2 flex items-center gap-3 whitespace-nowrap text-sm font-bold uppercase tracking-[0.18em] text-(--text-color)/50 transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>
                <span className="h-0.5 w-5 rounded-full bg-(--emphasis)" />
                {section.label}
                <CountBadge
                  count={sectionAlertCount(section)}
                  label="alerts in this section"
                  className="ml-1 text-base! min-w-[1.8rem]! px-1.5! py-0.5!"
                />
              </span>
              <span className={`absolute left-5 right-5 bottom-3.5 h-px bg-(--accent-2) transition-opacity duration-300 ${open ? "opacity-0" : "opacity-100"}`} />
            </div>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const { href, icon: Icon, badge, pinned } = item;
              const label = pageTitle(item);
              const isActive = pathname === href || pathname.startsWith(`${href}/`);
              const count = badge ? badges[badge].count : 0;
              return (
                <li key={href} className="px-[1rem]">
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    // The name on hover while it is the rail: the panel opens
                    // anyway with a mouse, but not on a touch screen.
                    title={open ? undefined : label}
                    className={`relative flex items-center h-[4.2rem] rounded-xl text-xl font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--emphasis) ${
                      isActive
                        ? "bg-(--emphasis) text-white shadow-[0_1px_2px_rgb(0_0_0/0.14)]"
                        : pinned
                          ? // The PMS Rules stand out (owner, 2026-11-26).
                            "bg-(--emphasis)/8 text-(--emphasis) ring-1 ring-inset ring-(--emphasis)/45 hover:bg-(--emphasis)/14"
                          : "text-(--text-color)/80 hover:bg-(--emphasis)/8 hover:text-(--text-color)"
                    }`}
                  >
                    <span className="relative flex w-[4.4rem] shrink-0 justify-center">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className={`whitespace-nowrap pr-3 transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}>{label}</span>
                    <CountBadge
                      count={count}
                      label={badge ? badges[badge].label : ""}
                      active={isActive}
                      className={open ? "ml-auto mr-3" : "absolute -top-1 -right-1 text-xs! min-w-[1.9rem]! px-1.5! py-0.5! ring-2 ring-(--card)"}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

// The side panel - for a branch, or for Head Office - listing the pages the
// signed-in role may open (2026-12-04 revamp, owner: "the sidebar pattern
// [Cloudflare] uses (which opens on hover)" and "a burger menu icon that
// toggles it fully expanded or icons only").
//
// On a computer it rests as a rail of icons. A mouse over it, or the keyboard
// moving into it, opens the full panel over the page for as long as that
// lasts; the burger at the top left of the top bar (`pinned`, PmsShell) keeps
// it open beside the page instead. On a touch screen there is no hover: the
// burger is the way to the names.
//
// On a phone it is a menu that slides in from the right, where its button is
// in the top bar (owner, 2026-10-02), and slides back out when closed; the
// backdrop fades with it. The shell's <MotionConfig reducedMotion="user">
// drops the slide for anyone who asks their system for less motion.
export default function PmsSidebar({ pinned = false, mobileOpen = false, onCloseMobile }) {
  const pathname = usePathname();
  const { role, scope, branch } = usePmsSession();
  const [hovering, setHovering] = useState(false);
  const [keyboardInside, setKeyboardInside] = useState(false);
  const timer = useRef(null);
  const open = pinned || hovering || keyboardInside;

  const later = (fn, ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Choosing "icons only" shows at once, even with the pointer still over it.
  // Compared during render, so no frame shows the panel still open.
  const [seenPinned, setSeenPinned] = useState(pinned);
  if (seenPinned !== pinned) {
    setSeenPinned(pinned);
    if (!pinned) setHovering(false);
  }

  // Escape closes the menu, as it closes every dialog.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === "Escape" && onCloseMobile?.();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Holds the page's place: the rail's width, or the full panel's while
          it is kept open. Opened by hovering, the panel lies over the page
          instead, so nothing on the page moves. */}
      <div className={`hidden md:block relative shrink-0 print:hidden transition-[width] duration-300 ${EASE} ${pinned ? FULL : RAIL}`}>
        <nav
          aria-label="Main"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse" && !pinned) later(() => setHovering(true), OPEN_DELAY_MS);
          }}
          onPointerLeave={() => later(() => setHovering(false), CLOSE_DELAY_MS)}
          onFocus={(e) => {
            if (e.target.matches?.(":focus-visible")) setKeyboardInside(true);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardInside(false);
          }}
          // As the rail it still scrolls, but shows no scrollbar: one took
          // the room of the icon beside it and squeezed the page's own tile
          // (owner, 2026-12-04). Open, it has the PMS's slim one.
          className={`pms-sidebar absolute inset-y-0 left-0 z-40 flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain border-r border-(--accent-2) bg-(--card) transition-[width,box-shadow] duration-300 ${EASE} ${
            open ? FULL : `${RAIL} pms-no-scrollbar`
          } ${open && !pinned ? "shadow-(--shadow-lift)" : ""}`}
        >
          <NavList pathname={pathname} role={role} scope={scope} branch={branch} open={open} />
        </nav>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <div key="mobile-menu" className="md:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
            <MotionDiv
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={onCloseMobile}
            />
            <MotionDiv
              className="absolute top-0 right-0 h-full w-xl max-w-[85vw] flex flex-col shadow-xl overflow-y-auto overscroll-contain bg-(--card) rounded-l-3xl"
              // Below the status bar's blur, and clear of the home indicator,
              // when installed on an iPhone (globals.css).
              style={{ paddingTop: "max(1.5rem, var(--pms-safe-top))", paddingBottom: "max(1.5rem, var(--pms-safe-bottom))" }}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
            >
              <button type="button" onClick={onCloseMobile} className="self-end mr-5 p-2 rounded-full cursor-pointer text-(--text-color) hover:bg-black/5" aria-label="Close menu" autoFocus>
                <FiX size={26} />
              </button>
              <nav aria-label="Main" className="flex flex-col flex-1">
                <NavList pathname={pathname} role={role} scope={scope} branch={branch} open onNavigate={onCloseMobile} />
              </nav>
            </MotionDiv>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
