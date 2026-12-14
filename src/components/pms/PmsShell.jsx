"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MotionConfig } from "motion/react";
import { IoLockClosedOutline } from "react-icons/io5";
import { PmsSessionContext, usePmsSession } from "./PmsSessionContext";
import PmsTopBar, { SessionControls } from "./PmsTopBar";
import PmsSidebar from "./PmsSidebar";
import HistorySteps from "./HistorySteps";
import { TableLockButton } from "./tableLock";
import ShiftGate from "./ShiftGate";
import OverdueCheckoutsGate from "./OverdueCheckoutsGate";
import { shouldShowOverdueCheckoutsGate } from "./overdueGateRole";
import PullToRefresh from "./PullToRefresh";
import NewBookingPopup from "./NewBookingPopup";
import SessionEndedModal from "./SessionEndedModal";
import useShifts from "./useShifts";
import { PmsLiveProvider, HeadOfficeLiveProvider } from "./live/PmsLive";
import { brandForBranch, themeStyle, GROUP_BRAND } from "./theme/brands";
import { useColorMode } from "./theme/colorMode";
import { canOpen, landingPath, navItemForPath, opensOnlyIn, pageTitle } from "./pmsNavItems";
import { btn, card } from "./ui";
import { readPmsSession, clearPmsSession, consumeJustSignedIn, setDevRoleOverride, markActivity, hasBeenIdleTooLong } from "@/lib/pms/session";
import { verifyPmsSession, pmsSignOut, pmsSwitchBranch, SESSION_ENDED_EVENT, SERVER_UNREACHABLE_EVENT } from "@/lib/pms/client";
import { fetchBusinessDate } from "@/lib/pms/api/front-office-api";
import { applyServerClock, deviceClockDriftMinutes } from "@/lib/pms/dates";
import { registerServiceWorker, syncPush, turnOffPush } from "@/lib/pms/pwa";

// Everything around a PMS page: the session, the brand's colours, the top
// bar and sidebar, and the live layer. /pms itself is the sign-in page - no
// chrome, the group's own colours.
//
// A session is in a branch, or at Head Office (owner, 2026-10-01: Head
// Office moved in from its own admin at /hq). Both wear the same chrome;
// Head Office has none of a branch's own machinery - shifts, the booking
// popup, the branch's live feed - because it has no branch, and every
// branch endpoint would refuse it.
//
// On arrival the stored session is checked with the server
// (verifyPmsSession): renewed for someone who was working in the last hour,
// sent to sign in after a longer absence. Once confirmed, moving between
// pages doesn't check again - this layout stays mounted across them.
// The longest signing out waits for this device's notifications to be
// turned off before ending the session anyway.
const SIGN_OUT_PUSH_WAIT_MS = 4000;
// How often the session is checked again while the server can't be reached.
const UNREACHABLE_RECHECK_MS = 20000;
// A sign-out under way on this page (one shell per page), checked before the
// button has had time to show its spinner.
let signOutInFlight = false;

export default function PmsShell({ children }) {
  const mode = useColorMode();
  const pathname = usePathname();
  const router = useRouter();
  const isSignInPage = pathname === "/pms";
  const [session, setSession] = useState(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  // The server couldn't be reached to check the session (see below).
  const [unreachable, setUnreachable] = useState(false);
  // Set while leaving on purpose (signing out, or signing in again after a
  // session ended): the "not signed in" bounce below must not add ?next=
  // this page - the next person to sign in on this computer would be taken
  // to where the last one was (2026-10-01).
  const leaving = useRef(false);

  // The PMS as an app: its service worker, registered quietly on every PMS
  // page (the sign-in page included, so a fresh device can be installed).
  useEffect(() => {
    registerServiceWorker();
  }, []);

  // The row you tapped stays in the hover colour until you tap another in
  // the same table (owner, 2026-11-10: on a phone, hover only showed on rows
  // that held a link). One listener for every table; globals.css paints it.
  useEffect(() => {
    const pick = (e) => {
      const row = e.target instanceof Element ? e.target.closest(".pms-table-scroll tbody tr") : null;
      if (!row) return;
      row.parentElement?.querySelectorAll("tr[data-picked]").forEach((other) => other !== row && other.removeAttribute("data-picked"));
      row.setAttribute("data-picked", "");
    };
    document.addEventListener("pointerdown", pick, { passive: true });
    return () => document.removeEventListener("pointerdown", pick);
  }, []);

  // Another tab moved this browser's session to another branch, Head Office
  // or another person: every request from this tab now goes there too, so
  // this tab starts again in the new place rather than keep showing the old
  // one (2026-12-06: a tab said Ringruby Sangotedo while its requests went to
  // Ilasan, and Ilasan's breakfast price was saved as N0 from it).
  const sessionPlace = session ? `${session.user?.staff_account_id ?? session.user?.username}|${session.branch?.id ?? "hq"}` : "";
  useEffect(() => {
    if (!sessionPlace) return undefined;
    const onStorage = (e) => {
      if (e.key !== "pms_branch" && e.key !== "pms_user") return;
      const now = readPmsSession();
      if (!now) return; // signed out elsewhere: the next request says so
      const place = `${now.user?.staff_account_id ?? now.user?.username}|${now.branch?.id ?? "hq"}`;
      if (place !== sessionPlace) window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [sessionPlace]);

  // Notifications follow whoever is signed in, wherever: a browser that
  // already allows them is signed up for this person and this branch.
  const pushKey = session ? `${session.user?.staff_account_id}-${session.branch?.id ?? "hq"}` : "";
  useEffect(() => {
    if (!pushKey) return;
    syncPush().catch(() => {});
  }, [pushKey]);

  useEffect(() => {
    if (isSignInPage) {
      leaving.current = false;
      return;
    }
    if (session || leaving.current) return;
    let cancelled = false;
    const stored = readPmsSession();
    // Opening the PMS after six hours or more away is the same as being idle
    // that long mid-work: the session is over (owner, 2026-10-01 - a session
    // from the day before used to open straight in). Checked before anything
    // can renew it, and before any of this page's own activity counts.
    const confirmed = !stored || hasBeenIdleTooLong()
      ? Promise.resolve("no")
      : consumeJustSignedIn() ? Promise.resolve("yes") : verifyPmsSession();
    confirmed.then((answer) => {
      if (cancelled) return;
      // Only the server saying no ends it. No answer (no connection, a
      // deploy) opens the PMS from the stored session, with the "Can't
      // reach the server" bar (owner, 2026-12-04).
      if (answer === "no") {
        clearPmsSession();
        // Back here once signed in (pathAfterSignIn).
        router.replace(`/pms?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      if (answer === "unreachable") setUnreachable(true);
      setSession(readPmsSession());
    });
    return () => {
      cancelled = true;
    };
  }, [isSignInPage, session, router]);

  // The server couldn't be reached to check the session (on arrival, or a
  // renewal mid-work): the session is kept and a bar says so. It is checked
  // again when the connection comes back, the tab is looked at, or every
  // UNREACHABLE_RECHECK_MS while the outage lasts (an outage fallback, like
  // PmsLive's - nothing asks while the server answers). Then the bar goes,
  // or, if the server says the session is over, so does the session.
  useEffect(() => {
    const show = () => setUnreachable(true);
    window.addEventListener(SERVER_UNREACHABLE_EVENT, show);
    return () => window.removeEventListener(SERVER_UNREACHABLE_EVENT, show);
  }, []);
  useEffect(() => {
    if (!unreachable || !session) return undefined;
    let busy = false;
    const recheck = async () => {
      if (busy) return;
      busy = true;
      const answer = await verifyPmsSession();
      busy = false;
      if (answer === "yes") setUnreachable(false);
      else if (answer === "no") {
        setUnreachable(false);
        setSessionEnded(true);
      }
    };
    const timer = window.setInterval(recheck, UNREACHABLE_RECHECK_MS);
    window.addEventListener("online", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", recheck);
      window.removeEventListener("focus", recheck);
    };
  }, [unreachable, session]);

  // A session that ended mid-work (idle too long, or refused renewal): the
  // "session has ended" prompt, not a page yanked away (see pmsRequest).
  useEffect(() => {
    const ended = () => setSessionEnded(true);
    window.addEventListener(SESSION_ENDED_EVENT, ended);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, ended);
  }, []);

  // "Still here" is a person touching the screen, never the PMS refetching
  // on its own - throttled to one stamp a minute. Loading the page is NOT
  // activity: it used to stamp on mount, so reopening a day-old session
  // counted as being here and renewed it (2026-10-01). Signing in starts
  // the clock (startIdleClock); after that only a click or a key moves it.
  //
  // An hour untouched ends the session where it stands (owner, 2026-10-02:
  // used last night, still signed in this morning): checked every half
  // minute and the moment the tab is looked at again, not left to the next
  // request that happens to need a renewal. A touch after the hour ran out
  // ends it too, rather than counting - the F5 that reloads the page
  // reaches the page first, and used to sign a night-old session back in.
  useEffect(() => {
    if (!session || isSignInPage) return;
    let last = 0;
    const lapsed = () => {
      if (!hasBeenIdleTooLong()) return false;
      setSessionEnded(true);
      return true;
    };
    const touched = () => {
      if (lapsed()) return;
      const now = Date.now();
      if (now - last < 60000) return;
      last = now;
      markActivity();
    };
    const timer = window.setInterval(lapsed, 30000);
    const events = ["pointerdown", "keydown"];
    events.forEach((e) => window.addEventListener(e, touched, { passive: true }));
    const returns = ["focus", "pageshow"];
    returns.forEach((e) => window.addEventListener(e, lapsed));
    document.addEventListener("visibilitychange", lapsed);
    return () => {
      window.clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, touched));
      returns.forEach((e) => window.removeEventListener(e, lapsed));
      document.removeEventListener("visibilitychange", lapsed);
    };
  }, [session, isSignInPage]);

  // A developer moving to another branch or to Head Office, or someone moving
  // to another of their branches: the page they
  // were on may not open in the new place, so they start from its landing.
  // A "view as" belongs to the place it was picked in (a branch's manager
  // means nothing at Head Office), so moving between Head Office and a
  // branch starts as yourself.
  const switchBranch = useCallback(
    async (place) => {
      const before = readPmsSession()?.scope;
      await pmsSwitchBranch(place);
      if (readPmsSession()?.scope !== before) setDevRoleOverride(null);
      const next = readPmsSession();
      setSession(next);
      if (!canOpen(next.role, navItemForPath(window.location.pathname)?.slug, next.scope)) router.replace(landingPath(next.role, next.scope));
    },
    [router],
  );

  const setRoleOverride = useCallback((role) => {
    setDevRoleOverride(role);
    setSession(readPmsSession());
  }, []);

  // Signed out here whether or not the server heard (pmsSignOut clears this
  // computer's session either way).
  //
  // Once per press (owner, 2026-12-04: one sign-out left five "logged out"
  // lines in the Audit Trail): while it is going, more presses do nothing
  // and the buttons show a spinner. Turning notifications off gets
  // SIGN_OUT_PUSH_WAIT_MS at most, so a slow connection can't hold it up.
  const [signingOut, setSigningOut] = useState(false);
  const signOut = useCallback(async () => {
    if (signOutInFlight) return;
    signOutInFlight = true;
    setSigningOut(true);
    leaving.current = true;
    try {
      // This device stops getting their notifications (OWNER-SETUP.md part 2).
      await Promise.race([turnOffPush().catch(() => {}), new Promise((resolve) => setTimeout(resolve, SIGN_OUT_PUSH_WAIT_MS))]);
      await pmsSignOut();
    } catch {
      // Nothing to show: the session is gone from this computer regardless.
    } finally {
      signOutInFlight = false;
      setSigningOut(false);
      setSession(null);
      router.replace("/pms");
    }
  }, [router]);

  const signInAgain = useCallback(() => {
    leaving.current = true;
    clearPmsSession();
    setSessionEnded(false);
    setSession(null);
    router.replace("/pms");
  }, [router]);

  // A notification from another branch opens with ?branch=<id> - the
  // developer's (backend PushService.watchUrl, owner 2026-11-10), and that
  // of someone who works at several branches (PushService.forBranch,
  // 2026-12-01): switch there, then drop it from the address so a refresh
  // doesn't switch again.
  const sessionBranchId = session?.branch?.id ?? null;
  const sessionRealRole = session?.realRole ?? null;
  const switchesBranch = sessionRealRole === "developer" || (session?.branches || []).length > 1;
  useEffect(() => {
    if (!switchesBranch) return;
    const params = new URLSearchParams(window.location.search);
    const wanted = Number(params.get("branch"));
    if (!params.has("branch")) return;
    params.delete("branch");
    const rest = params.toString();
    const clean = `${window.location.pathname}${rest ? `?${rest}` : ""}`;
    if (!wanted || wanted === sessionBranchId) {
      router.replace(clean);
      return;
    }
    switchBranch(wanted)
      .catch(() => {})
      .finally(() => router.replace(clean));
  }, [switchesBranch, sessionBranchId, switchBranch, router]);

  const value = useMemo(
    () =>
      session
        ? {
            ...session,
            brand: brandForBranch(session.branch),
            switchBranch,
            setRoleOverride,
            signOut,
            signingOut,
            // Re-reads the stored session after a page changed it (patchStoredBranch).
            reloadSession: () => setSession(readPmsSession()),
          }
        : null,
    [session, switchBranch, setRoleOverride, signOut, signingOut],
  );

  const blank = <div className="admin-root min-h-screen" data-mode={mode} style={{ ...themeStyle(GROUP_BRAND, mode), background: "var(--background-color)" }} />;

  if (isSignInPage) {
    return (
      <div className="admin-root min-h-screen" data-mode={mode} style={{ ...themeStyle(GROUP_BRAND, mode), background: "var(--background-color)" }}>
        {children}
      </div>
    );
  }
  if (!value) return blank;

  const Workspace = value.scope === "hq" ? HeadOfficeWorkspace : BranchWorkspace;

  return (
    <PmsSessionContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        {/* Keyed by place and role: switching either starts everything that
            belongs to one place afresh - its socket, its shifts, every page. */}
        <Workspace key={`${value.scope}-${value.branch?.id}-${value.role}`} pathname={pathname}>
          {children}
        </Workspace>
        {unreachable && !sessionEnded && (
          <div
            role="status"
            className="admin-root fixed inset-x-0 top-0 z-[2550] flex justify-center px-4 pt-2 pointer-events-none"
            data-mode={mode}
            style={themeStyle(value.brand, mode)}
          >
            <p className="pointer-events-auto rounded-lg bg-amber-100 border border-amber-400 text-amber-950 text-lg font-semibold px-5 py-2 shadow-md text-center">
              Can&apos;t reach the server. You&apos;re still signed in; this page will load when the connection is back.
            </p>
          </div>
        )}
        {/* Over everything, including any dialog open when it happened. */}
        {sessionEnded && (
          <div className="admin-root" data-mode={mode} style={themeStyle(value.brand, mode)}>
            <SessionEndedModal onSignIn={signInAgain} />
          </div>
        )}
      </MotionConfig>
    </PmsSessionContext.Provider>
  );
}

// The chrome every session wears: top bar, sidebar, the page - or, for a
// page this session may not open, why not. `extras` (a branch's popup and
// shift gate) sit inside it, so they wear the brand's colours too.
//
// An app frame, exactly the screen's height (.pms-frame, globals.css): the
// top bar stays put and only the page area scrolls - on a phone the whole
// page used to scroll, top bar and all, and past its end into empty space
// (owner, 2026-10-02).
// The side panel kept open or shrunk to icons (the top bar's burger), as this
// device last left it. Until then: open, names showing (owner, 2026-12-04:
// "The full side menu view should be open by default").
const SIDEBAR_KEY = "pms:sidebar-pinned";
function readSidebarPinned() {
  if (typeof window === "undefined") return true;
  try {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === "true" || stored === "false") return stored === "true";
  } catch {
    // Blocked storage: the default below.
  }
  return true;
}

function Frame({ pathname, shifts, banner, extras, children }) {
  const { role, scope, brand } = usePmsSession();
  const mode = useColorMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [sidebarPinned, setSidebarPinned] = useState(readSidebarPinned);
  const toggleSidebar = useCallback(() => {
    setSidebarPinned((was) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, String(!was));
      } catch {
        // A convenience only.
      }
      return !was;
    });
  }, []);
  const mainRef = useRef(null);
  const item = navItemForPath(pathname);
  const refused = item && !canOpen(role, item.slug, scope);

  // The phone's status bar (time, battery) takes its colour from the page
  // behind the PMS, which was the cream page background - a light, blurred
  // strip above the dark top bar (owner, 2026-11-06). The page behind the
  // frame - and the browser's colour - wear the top bar's colour instead,
  // per brand; the frame itself stays cream. Put back on leaving the PMS.
  //
  // A solid colour on purpose: iOS tints the status-bar strip from the
  // page's base colour, not from any picture on it - a "top half dark,
  // bottom half cream" split left the base cream and the strip went light
  // and blurry again (owner, 2026-11-06). The bottom is handled by the
  // frame reaching the screen's bottom edge instead (.pms-frame, globals.css).
  useEffect(() => {
    const header = document.querySelector(".pms-frame > header");
    if (!header) return undefined;
    const colour = getComputedStyle(header).backgroundColor;
    const html = document.documentElement;
    const before = { html: html.style.backgroundColor, body: document.body.style.backgroundColor };
    html.style.backgroundColor = colour;
    document.body.style.backgroundColor = colour;
    const meta = document.querySelector('meta[name="theme-color"]');
    const metaBefore = meta?.getAttribute("content");
    meta?.setAttribute("content", colour);
    return () => {
      html.style.backgroundColor = before.html;
      document.body.style.backgroundColor = before.body;
      if (meta && metaBefore) meta.setAttribute("content", metaBefore);
    };
  }, [brand, mode]);

  return (
    <div className="admin-root pms-frame flex flex-col overflow-hidden text-(--text-color)" data-mode={mode} style={{ ...themeStyle(brand, mode), background: "var(--background-color)" }}>
      <PmsTopBar shifts={shifts} onOpenMenu={() => setMenuOpen(true)} sidebarPinned={sidebarPinned} onToggleSidebar={toggleSidebar} />
      {banner}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        <PmsSidebar pinned={sidebarPinned} mobileOpen={menuOpen} onCloseMobile={closeMenu} />
        <PullToRefresh scrollerRef={mainRef} />
        {/* Back and forward above every page, not scrolling with it (HistorySteps). */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <HistorySteps>
            <TableLockButton />
            <SessionControls />
          </HistorySteps>
          <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto overscroll-contain px-12 max-lg:px-8 max-sm:px-4 py-12 max-sm:py-8" style={{ paddingBottom: "max(4rem, calc(var(--pms-safe-bottom) + 2rem))" }}>{refused ? <Refused item={item} /> : children}</main>
        </div>
      </div>
      {extras}
    </div>
  );
}

// Head Office: no branch, so none of a branch's machinery.
function HeadOfficeWorkspace({ pathname, children }) {
  return (
    <HeadOfficeLiveProvider>
      <Frame pathname={pathname}>{children}</Frame>
    </HeadOfficeLiveProvider>
  );
}

// One branch's PMS, for one role.
function BranchWorkspace({ pathname, children }) {
  const { branch, role, realRole, roleOverride, setRoleOverride, signOut, signingOut } = usePmsSession();
  const { readouts, gate } = useShifts(role);
  const [clockDriftMinutes, setClockDriftMinutes] = useState(0);

  // "Today" by the server's clock, not this device's (see lib/pms/dates.js).
  useEffect(() => {
    let cancelled = false;
    fetchBusinessDate()
      .then((d) => {
        if (cancelled || !d?.server_time) return;
        applyServerClock(d.server_time);
        setClockDriftMinutes(deviceClockDriftMinutes());
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // The dates on screen already follow the server; this tells the desk the
  // PC itself needs fixing, since its clock drives everything outside the
  // PMS. 10 minutes ignores ordinary drift and latency.
  const banner =
    Math.abs(clockDriftMinutes) > 10 ? (
      <div className="bg-orange-50 border-b border-orange-200 px-6 py-3 text-orange-800 text-lg shrink-0">
        This computer&apos;s clock is off by about {Math.abs(clockDriftMinutes)} minutes (
        {clockDriftMinutes > 0 ? "behind" : "ahead of"} the hotel&apos;s server). Dates shown here are correct, but please have the clock
        corrected.
      </div>
    ) : null;

  return (
    <PmsLiveProvider
      branchId={branch?.id}
      canSeeAlerts={canOpen(role, "alerts")}
      canSeeOtaPayments={canOpen(role, "ota-payments")}
      canCashUp={canOpen(role, "cash-up")}
      canHousekeep={canOpen(role, "housekeeping") && Boolean(branch?.housekeeping_on)}
      chimeOnHousekeeping={role === "housekeeper" || role === "housekeeping_supervisor"}
      canSeeInventory={canOpen(role, "inventory")}
      storeKeeper={role === "storekeeper" || role === "developer"}
      canSeeMaintenance={canOpen(role, "maintenance")}
      canSeeLogBook={canOpen(role, "log-book") || canOpen(role, "fnb-log-book")}
      chimeOnMaintenance={role === "maintenance"}
    >
      <Frame
        pathname={pathname}
        shifts={readouts}
        banner={banner}
        extras={
          <>
            <NewBookingPopup enabled={canOpen(role, "reservations")} />
            {gate && (
              <ShiftGate
                {...gate}
                onSignOut={signOut}
                signingOut={signingOut}
                onStopViewingAs={roleOverride ? () => setRoleOverride(null) : undefined}
              />
            )}
            {/* The 4pm stop is the receptionist's: it blocks their desk until
                an overdue guest is checked out or extended. Managers and the
                developer must never be locked out of the system by it, even
                while a developer previews the receptionist role. */}
            {!gate && shouldShowOverdueCheckoutsGate(realRole) && <OverdueCheckoutsGate />}
          </>
        }
      >
        {children}
      </Frame>
    </PmsLiveProvider>
  );
}

// A page this session may not open, asked for another way than the sidebar
// (a typed address, a bookmark, a link from elsewhere): it says why, and
// offers the session's own first page, as the branch PMS's refusal did - "go
// back" may be nowhere useful. A page that belongs to the other place - Head
// Office or a branch - says so, and a developer is told to switch there.
function Refused({ item }) {
  const { role, realRole, scope } = usePmsSession();
  const home = landingPath(role, scope);
  const title = pageTitle(item);
  const elsewhere = opensOnlyIn(item, scope);
  const reason = !elsewhere
    ? `Your role isn't authorized to open ${title}. If you need it for your work, ask a manager to grant it or to do it for you.`
    : realRole === "developer"
      ? scope === "hq"
        ? `${title} works inside a branch. Open a branch from the switcher in the top bar to use it.`
        : `${title} is a Head Office page. Open Head Office from the switcher in the top bar to use it.`
      : scope === "hq"
        ? `${title} belongs to a branch's own PMS, so it isn't part of Head Office.`
        : `${title} is a Head Office page, so it isn't open to branch accounts.`;
  return (
    <div className={`${card.surface} max-w-3xl p-10 flex items-start gap-6`}>
      <IoLockClosedOutline size={32} className="shrink-0 text-(--emphasis)" />
      <div className="flex flex-col items-start gap-6">
        <p className="text-2xl">{reason}</p>
        <Link href={home} className={btn.primary}>
          Go to {pageTitle(navItemForPath(home))}
        </Link>
      </div>
    </div>
  );
}
