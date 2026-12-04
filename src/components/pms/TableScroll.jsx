"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IoClose, IoExpandOutline, IoPhoneLandscapeOutline, IoPhonePortraitOutline } from "react-icons/io5";
import { useTablesLocked } from "./tableLock";
import { headingNear } from "@/lib/pms/reportSheet";
import { setFullScreenPager } from "./fullScreenPager";
import { btn, table } from "./ui";

// Every PMS table's box (ui.js table.scroll), with its Full screen button
// (owner, 2026-12-04: "Can we use a button which opens the tables in full
// screen mode?"), in the title row of the card the table is in (owner,
// 2026-12-04: "Put the full view toggle in this row/top bar"): `toolsHost`
// is that row's slot (ReportSection, TableCard). A table with no title row
// gets a slim row of its own above it. Locked tables (tableLock.js, the
// navigation row's Lock tables) never scroll for themselves.
//
// Full screen, the table fills the screen and scrolls both ways, its heading
// row and name column pinned. A paged table keeps its pages, with its pager
// under it (owner, 2026-12-05: "the pagination should also work in full
// screen mode"; Pagination.jsx draws it into the slot below). The
// close button, Escape, or the phone's Back closes it. While it is open the
// table is drawn there and not in the page, so there is only ever one of it.
//
// On a phone held upright, Turn sideways draws the full-screen table turned a
// quarter (owner, 2026-12-04: "a button that rotates the tables in full screen
// mode (so we can get landscape view on our phones)"), without the phone's
// own rotation lock having to change. The overlay stays the whole screen;
// its contents are turned and fitted between the phone's status bar and
// home bar (owner, 2026-12-05: the first version ran under the iPhone's
// status bar, where iOS blurs it). Only while the screen is portrait; the
// button hides in landscape.
//
// Extra props (data-report-body...) go on the scroll box itself.
export default function TableScroll({ children, className = "", toolsHost = null, ...rest }) {
  const boxRef = useRef(null);
  const outerRef = useRef(null);
  // The slot under the full-screen table where its pager is drawn.
  const [pagerSlot, setPagerSlot] = useState(null);
  useEffect(() => {
    if (!pagerSlot) return undefined;
    setFullScreenPager({ box: outerRef.current, slot: pagerSlot });
    return () => setFullScreenPager(null);
  }, [pagerSlot]);
  const [full, setFull] = useState(null);
  // Its own state, not part of `full`: the effect below runs again whenever
  // `full` changes, and its cleanup steps the history back (closing it).
  // false, or the screen and its safe edges when turned (measured on the
  // press, and again as the screen changes size).
  const [turned, setTurned] = useState(false);
  const measureTurn = () => {
    const probe = document.createElement("div");
    // Height = the top edge, width = the bottom one (a padding would be
    // counted inside the height: the PMS sizes boxes border-box).
    probe.style.cssText = "position:fixed;visibility:hidden;top:0;left:0;height:var(--pms-safe-top,0px);width:var(--pms-safe-bottom,0px)";
    document.body.appendChild(probe);
    const st = probe.offsetHeight;
    const sb = probe.offsetWidth;
    probe.remove();
    return { st, sb, W: window.innerWidth, H: window.innerHeight };
  };
  useEffect(() => {
    if (!turned) return undefined;
    const onResize = () => setTurned(measureTurn());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [Boolean(turned)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Turned a quarter clockwise: the contents' top-left corner goes to the
  // screen's top-right, just under the status bar, and run down to just
  // above the home bar.
  const turnStyle = turned && turned.H > turned.W
    ? {
        position: "absolute",
        top: 0,
        left: 0,
        width: `${turned.H - turned.st - turned.sb}px`,
        height: `${turned.W}px`,
        transform: `translate(${turned.W}px, ${turned.st}px) rotate(90deg)`,
        transformOrigin: "top left",
      }
    : undefined;
  const locked = useTablesLocked();

  // The box's visible width, for a "nothing here" row's message to fit in
  // on a phone (globals.css, --pms-box-w) rather than centre across the
  // whole width of a table that runs off the screen.
  useEffect(() => {
    const box = boxRef.current;
    if (full || !box || typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(() => box.style.setProperty("--pms-box-w", `${box.clientWidth}px`));
    watch.observe(box);
    return () => watch.disconnect();
  }, [full]);

  const open = () => {
    setTurned(false);
    setFull({ title: headingNear(boxRef.current) || document.querySelector("main h1")?.textContent?.trim() || "Table", host: boxRef.current?.closest(".admin-root") || document.body });
  };

  useEffect(() => {
    if (!full) return undefined;
    // The phone's Back closes it: a history step of its own, carrying the
    // router's state so going back to it stays on this page.
    window.history.pushState({ ...(window.history.state || {}), pmsTableFull: true }, "");
    let closedByBack = false;
    const onPop = () => {
      closedByBack = true;
      setFull(null);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setFull(null);
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey, true);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = before;
      if (!closedByBack && window.history.state?.pmsTableFull) window.history.back();
    };
  }, [full]);

  const tools = (
    <span className="inline-flex items-center gap-2 print:hidden">
      {/* In a title row, the same size as Print Report beside it. */}
      <button type="button" onClick={open} title="Open the table full screen" className={`${toolsHost ? btn.secondary : btn.rowSecondary} inline-flex items-center justify-center gap-2 whitespace-nowrap`}>
        <IoExpandOutline size={toolsHost ? 20 : 17} aria-hidden="true" />
        <span className="max-sm:sr-only">Full screen</span>
      </button>
    </span>
  );

  return (
    <div ref={outerRef} className="relative" data-table-box>
      {!full && (toolsHost ? createPortal(tools, toolsHost) : <div className="flex justify-end border-b border-(--accent-2) px-3 py-2.5 print:hidden">{tools}</div>)}
      {full ? (
        <div ref={boxRef} className="px-6 py-10 text-center text-xl text-(--text-color)/60">Showing full screen.</div>
      ) : (
        <div ref={boxRef} {...rest} className={`${table.scroll} ${locked ? "pms-table-locked" : ""} ${className}`}>
          {children}
        </div>
      )}
      {full &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={full.title} className="pms-overlay fixed inset-0 z-[2700] flex flex-col bg-(--background-color)">
            <div className="flex min-h-0 flex-1 flex-col" style={turnStyle}>
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-(--accent-2) bg-(--card) px-5 py-3">
              <h2 className="min-w-0 truncate text-2xl font-bold text-(--black)">{full.title}</h2>
              <span className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setTurned((t) => (t ? false : measureTurn()))}
                aria-pressed={Boolean(turned)}
                title={turned ? "Turn the table back upright" : "Turn the table sideways, to read it in landscape"}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-(--text-color)/6 px-4 py-2.5 text-lg font-semibold cursor-pointer hover:bg-(--text-color)/12 landscape:hidden"
              >
                {turned ? <IoPhonePortraitOutline size={20} aria-hidden="true" /> : <IoPhoneLandscapeOutline size={20} aria-hidden="true" />}
                <span className={turned ? "" : "max-[359px]:sr-only"}>{turned ? "Upright" : "Turn sideways"}</span>
              </button>
              <button
                type="button"
                onClick={() => setFull(null)}
                aria-label="Close full screen"
                autoFocus
                className="flex shrink-0 items-center gap-2 rounded-xl bg-(--text-color)/6 px-4 py-2.5 text-lg font-semibold cursor-pointer hover:bg-(--text-color)/12"
              >
                <IoClose size={20} aria-hidden="true" />
                Close
              </button>
              </span>
            </div>
            {/* The card hugs its table (owner, 2026-12-04: "should hug it's
                contents so we dont see empty spaces"): as tall and as wide
                as the table, up to the screen, then it scrolls. */}
            <div className="flex min-h-0 flex-1 flex-col items-center p-3 sm:p-5">
              <div className={`${table.card} flex min-h-0 max-w-full w-fit! flex-col`}>
                <div {...rest} className={`${table.scroll} pms-table-full min-h-0 ${className}`}>
                  {children}
                </div>
              </div>
              <div ref={setPagerSlot} className="w-full shrink-0" />
            </div>
            </div>
          </div>,
          full.host,
        )}
    </div>
  );
}
