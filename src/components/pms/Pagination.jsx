"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getFullScreenPager, subscribeFullScreenPager } from "./fullScreenPager";
import { btn } from "./ui";

// How many rows a table's full page holds, learnt from its earlier pages.
const pageSizes = new WeakMap();

// The nearest element before the pager that matches `selector` (itself or
// the last one inside it).
function nearestBefore(from, selector) {
  for (let node = from, depth = 0; node && depth < 5; node = node.parentElement, depth += 1) {
    for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
      if (sib.matches(selector)) return sib;
      const inside = sib.querySelectorAll(selector);
      if (inside.length) return inside[inside.length - 1];
    }
  }
  return null;
}

// The table this pager pages: the nearest one before it.
function pagedTable(from) {
  for (let node = from, depth = 0; node && depth < 5; node = node.parentElement, depth += 1) {
    for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
      const table = sib.matches("table") ? sib : sib.querySelector(".pms-table-scroll table");
      if (table) return table;
    }
  }
  return null;
}

// Previous / Page X of Y / Next under a table - the one pager every paged
// PMS list uses (the branch PMS's Pagination). Nothing when it all fits.
//
// It also tells the table's S/N column where this page starts (globals.css,
// --pms-sn-start), so page 2 of a ten-row list counts on from 11. `pageSize`
// is the rows on a full page; a table on any page but the last shows it.
//
// While its table is open full screen (TableScroll.jsx), the same pager is
// drawn under it there as well.
export default function Pagination(props) {
  const ref = useRef(null);
  const slot = useSyncExternalStore(
    subscribeFullScreenPager,
    () => {
      const full = getFullScreenPager();
      return full && ref.current && nearestBefore(ref.current, "[data-table-box]") === full.box ? full.slot : null;
    },
    () => null,
  );
  return (
    <>
      <PagerBar {...props} barRef={ref} />
      {slot && createPortal(<PagerBar {...props} className="mt-3 sm:mt-4" />, slot)}
    </>
  );
}

function PagerBar({ page, totalPages, onPage, pageSize = 10, className = "mt-6", barRef = null }) {
  const own = useRef(null);
  const ref = barRef || own;
  useLayoutEffect(() => {
    const table = pagedTable(ref.current);
    if (!table) return;
    const shown = table.querySelectorAll(":scope > tbody > tr:not(:has(> td:first-child[colspan]))").length;
    if (page < totalPages && shown) pageSizes.set(table, shown);
    const size = pageSizes.get(table) || pageSize;
    table.style.setProperty("--pms-sn-start", String(Math.max(0, (page - 1) * size)));
  });
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div ref={ref} className={`flex justify-center items-center gap-4 w-full ${className}`}>
      <button onClick={() => onPage(page - 1)} disabled={page <= 1} className={btn.rowSecondary}>
        Previous
      </button>
      <span className="rounded-full bg-(--text-color)/6 px-4 py-2 text-lg font-semibold tabular-nums">
        Page {page} of {totalPages}
      </span>
      <button onClick={() => onPage(page + 1)} disabled={page >= totalPages} className={btn.rowSecondary}>
        Next
      </button>
    </div>
  );
}
