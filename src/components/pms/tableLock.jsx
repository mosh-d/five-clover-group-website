"use client";

import { useSyncExternalStore } from "react";
import { IoLockClosedOutline, IoLockOpenOutline } from "react-icons/io5";

// Tables locked or not: one choice for every table on this device, kept
// (owner, 2026-12-04: "add a button to lock the table so scrolling dont
// scroll the table (only the screen)"). A locked table shows all its rows
// and never takes a swipe or a scroll for itself - the page moves instead.
// A wide one's other columns are in its full-screen view (or, on a computer,
// along its sideways scrollbar). Since it is one choice for all of them, its
// button is on the navigation row, not on each table (owner, 2026-12-04:
// "let's just add a lock/unlock tables button in the navigation bar").
const LOCK_KEY = "pms:tables-locked";
const lockListeners = new Set();
const readLocked = () => {
  try {
    return window.localStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
};
const subscribeLocked = (listener) => {
  lockListeners.add(listener);
  const onStorage = (e) => e.key === LOCK_KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    lockListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};
export const setTablesLocked = (locked) => {
  try {
    if (locked) window.localStorage.setItem(LOCK_KEY, "1");
    else window.localStorage.removeItem(LOCK_KEY);
  } catch {
    /* private mode: just this page */
  }
  lockListeners.forEach((listener) => listener());
};

export const useTablesLocked = () => useSyncExternalStore(subscribeLocked, readLocked, () => false);

// The navigation row's switch (PmsShell, beside who is signed in).
export function TableLockButton() {
  const locked = useTablesLocked();
  const label = locked ? "Unlock tables" : "Lock tables";
  return (
    <button
      type="button"
      onClick={() => setTablesLocked(!locked)}
      aria-pressed={locked}
      aria-label={label}
      title={locked ? "Tables scroll inside themselves again" : "Scrolling moves the page, never a table"}
      className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-lg font-semibold cursor-pointer ring-1 transition-colors ${
        locked ? "bg-(--text-color)/10 ring-(--text-color)/35 text-(--black)" : "bg-(--card) ring-(--accent-2) text-(--text-color) hover:ring-(--text-color)/35"
      }`}
    >
      {locked ? <IoLockClosedOutline size={17} aria-hidden="true" /> : <IoLockOpenOutline size={17} aria-hidden="true" />}
      <span className="max-sm:sr-only">{label}</span>
    </button>
  );
}
