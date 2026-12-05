"use client";

import UpdateButton from "./UpdateButton";
import LoadingSpinner from "./LoadingSpinner";
import useConfirm from "./useConfirm";
import { useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { IoLogOutOutline, IoMoonOutline, IoSunnyOutline, IoSwapHorizontalOutline } from "react-icons/io5";
import { FiMenu, FiX } from "react-icons/fi";
import { usePmsSession } from "./PmsSessionContext";
import { setColorMode, useColorMode } from "./theme/colorMode";
import BranchPicker from "./BranchPicker";
import { logoForBranch, branchLocationName } from "./theme/brands";
import { landingPath } from "./pmsNavItems";
import { SIMULATABLE_ROLES, SIMULATABLE_HQ_ROLES } from "@/lib/pms/session";
import { HEAD_OFFICE } from "@/lib/pms/client";
import { Tip } from "@/components/pms/Tip";
import Select from "@/components/pms/Select";

const ROLE_LABELS = {
  head_hr: "Head HR",
  head_marketer: "Head Digital Marketer",
  auditor: "Auditor",
  hr: "HR",
  developer: "Developer",
  manager: "Manager",
  receptionist: "Receptionist",
  accountant: "Accountant",
  waitron: "Waitron",
  storekeeper: "Store Keeper",
  housekeeping_supervisor: "Housekeeping Supervisor",
  housekeeper: "Housekeeper",
  maintenance: "Maintenance",
};

// One rota's readout: who is on it today, and the control to correct a
// wrong pick (every change is audit-logged).
function ShiftRow({ shift }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-lg text-white/65">
      <span>{shift.label}<Tip id="topBar.shift" light /></span>
      <span className="text-lg font-semibold text-white">{shift.name || "Not recorded"}</span>
      {shift.onChange && (
        <button
          type="button"
          onClick={shift.onChange}
          className="cursor-pointer rounded-full bg-white/10 px-3 py-1 text-base font-semibold text-white transition-colors hover:bg-white/20"
        >
          {shift.name ? "Change" : "Record"}
        </button>
      )}
    </div>
  );
}

// The top bar, wearing the signed-in branch's logo and name - or, at Head
// Office, the group's logo and "Head Office". Slim (2026-12-04 revamp), so
// the page gets the height: the burger that keeps the side panel open or
// shrinks it to icons (computer only), the logo with the place's name beside
// it (on every screen, phones included - owner, 2026-10-02), the shift, and
// Sign out.
// On a phone the menu button is part of the bar, at its right, so it can
// never drift from it (owner, 2026-10-02; it used to float over the page).
// Only the shift and Sign out (and an app update, when there is one) sit on
// it (owner, 2026-11-26); who is signed in and a developer's branch and
// "view as" are on the navigation row below (SessionControls).
export default function PmsTopBar({ shifts = [], onOpenMenu, sidebarPinned = false, onToggleSidebar }) {
  const { branch, scope, role, signOut, signingOut } = usePmsSession();

  // Asked twice like every other change (owner, 2026-12-05: "Add double opt
  // in for signing out"): the button asks, the Yes signs out.
  const [confirm, confirmDialog] = useConfirm();
  const askSignOut = async () => {
    if (signingOut) return;
    const yes = await confirm({
      title: "Sign out",
      question: "Sign out of the PMS?",
      details: ["You'll need your username and password to sign in again.", "Unsaved forms on this device are cleared."],
      confirmLabel: "Yes, sign out",
    });
    if (yes) signOut();
  };
  const sidebarLabel = sidebarPinned ? "Show icons only" : "Keep the menu open";
  const mode = useColorMode();
  const modeLabel = mode === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <header
      className="relative w-full flex items-center gap-4 max-sm:gap-2 pr-4 sm:pr-6 max-sm:pr-2.5 py-3 shrink-0 bg-(--chrome) text-white"
      // Installed on an iPhone, the app runs under the status bar: the bar's
      // own colour reaches up behind the time and battery, and its content
      // starts below the band iOS blurs (--pms-safe-top, globals.css).
      style={{ paddingTop: "max(0.75rem, var(--pms-safe-top))" }}
    >
      {/* Over the rail, so it lines up with the icons below it. */}
      <div className="hidden md:flex w-[6.4rem] shrink-0 justify-center">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-pressed={sidebarPinned}
          aria-label={sidebarLabel}
          title={sidebarLabel}
          className="flex h-[4.4rem] w-[4.4rem] items-center justify-center rounded-xl text-white/85 cursor-pointer transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
        >
          {sidebarPinned ? <FiX size={22} aria-hidden="true" /> : <FiMenu size={22} aria-hidden="true" />}
        </button>
      </div>

      {/* One row on every phone, down to the narrowest (320px): the logo a
          size down, the place's name cut short with "..." if it must be. */}
      {/* The outer box takes the spare width; the link inside hugs the logo
          and name, so a press on empty bar goes nowhere (owner, 2026-12-04). */}
      <div className="flex flex-1 min-w-0 items-center max-md:pl-4 max-sm:pl-2.5">
      <Link href={landingPath(role, scope)} className="flex min-w-0 max-w-full items-center gap-4 max-sm:gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-white">
        <div className="relative h-[4.8rem] w-[8.4rem] sm:w-[9.6rem] max-sm:h-[4rem] max-sm:w-[6.4rem] shrink-0">
          <Image src={logoForBranch(branch)} alt={branch?.name || "Five Clover Hotels"} fill sizes="9.6rem" className="object-contain object-left" priority />
        </div>
        <span aria-hidden="true" className="h-10 w-px shrink-0 bg-white/20 max-sm:hidden" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-sm font-bold uppercase tracking-[0.2em] text-white/50">{branch ? "Branch" : "Group"}</span>
          <span className="truncate text-xl sm:text-2xl font-bold text-white">{branch ? branchLocationName(branch.name) : "Head Office"}</span>
        </span>
      </Link>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-4 sm:gap-5 max-sm:gap-2">
        {/* Whose shift the business day is (the 6am prompt, ShiftGate) - only
            for the rotas themselves, a manager and a developer. On a phone
            always behind a "Shift" toggle, its list hanging from the whole
            bar, edge to edge; on a wider screen both rotas sit behind
            "Shifts" and your own is one line. */}
        {shifts.length > 0 && (
          <details className="sm:hidden text-lg text-white/70">
            <summary className="cursor-pointer list-none rounded-full bg-white/10 px-3 py-1.5 font-semibold whitespace-nowrap transition-colors hover:bg-white/20 hover:text-white [&::-webkit-details-marker]:hidden">
              {shifts.length > 1 ? "Shifts" : "Shift"}
            </summary>
            <div className="absolute top-full inset-x-3 z-50 mt-2 flex flex-col gap-3 rounded-xl bg-(--chrome) p-4 shadow-(--shadow-lift) ring-1 ring-white/10">
              {shifts.map((shift) => <ShiftRow key={shift.key} shift={shift} />)}
            </div>
          </details>
        )}
        <div className="max-sm:hidden flex items-center gap-5">
          {shifts.length > 1 ? (
            <details className="relative text-lg text-white/70">
              <summary className="cursor-pointer rounded-full bg-white/10 px-4 py-1.5 font-semibold transition-colors hover:bg-white/20 hover:text-white">Shifts</summary>
              <div className="absolute top-full right-0 z-50 mt-2 whitespace-nowrap flex flex-col gap-3 rounded-xl bg-(--chrome) p-4 shadow-(--shadow-lift) ring-1 ring-white/10">
                {shifts.map((shift) => <ShiftRow key={shift.key} shift={shift} />)}
              </div>
            </details>
          ) : (
            shifts.map((shift) => <ShiftRow key={shift.key} shift={shift} />)
          )}
        </div>
        <UpdateButton />

        {/* Light or dark (owner, 2026-12-04), for this device. */}
        <button
          type="button"
          onClick={() => setColorMode(mode === "dark" ? "light" : "dark")}
          aria-label={modeLabel}
          title={modeLabel}
          className="flex h-[3.8rem] w-[3.8rem] shrink-0 items-center justify-center rounded-xl bg-white/10 text-white cursor-pointer transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
        >
          {mode === "dark" ? <IoSunnyOutline size={19} aria-hidden="true" /> : <IoMoonOutline size={19} aria-hidden="true" />}
        </button>

        {/* On a phone the icon alone, its words kept for screen readers. */}
        <button
          type="button"
          onClick={askSignOut}
          disabled={signingOut}
          aria-busy={signingOut}
          title="Sign out"
          className="inline-flex h-[3.8rem] items-center gap-2 rounded-xl px-4 max-sm:px-0 max-sm:w-[3.8rem] max-sm:justify-center text-lg font-semibold whitespace-nowrap bg-white/10 text-white cursor-pointer hover:bg-white/20 transition-colors disabled:cursor-wait disabled:opacity-70"
        >
          {signingOut ? <LoadingSpinner size="sm" light /> : <IoLogOutOutline size={18} aria-hidden="true" />}
          <span className="max-sm:sr-only">Sign out</span>
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenMenu}
        className="md:hidden shrink-0 p-3 max-sm:p-2.5 rounded-xl cursor-pointer bg-(--emphasis) text-white shadow-lg"
        aria-label="Open menu"
      >
        <FiMenu size={22} />
      </button>
      {/* Drawn on the PMS page itself, not inside the bar, so nothing in
          the bar can clip or trap it. */}
      {confirmDialog && createPortal(confirmDialog, document.querySelector(".admin-root") || document.body)}
    </header>
  );
}

// Who is signed in, and for a developer the branch switch and "view as" -
// on the navigation row under the top bar (HistorySteps), not on the bar.
export function SessionControls() {
  const { user, branch, branches, scope, realRole, roleOverride, switchBranch, setRoleOverride } = usePmsSession();
  const [picking, setPicking] = useState(false);
  const isDeveloper = realRole === "developer";
  // Someone who works at several branches switches between theirs (owner,
  // 2026-12-01); the developer between every branch and Head Office.
  const canSwitch = isDeveloper || (branches || []).length > 1;
  const placeName = branch?.name || "Head Office";
  const viewAsRoles = scope === "hq" ? SIMULATABLE_HQ_ROLES : SIMULATABLE_ROLES;

  return (
    <>
      <div className="hidden sm:flex items-center gap-3 leading-tight">
        {/* The real account, never the "view as" role - this line states who
            is actually signed in. */}
        <span aria-hidden="true" className="flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-full bg-(--emphasis) text-lg font-bold uppercase text-white">
          {String(user?.username || "?").charAt(0)}
        </span>
        <div className="text-left">
          <div className="text-lg font-semibold text-(--black)">{user?.username}</div>
          <div className="text-base text-(--text-color)/65">{ROLE_LABELS[realRole] || realRole}<Tip id="topBar.user" /></div>
        </div>
      </div>

      {canSwitch && (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex items-center gap-2 min-w-0 max-w-full rounded-full px-4 py-1.5 text-lg font-semibold bg-(--card) shadow-(--shadow-soft) ring-1 ring-(--accent-2) text-(--black) cursor-pointer hover:ring-(--emphasis)/50 transition-shadow"
          title={isDeveloper ? "Open Head Office or another branch" : "Open another of your branches"}
        >
          <IoSwapHorizontalOutline size={16} />
          <span className="max-w-60 truncate">{placeName}</span>
        </button>
      )}

      {isDeveloper && (
        <>
          {/* "View as" previews a role of the place the session is in -
              a branch's roles in a branch, Head Office's at Head Office. */}
          <label className="flex items-center gap-2 text-lg text-(--text-color)/70 min-w-0 max-w-full">
            <span className="hidden lg:block">Viewing as</span>
            <Select
              value={roleOverride || ""}
              onChange={(e) => setRoleOverride(e.target.value || null)}
              className={`min-w-0 max-w-full rounded-lg px-3 py-1.5 text-lg font-medium border cursor-pointer focus:outline-none bg-(--card) text-(--black) ${
                roleOverride ? "border-amber-500 border-2" : "border-(--text-color)/25"
              }`}
            >
              <option value="">Developer (all access)</option>
              {viewAsRoles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </Select>
            <Tip id="topBar.viewAs" />
          </label>
        </>
      )}

      {picking && (
        <BranchPicker
          branches={branches}
          headOffice={isDeveloper}
          currentId={branch?.id ?? HEAD_OFFICE}
          title={isDeveloper ? "Open Head Office or another branch" : "Open another of your branches"}
          onChoose={async (id) => {
            await switchBranch(id);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}
