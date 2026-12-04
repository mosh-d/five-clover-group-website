"use client";

import UpdateButton from "./UpdateButton";
import LoadingSpinner from "./LoadingSpinner";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { IoSwapHorizontalOutline } from "react-icons/io5";
import { FiMenu } from "react-icons/fi";
import { usePmsSession } from "./PmsSessionContext";
import BranchPicker from "./BranchPicker";
import { logoForBranch, branchLocationName } from "./theme/brands";
import { landingPath } from "./pmsNavItems";
import { SIMULATABLE_ROLES, SIMULATABLE_HQ_ROLES } from "@/lib/pms/session";
import { HEAD_OFFICE } from "@/lib/pms/client";
import { Tip } from "@/components/pms/Tip";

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
    <div className="flex items-center gap-2 text-base text-white/70">
      <span>{shift.label}<Tip id="topBar.shift" light /></span>
      <span className="text-lg font-semibold text-white">{shift.name || "Not recorded"}</span>
      {shift.onChange && (
        <button
          type="button"
          onClick={shift.onChange}
          className="cursor-pointer rounded-lg border border-white/30 px-3 py-1 text-sm font-medium text-white transition-colors hover:bg-white/10"
        >
          {shift.name ? "Change" : "Record"}
        </button>
      )}
    </div>
  );
}

// The top bar, wearing the signed-in branch's logo and name - or, at Head
// Office, the group's logo and "Head Office".
// On a phone the menu button is part of the bar, at its right, so it can
// never drift from it (owner, 2026-10-02; it used to float over the page).
// Only the shift and Sign out (and an app update, when there is one) sit on
// it (owner, 2026-11-26); who is signed in and a developer's branch and
// "view as" are on the navigation row below (SessionControls).
export default function PmsTopBar({ shifts = [], onOpenMenu }) {
  const { branch, scope, role, signOut, signingOut } = usePmsSession();

  return (
    <header
      className="w-full flex items-center justify-between gap-6 px-6 py-4 shadow-sm shrink-0 bg-(--text-color)"
      // Installed on an iPhone, the app runs under the status bar: the bar's
      // own colour reaches up behind the time and battery, and its content
      // starts below the band iOS blurs (--pms-safe-top, globals.css).
      style={{ paddingTop: "max(1rem, var(--pms-safe-top))" }}
    >
      <Link href={landingPath(role, scope)} className="flex flex-col items-center gap-3 shrink-0">
        <div className="relative size-36">
          <Image src={logoForBranch(branch)} alt={branch?.name || "Five Clover Hotels"} fill sizes="9rem" className="object-contain" priority />
        </div>
        {/* Under the logo on every screen, phones included (owner, 2026-10-02). */}
        <span className="block max-w-[14rem] text-center text-lg sm:text-xl font-bold leading-tight text-white">{branch ? branchLocationName(branch.name) : "Head Office"}</span>
      </Link>

      <div className="flex items-center gap-5 flex-wrap justify-end min-w-0 flex-1">
        {/* Whose shift the business day is (the 6am prompt, ShiftGate) - only
            for the rotas themselves, a manager and a developer. Both rotas at
            once sit behind a "Shifts" toggle; your own is one line. */}
        {shifts.length > 1 ? (
          <details className="text-base text-white/70">
            <summary className="cursor-pointer transition-colors hover:text-white">Shifts</summary>
            <div className="flex flex-col gap-1 pt-2">
              {shifts.map((shift) => <ShiftRow key={shift.key} shift={shift} />)}
            </div>
          </details>
        ) : (
          shifts.map((shift) => <ShiftRow key={shift.key} shift={shift} />)
        )}
        <UpdateButton />

        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          aria-busy={signingOut}
          className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-lg font-semibold border border-white/30 text-white cursor-pointer hover:bg-white/10 transition-colors disabled:cursor-wait disabled:opacity-70"
        >
          {signingOut && <LoadingSpinner size="sm" light />}
          Sign out
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenMenu}
        className="md:hidden shrink-0 p-3 rounded-lg shadow-lg cursor-pointer bg-(--emphasis) text-white"
        aria-label="Open menu"
      >
        <FiMenu size={22} />
      </button>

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
      <div className="text-right hidden sm:block leading-tight">
        {/* The real account, never the "view as" role - this line states who
            is actually signed in. */}
        <div className="text-base font-semibold text-(--black)">{user?.username}</div>
        <div className="text-sm text-(--text-color)/70">{ROLE_LABELS[realRole] || realRole}<Tip id="topBar.user" /></div>
      </div>

      {canSwitch && (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex items-center gap-2 min-w-0 max-w-full rounded-lg px-3 py-1.5 text-base font-medium border border-(--text-color)/25 text-(--black) cursor-pointer hover:bg-black/5 transition-colors"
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
          <label className="flex items-center gap-2 text-base text-(--text-color)/70 min-w-0 max-w-full">
            <span className="hidden lg:block">Viewing as</span>
            <select
              value={roleOverride || ""}
              onChange={(e) => setRoleOverride(e.target.value || null)}
              className={`min-w-0 max-w-full rounded-lg px-3 py-1.5 text-base font-medium border cursor-pointer focus:outline-none bg-(--card) text-(--black) ${
                roleOverride ? "border-amber-500 border-2" : "border-(--text-color)/25"
              }`}
            >
              <option value="">Developer (all access)</option>
              {viewAsRoles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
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
