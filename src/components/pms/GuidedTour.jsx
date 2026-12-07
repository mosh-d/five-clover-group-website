"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IoHelp } from "react-icons/io5";
import { btn } from "./ui";

// The guide (owner, 2026-12-04: "add a help/onboarding wizard on every page,
// report, modal, etc, with a question mark icon on each one which we can use
// to run the wizard again ... It should only run when we click the question
// mark/help icon"). Roomlodgic's guided tour, reworked for the PMS: it never
// starts by itself.
//
// The "?" (HelpButton) walks through what it sits on - the page, one report,
// or a dialog: the rest of the screen dims and a card explains one thing at a
// time, with Back, Next and Skip. The steps are read from the screen as it is,
// not written per page, so every screen has a guide and none falls out of
// step: the title and what it is for, the tabs, every heading and field that
// has an (i) tip (its tip is the explanation), each table, and the main
// buttons.

const clean = (text) => String(text || "").replace(/\s+/g, " ").trim();
const shown = (el) => Boolean(el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
// A heading's or a label's own words, without its (i). A count badge reads
// as "(10)", so a guide title never runs the name and the figure together
// ("Alerts (10)", not "Alerts10"; owner, 2026-12-06).
const ownText = (el) => {
  const copy = el.cloneNode(true);
  copy.querySelectorAll("[data-count-badge]").forEach((n) => {
    const count = clean(n.textContent);
    n.replaceWith(count ? ` (${count})` : "");
  });
  copy.querySelectorAll("[data-info-tip], .sr-only, svg").forEach((n) => n.remove());
  return clean(copy.textContent);
};
const tipOf = (el) => clean(el?.querySelector("[data-info-tip]")?.getAttribute("aria-label"));
const MAX_STEPS = 18;

// A heading or label lit up with what it is about (owner, 2026-12-05:
// "instead of just highlighting the heading text, it should highlight the
// heading and the related content"): from the label, out through the boxes
// around it while each still holds only this one (i) - a field's card, a
// figure with its value - and no taller than most of the screen. A heading
// that already reaches its section's edge takes the part right under it as
// well (its table, its list), returned as `extra`.
function withContent(start, scope) {
  const roomy = () => window.innerHeight * 0.7;
  let el = start;
  while (el.parentElement && el.parentElement !== scope && scope.contains(el.parentElement)) {
    const up = el.parentElement;
    if (up.querySelectorAll("[data-info-tip]").length > 1 || up.querySelector("[data-help-scope]")) break;
    if (up.getBoundingClientRect().height > roomy()) break;
    el = up;
  }
  let extra = null;
  if (el.textContent.trim() === start.textContent.trim()) {
    const next = el.nextElementSibling;
    if (next && shown(next) && next.getBoundingClientRect().height <= roomy()) extra = next;
  }
  return { element: el, extra };
}

function stepsFor(scope, kind) {
  const steps = [];
  const used = new Set();
  const add = (element, title, body, bullets = null, extra = null) => {
    if (!element || used.has(element) || !shown(element) || !title) return;
    // The same heading reached twice (as the title, then through its (i)
    // with its content): one step, around the larger of the two.
    const twin = steps.find((s) => s.title === title && (s.element.contains(element) || element.contains(s.element)));
    if (twin) {
      if (element.contains(twin.element)) twin.element = element;
      twin.extra = twin.extra || extra;
      if (clean(body).length > clean(twin.body).length) twin.body = body;
      used.add(element);
      return;
    }
    used.add(element);
    steps.push({ element, extra, title, body: body || "", bullets });
  };

  // 1. What this is: its title and the line under it.
  if (kind === "page") {
    const header = scope.querySelector("header[data-report-page]") || scope.querySelector("h1")?.closest("header");
    const h1 = header?.querySelector("h1") || scope.querySelector("h1");
    if (h1) {
      const intro = clean(header?.querySelector(":scope > p")?.textContent);
      add(h1.parentElement, ownText(h1.parentElement), [intro, tipOf(h1.parentElement)].filter(Boolean).join(" ") || "This page.");
    }
  } else {
    const title = scope.querySelector("h2");
    if (title) {
      const sub = clean(title.closest("div")?.parentElement?.querySelector("p")?.textContent);
      add(title.closest("div") || title, ownText(title), [sub, tipOf(title)].filter(Boolean).join(" ") || (kind === "dialog" ? "This window." : "This report."));
    }
  }

  const found = [];
  // 2. The tabs.
  for (const list of scope.querySelectorAll('[role="tablist"]')) {
    const names = [...list.querySelectorAll('[role="tab"]')].map((t) => clean(t.textContent).replace(/\s*\d+$/, "")).filter(Boolean);
    if (names.length > 1) found.push([list, "Tabs", `This page is in parts: ${names.join(", ")}. Tap one to open it; the one you are on is highlighted.`]);
  }
  // 3. Every heading and field with a tip - but a column's tip goes with its table.
  for (const tip of scope.querySelectorAll("[data-info-tip]")) {
    if (tip.closest("thead") || tip.closest("h1")) continue;
    const holder = tip.closest("h2, h3, h4, label, legend, dt, p, span.font-semibold, div") || tip.parentElement;
    let target = holder;
    // A field's label: light up the label and the field together.
    if (holder?.matches("label")) {
      const id = holder.getAttribute("for");
      const field = id ? document.getElementById(id) : null;
      if (field && holder.parentElement?.contains(field)) target = holder.parentElement;
    }
    // The words right beside the (i), without a figure that shares the box
    // ("Credit Due to Guest: ₦5,000.00" is "Credit Due to Guest").
    let near = tip.parentElement;
    while (near && near !== holder && !ownText(near)) near = near.parentElement;
    const title = (ownText(near) || ownText(holder)).split(":")[0].trim();
    if (title && title.length < 80) {
      const lit = withContent(target, scope);
      found.push([lit.element, title, clean(tip.getAttribute("aria-label")), null, lit.extra]);
    }
  }
  // 4. Each table: one bullet per column (owner, 2026-12-04: "use bullet
  // points for each column so it's easier to read"), then how to use it.
  for (const box of scope.querySelectorAll("[data-table-box]")) {
    const bullets = [...box.querySelectorAll("thead th")]
      .map((th) => [ownText(th), tipOf(th)])
      .filter(([name]) => name && name !== "S/N")
      .map(([name, tip]) => ({ name, text: tip }));
    found.push([
      box,
      "The table",
      "S/N numbers the rows. Full screen opens the whole table; Lock tables, on the bar under the top bar, makes swiping move the page instead of the table.",
      bullets,
    ]);
  }
  // 5. The main buttons: the solid ones in the brand's colour.
  const labels = new Set();
  for (const button of scope.querySelectorAll("button, a")) {
    const cls = typeof button.className === "string" ? button.className : "";
    if (!/(^|\s)bg-\(--emphasis\)(\s|$)/.test(cls)) continue;
    if (button.closest('[role="tablist"]') || button.hasAttribute("aria-pressed") || button.closest("[data-table-box] tbody")) continue;
    // A whole card that links somewhere (a stat card in the brand's colour) is not a button.
    if (button.querySelector("p, div, h1, h2, h3, h4")) continue;
    const label = clean(button.textContent) || clean(button.getAttribute("aria-label"));
    if (!label || label.length > 40 || labels.has(label)) continue;
    labels.add(label);
    found.push([button, label, clean(button.getAttribute("title")) || `"${label}" is a main action here. Every change asks you to confirm before it is saved.`]);
  }
  found
    .filter(([el]) => shown(el))
    .sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .forEach(([el, title, body, bullets, extra]) => add(el, title, body, bullets, extra));

  // 6. On a page: where everything else is.
  if (kind === "page") {
    const nav = document.querySelector('.pms-frame nav[aria-label="Main"]');
    if (nav && shown(nav)) add(nav, "The menu", "Every page your role can use, grouped by job. Keep it open or show icons only with the button at the top left; on a phone it opens from the menu button.");
    const history = document.querySelector('.pms-frame nav[aria-label="Page history"]');
    if (history) add(history.parentElement, "Back, forward and where you are", "Step back or forward through the pages you opened, and see which part of the PMS this page is in.");
  }
  return steps.slice(0, MAX_STEPS);
}

// Where the card goes (owner, 2026-12-04: the popup "shouldn't block the
// content it is describing"): below the highlighted part, else above it,
// else beside it (right, then left), wherever it fits whole. When nothing
// fits (a part taller or wider than the screen), it takes the side with the
// most room, so it covers as little as it can.
const GAP = 14;
const EDGE = 12;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
// `safe` keeps it out from under a phone's status bar and home bar (an
// installed app on an iPhone draws under both).
function placeCard(box, w, h, W, H, safe = { top: 0, bottom: 0 }) {
  const T = EDGE + safe.top;
  const Bm = EDGE + safe.bottom;
  const x = clamp(box.left, EDGE, W - w - EDGE);
  const y = clamp(box.top, T, H - h - Bm);
  const room = {
    below: H - box.bottom - GAP - Bm,
    above: box.top - GAP - T,
    right: W - box.right - GAP - EDGE,
    left: box.left - GAP - EDGE,
  };
  const at = {
    below: { top: box.bottom + GAP, left: x },
    above: { top: box.top - GAP - h, left: x },
    right: { top: y, left: box.right + GAP },
    left: { top: y, left: box.left - GAP - w },
  };
  const fits = { below: room.below >= h, above: room.above >= h, right: room.right >= w, left: room.left >= w };
  const side = ["below", "above", "right", "left"].find((s) => fits[s]);
  if (side) return at[side];
  // Nothing fits whole: dock against the roomiest edge.
  const share = { below: room.below / h, above: room.above / h, right: room.right / w, left: room.left / w };
  const best = Object.keys(share).sort((a, b) => share[b] - share[a])[0];
  if (best === "below") return { top: Math.max(T, H - h - Bm), left: x };
  if (best === "above") return { top: T, left: x };
  if (best === "right") return { top: y, left: W - w - EDGE };
  return { top: y, left: EDGE };
}

function Tour({ steps, onClose }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState(null);
  const [cardH, setCardH] = useState(260);
  // The phone's status bar and home bar, measured once (globals.css vars).
  const [safe] = useState(() => {
    const probe = document.createElement("div");
    // Height = the top edge, width = the bottom one (border-box sizing
    // would count a padding inside the height).
    probe.style.cssText = "position:fixed;visibility:hidden;top:0;left:0;height:var(--pms-safe-top,0px);width:var(--pms-safe-bottom,0px)";
    (document.querySelector(".admin-root") || document.body).appendChild(probe);
    const top = probe.offsetHeight;
    const bottom = probe.offsetWidth;
    probe.remove();
    return { top, bottom };
  });
  const [card, setCard] = useState(null);
  const step = steps[index];

  // The card's real height, so it can be placed clear of what it describes.
  useLayoutEffect(() => {
    if (!card) return undefined;
    const sized = new ResizeObserver(() => setCardH(card.offsetHeight));
    sized.observe(card);
    return () => sized.disconnect();
  }, [card]);
  const last = index === steps.length - 1;

  // Bring the step into view and follow it as the page moves.
  useLayoutEffect(() => {
    const el = step.element;
    const parts = [el, step.extra].filter(Boolean);
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    let frame = 0;
    // One box around the part (and the content under a heading).
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rects = parts.map((p) => p.getBoundingClientRect());
        const top = Math.min(...rects.map((r) => r.top));
        const left = Math.min(...rects.map((r) => r.left));
        const right = Math.max(...rects.map((r) => r.right));
        const bottom = Math.max(...rects.map((r) => r.bottom));
        setBox({ top, left, right, bottom, width: right - left, height: bottom - top });
      });
    };
    measure();
    const resized = new ResizeObserver(measure);
    parts.forEach((p) => resized.observe(p));
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  // Escape ends the guide only, never the dialog under it; arrows step.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, steps.length - 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [steps.length, onClose]);

  if (!box) return null;
  const pad = 6;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cardW = Math.min(380, W - 24);
  const { top: cardTop, left: cardLeft } = placeCard(box, cardW, cardH, W, H, safe);
  const top = Math.max(0, box.top - pad);
  const left = Math.max(0, box.left - pad);
  const bottom = Math.min(H, box.bottom + pad);
  const right = Math.min(W, box.right + pad);
  // A plain dim, no backdrop blur: on an iPhone the blur was drawn over the
  // card itself where the card sat over a pane (owner, 2026-12-04).
  const pane = "pointer-events-none fixed bg-[rgb(10_8_6/0.66)] transition-all duration-200";

  return (
    <div className="fixed inset-0 z-[3500]" role="dialog" aria-modal="true" aria-label="Guide">
      <div className={pane} style={{ top: 0, left: 0, right: 0, height: top }} />
      <div className={pane} style={{ top: bottom, left: 0, right: 0, bottom: 0 }} />
      <div className={pane} style={{ top, left: 0, width: left, height: bottom - top }} />
      <div className={pane} style={{ top, left: right, right: 0, height: bottom - top }} />
      <div
        className="pointer-events-none fixed rounded-2xl transition-all duration-200"
        style={{ top: top, left: left, width: right - left, height: bottom - top, outline: "2px solid var(--emphasis)", outlineOffset: 0 }}
      />
      {/* A press outside the card ends the guide. */}
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={setCard}
        className="fixed rounded-2xl bg-(--card) p-6 text-(--text-color) shadow-(--shadow-lift) ring-1 ring-(--accent-2)"
        style={{ top: cardTop, left: cardLeft, width: cardW }}
        aria-live="polite"
      >
        <p className="text-base font-bold uppercase tracking-[0.14em] text-(--text-color)/55">
          Step {index + 1} of {steps.length}
        </p>
        <h2 className="mt-1.5 text-2xl font-bold text-(--black)">{step.title}</h2>
        <div className="mt-2 max-h-[22rem] overflow-y-auto text-xl leading-relaxed">
          {step.bullets?.length > 0 && (
            <ul className="mb-2 flex list-disc flex-col gap-1.5 pl-6">
              {step.bullets.map((b) => (
                <li key={b.name}>
                  <strong className="font-semibold text-(--black)">{b.name}</strong>
                  {b.text ? `: ${b.text}` : ""}
                </li>
              ))}
            </ul>
          )}
          {step.body && <p>{step.body}</p>}
        </div>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button type="button" onClick={onClose} className="cursor-pointer text-lg font-semibold text-(--text-color)/65 underline underline-offset-2 hover:text-(--black)">
            Skip
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={() => setIndex((i) => i - 1)} disabled={index === 0} className={btn.rowSecondary}>
              Back
            </button>
            <button type="button" autoFocus onClick={() => (last ? onClose() : setIndex((i) => i + 1))} className={btn.rowPrimary}>
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// The "?" that plays the guide for what it is on: `kind` "page" (the whole
// page, from its heading), "section" (the report it is in, data-help-scope)
// or "dialog" (the popup it is in).
export function HelpButton({ kind = "page", className = "" }) {
  const [tour, setTour] = useState(null);
  const close = useCallback(() => setTour(null), []);
  const label = kind === "page" ? "Guide to this page" : kind === "dialog" ? "Guide to this window" : "Guide to this report";

  const start = (e) => {
    const from = e.currentTarget;
    const scope = kind === "page" ? from.closest("main") || document.querySelector(".pms-frame main") : from.closest("[data-help-scope]");
    if (!scope) return;
    const steps = stepsFor(scope, kind);
    if (steps.length) setTour({ steps, host: from.closest(".admin-root") || document.body });
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label={label}
        title={label}
        className={`inline-flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-full bg-(--card) text-(--text-color)/70 ring-1 ring-(--accent-2) cursor-pointer transition-colors hover:text-(--emphasis) hover:ring-(--emphasis)/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--emphasis) print:hidden ${className}`}
      >
        <IoHelp size={18} aria-hidden="true" />
      </button>
      {tour && createPortal(<Tour steps={tour.steps} onClose={close} />, tour.host)}
    </>
  );
}
