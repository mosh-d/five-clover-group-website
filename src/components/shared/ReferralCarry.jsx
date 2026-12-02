"use client";

import { useEffect } from "react";
import { API_BASE_URL } from "@/lib/pms/client";

// An affiliate's link to the group site (owner, 2026-12-02; backend
// phase-110): fivecloverhotels.com/?ref=TOMI10 is counted once as a visit,
// remembered in this browser for the days Head Office set, and carried on to
// any hotel site the guest opens from here, so their booking there gets the
// code. Nothing about the guest is sent or kept; all of it is off while
// Affiliates are switched off.
const KEY = "fc_referral";
const HOTEL_SITES = /(^|\.)(fivecloverhotels\.com|caritasinn\.com|ringrubyhotel\.com)$/i;

const normalise = (v) => {
  const code = String(v ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{4,20}$/.test(code) ? code : null;
};

function remembered() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && saved.until > Date.now() && normalise(saved.code)) return saved.code;
  } catch {
    // Nothing remembered.
  }
  return null;
}

export default function ReferralCarry() {
  useEffect(() => {
    const code = normalise(new URLSearchParams(window.location.search).get("ref"));
    if (code && API_BASE_URL) {
      fetch(`${API_BASE_URL}/api/affiliates/public/settings`)
        .then((r) => r.json())
        .then((s) => {
          if (!s?.enabled) return;
          try {
            localStorage.setItem(KEY, JSON.stringify({ code, until: Date.now() + Number(s.link_days || 30) * 86400000 }));
          } catch {
            // Private browsing: counted, not remembered.
          }
          fetch(`${API_BASE_URL}/api/affiliates/public/visit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, site: "group" }),
          }).catch(() => {});
        })
        .catch(() => {});
    }

    // A hotel site opened from here carries the code on (the group site's own
    // pages are left as they are).
    const carry = (e) => {
      const link = e.target?.closest?.("a[href]");
      const ref = link && remembered();
      if (!ref) return;
      try {
        const url = new URL(link.href);
        const bare = (h) => h.replace(/^www\./i, "");
        if (bare(url.hostname) === bare(window.location.hostname) || !HOTEL_SITES.test(url.hostname) || url.searchParams.has("ref")) return;
        url.searchParams.set("ref", ref);
        link.href = url.toString();
      } catch {
        // Not a link we can read.
      }
    };
    document.addEventListener("click", carry, true);
    document.addEventListener("auxclick", carry, true);
    return () => {
      document.removeEventListener("click", carry, true);
      document.removeEventListener("auxclick", carry, true);
    };
  }, []);
  return null;
}
