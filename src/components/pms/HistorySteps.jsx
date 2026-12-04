"use client";

import { useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { navGroupLabel, navItemForPath, pageTitle } from "./pmsNavItems";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";

// Back and forward through the pages visited (owner, 2026-11-26: "add
// forward and backward buttons for easier navigation", modelled on
// Roomlodgic's HistorySteps). A slim bar at the top of every PMS page, so
// moving around doesn't depend on the browser's own buttons - the installed
// app on a phone, or a full-screen front-desk display, has none.
//
// It is the browser's real history, so these and the browser's buttons
// agree, and the browser holds the list. A button is greyed out when there is
// no PMS page that way: stepping stops at the edge of the PMS rather than
// going out to the sign-in page or another site.

// The browser's Navigation API (Chrome, Edge; Safari and Firefox are adding
// it). Without it the buttons stay on, and at the end of the history they do
// nothing, like the browser's own.
const browserNavigation = () => (typeof window === "undefined" ? undefined : window.navigation);

function subscribe(onChange) {
  const navigation = browserNavigation();
  // A beat later: Next.js changes the history from an insertion effect,
  // where React allows no updates.
  const later = () => queueMicrotask(onChange);
  navigation?.addEventListener("currententrychange", later);
  return () => navigation?.removeEventListener("currententrychange", later);
}

// A PMS page, not the sign-in page (/pms itself) or anything outside /pms.
function isPmsPage(entry) {
  if (!entry?.url) return false;
  try {
    const { pathname } = new URL(entry.url);
    return pathname.startsWith("/pms/");
  } catch {
    return false;
  }
}

// Which way there's a PMS page to step to - a string, because
// useSyncExternalStore compares snapshots by identity.
function availableSteps() {
  const navigation = browserNavigation();
  const current = navigation?.currentEntry;
  if (!navigation || !current) return "back forward";
  const entries = navigation.entries();
  return [isPmsPage(entries[current.index - 1]) ? "back" : "", isPmsPage(entries[current.index + 1]) ? "forward" : ""].join(" ");
}

const STEP_BUTTON =
  "inline-flex items-center justify-center rounded-full h-[3.6rem] w-[3.6rem] bg-(--card) ring-1 ring-(--accent-2) text-(--text-color) transition-colors enabled:hover:ring-(--emphasis)/50 enabled:hover:text-(--emphasis) enabled:cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--emphasis)";

// Where you are: the page's sidebar section, then the page (2026-12-04
// revamp, so it is always clear which page this is and where it sits).
function Breadcrumb() {
  const pathname = usePathname();
  const item = navItemForPath(pathname);
  if (!item) return null;
  const group = navGroupLabel(item);
  return (
    <p className="hidden sm:flex items-center gap-2 min-w-0 text-lg">
      {group && (
        <>
          <span className="text-(--text-color)/55 whitespace-nowrap">{group}</span>
          <IoChevronForward size={14} aria-hidden="true" className="shrink-0 text-(--text-color)/35" />
        </>
      )}
      <span className="font-semibold text-(--black) truncate">{pageTitle(item)}</span>
    </p>
  );
}

// `children`: what shares the row, at its right - who is signed in, and a
// developer's branch and "view as" (owner, 2026-11-26: moved off the top bar
// to declutter it; PmsShell's Frame passes SessionControls).
export default function HistorySteps({ children }) {
  const router = useRouter();
  const steps = useSyncExternalStore(subscribe, availableSteps, () => "");
  const canBack = steps.includes("back");
  const canForward = steps.includes("forward");

  // A solid row, never backdrop-blur: a blur makes the row the frame for any
  // `fixed` dialog opened from inside it (the branch switch's BranchPicker),
  // which then squeezed into the row's own height with a scrollbar.
  return (
    <div className="shrink-0 flex items-center justify-between gap-x-5 gap-y-2 flex-wrap border-b border-(--accent-2) bg-(--card) px-10 max-sm:px-3 py-3 print:hidden">
      <div className="flex items-center gap-5 min-w-0">
        <nav aria-label="Page history" className="flex items-center gap-2">
          <button type="button" aria-label="Go back" title="Go back" disabled={!canBack} onClick={() => router.back()} className={STEP_BUTTON}>
            <IoChevronBack size={20} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Go forward" title="Go forward" disabled={!canForward} onClick={() => router.forward()} className={STEP_BUTTON}>
            <IoChevronForward size={20} aria-hidden="true" />
          </button>
        </nav>
        <Breadcrumb />
      </div>
      {children && <div className="flex items-center gap-4 flex-wrap justify-end min-w-0 ml-auto">{children}</div>}
    </div>
  );
}
