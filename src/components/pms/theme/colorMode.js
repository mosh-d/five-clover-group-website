"use client";

import { useSyncExternalStore } from "react";

// Light or dark (owner, 2026-12-04: "Add dark mode with the toggle in the
// top bar"). One choice per device, kept across sign-ins: the PMS's colours
// are all variables (themeStyle), so dark mode is a second set of them, plus
// Tailwind's colour scale turned over for the hard-coded status colours
// (globals.css, .admin-root[data-mode="dark"]). Light until someone picks
// dark.
const KEY = "pms:color-mode";
const listeners = new Set();

export const readColorMode = () => {
  try {
    return window.localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

const subscribe = (listener) => {
  listeners.add(listener);
  const onStorage = (e) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

export function setColorMode(mode) {
  try {
    if (mode === "dark") window.localStorage.setItem(KEY, "dark");
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode: this page only */
  }
  listeners.forEach((listener) => listener());
}

export const useColorMode = () => useSyncExternalStore(subscribe, readColorMode, () => "light");
