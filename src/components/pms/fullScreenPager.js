"use client";

// The table open full screen (TableScroll.jsx) and the slot under it where
// that table's pager is drawn too (Pagination.jsx), so a paged table pages
// in full screen as it does on the page (owner, 2026-12-05: "For tables that
// have pagination, the pagination should also work in full screen mode").
// Only one table is ever full screen.
let current = null; // { box: the table's [data-table-box], slot: element }
const listeners = new Set();

export function setFullScreenPager(next) {
  current = next;
  listeners.forEach((l) => l());
}

export function getFullScreenPager() {
  return current;
}

export function subscribeFullScreenPager(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}
