"use client";

// The group's rewards programme on the website (owner, 2026-12-03; backend
// phase-112, docs/GUEST-SIGNUP-PLAN.md), the same as on the twelve hotel
// sites. No passwords and no accounts: the form makes a member keyed by the
// phone, confirmed by the desk at the guest's next check-out. Everything
// stays hidden while Head Office has website sign-ups switched off.
import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/pms/client";

const CLOSED = { open: false, programme_name: "Five Clover Rewards", welcome_bonus: 0 };

let statusPromise = null;
/**
 * Whether sign-ups are open, the programme's name and its welcome bonus.
 * Asked once per page load and shared by the footer and the Rewards page (no
 * polling). Closed when the server can't be reached.
 */
export function fetchRewardsStatus() {
  if (!statusPromise) {
    statusPromise = fetch(`${API_BASE_URL}/api/loyalty/public`)
      .then((r) => (r.ok ? r.json() : CLOSED))
      .then((data) => ({ ...CLOSED, ...(data || {}) }))
      .catch(() => CLOSED);
  }
  return statusPromise;
}

/** The status as a React value: null until the one request answers. */
export function useRewardsStatus() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchRewardsStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

/**
 * Sends the Rewards form. Resolves with the server's answer (the same whether
 * the phone was new or already a member); rejects with its message.
 */
export async function joinRewards(payload) {
  let res;
  try {
    res = await fetch(`${API_BASE_URL}/api/loyalty/public/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("We couldn't send your details. Please check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Status only - the form carries the guest's name, email, phone and
    // birthday, which don't belong in a browser console.
    console.error("Rewards sign-up failed:", res.status);
    const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new Error(message || "We couldn't send your details. Please try again.");
  }
  return data;
}

// Cloudflare Turnstile, as on the hotel sites' booking form: invisible
// unless Cloudflare is unsure. The site key is public. With no key set no
// token is sent, and the backend decides.
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Turnstile did not load"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/** Loads the check when the form opens, so it is ready at Join. */
export function preloadTurnstile() {
  if (SITE_KEY) loadTurnstile().catch(() => {});
}

/** A fresh, single-use token, or null when the check is off or couldn't run. */
export async function getTurnstileToken() {
  if (!SITE_KEY) return null;
  let turnstile;
  try {
    turnstile = await loadTurnstile();
  } catch {
    return null;
  }
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;";
  document.body.appendChild(holder);
  let widgetId;
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 20000);
      const done = (token) => {
        clearTimeout(timer);
        resolve(token || null);
      };
      widgetId = turnstile.render(holder, {
        sitekey: SITE_KEY,
        action: "signup",
        appearance: "interaction-only",
        callback: done,
        "error-callback": () => done(null),
        "expired-callback": () => done(null),
      });
    });
  } finally {
    try {
      if (widgetId !== undefined) turnstile.remove(widgetId);
    } catch {
      /* already gone */
    }
    holder.remove();
  }
}
