"use client";

import { useLayoutEffect, useRef } from "react";
import { btn } from "./ui";

// How many rows a table's full page holds, learnt from its earlier pages.
const pageSizes = new WeakMap();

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
export default function Pagination({ page, totalPages, onPage, pageSize = 10, className = "mt-6" }) {
  const ref = useRef(null);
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
