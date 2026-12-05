"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IoInformationCircleOutline } from "react-icons/io5";

// Kept clear of the window's edges, and between a tip and its (i), in px.
const EDGE = 8;
const GAP = 8;

// Where a tip is for: the box of the element it describes. Drawn into the
// page's own root, which carries the brand's colours (a tip in <body> would
// have none), over everything, so a table's scrolling card can't clip it.
export function tipFor(el, text) {
  const r = el.getBoundingClientRect();
  return { text, anchor: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, root: el.closest(".admin-root") || document.body };
}

// A small dark label floating by whatever it describes (see tipFor). Never
// wider than the window, its text wrapping to fit; centred on its (i), then
// slid back inside the window wherever that would cut it off; above the (i),
// or below it when there is no room above (owner, 2026-10-04: long tips ran
// off the side of a phone, and the top bar's off the top of the screen).
// Placed once measured, before it is painted, so it never shows out of place.
export function FloatingTip({ tip }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !tip) return;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const { width, height } = box.getBoundingClientRect();
    const a = tip.anchor;
    const left = Math.min(Math.max((a.left + a.right) / 2 - width / 2, EDGE), Math.max(EDGE, vw - EDGE - width));
    const above = a.top - GAP - height;
    const below = a.bottom + GAP;
    const top = above >= EDGE ? above : below + height <= vh - EDGE ? below : Math.max(EDGE, Math.min(above, vh - EDGE - height));
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.visibility = "visible";
  }, [tip]);
  if (!tip?.text) return null;
  // Over every layer, as it is only ever looked at (pointer-events-none): a
  // full-screen table (z 2700), a menu or a popup (owner, 2026-12-05: the
  // column tips showed nothing in full screen, drawn under it at z 2000).
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="fixed z-[5000] pointer-events-none rounded-lg px-3 py-2 text-lg font-normal normal-case tracking-normal text-left whitespace-normal break-words shadow-lg bg-(--ink) text-(--on-ink)"
      style={{
        left: 0,
        top: 0,
        visibility: "hidden",
        width: "max-content",
        maxWidth: `min(44rem, calc(100vw - ${EDGE * 2}px))`,
      }}
    >
      {tip.text}
    </div>,
    tip.root,
  );
}

// A short label with an (i) that says it in full on hover or focus - "OOO"
// for Out of Order (owner, 2026-10-01). `size` is the (i)'s, for beside a
// page heading; `light` draws it pale, for on a coloured card. At 21% until
// pointed at (owner: 30% on 2026-10-04, then 30% less again on 2026-10-05 -
// one on every heading and field cluttered the page).
export default function InfoTip({ label, text, size = 17, light = false }) {
  const [tip, setTip] = useState(null);
  const show = (e) => setTip(tipFor(e.currentTarget, text));
  const hide = () => setTip(null);
  return (
    <span className="inline-flex items-center gap-1.5">
      {label}
      <span
        tabIndex={0}
        role="img"
        aria-label={text}
        // The guide (GuidedTour.jsx) reads each tip to explain what it is on.
        data-info-tip=""
        onPointerEnter={show}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
        // Only ever says what it is: inside a label it must not tick the box,
        // beside a link or a button it must not follow or press it.
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`inline-flex cursor-help rounded-full focus-visible:outline-2 ${
          light
            ? "text-white/[0.21] hover:text-white focus-visible:text-white focus-visible:outline-white"
            : "text-(--text-color)/[0.21] hover:text-(--emphasis) focus-visible:text-(--emphasis) focus-visible:outline-(--emphasis)"
        }`}
      >
        <IoInformationCircleOutline size={size} aria-hidden="true" />
      </span>
      <FloatingTip tip={tip} />
    </span>
  );
}

// What each abbreviation in the PMS stands for, said in full beside it
// (owner, 2026-10-02: "on abbreviations like ADR, RevPAR, etc, add the same
// i icon tooltip we have for OOO"). On headings, column titles and tiles -
// not inside buttons or menu links, where a second control can't sit.
export const ABBREVIATIONS = {
  OOO: "Out of Order",
  ADR: "Average Daily Rate: what a room sold for on average - room revenue ÷ room-nights sold",
  RevPAR: "Revenue per Available Room: room revenue ÷ every room-night available, sold or not",
  TRevPAR: "Total Revenue per Available Room: everything charged - rooms, breakfast, food, drinks, laundry - ÷ every room-night available",
  OTA: "Online Travel Agency: a booking site such as Booking.com or Expedia that sells the hotel's rooms and pays the hotel later",
  "F&B": "Food and Beverage: the restaurant and bar",
};

// An abbreviation with its (i). `label` is the whole heading when it is
// more than the abbreviation ("Group ADR", "OTA Payments").
export const AbbrLabel = ({ term, label = term }) => <InfoTip label={label} text={ABBREVIATIONS[term]} />;

// "OOO" with its (i). `label` is the whole heading ("Rooms OOO", "OOO For").
export const OooLabel = ({ label = "OOO" }) => <AbbrLabel term="OOO" label={label} />;
