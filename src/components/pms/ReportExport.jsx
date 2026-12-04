"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { IoChevronDown, IoPrintOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import { btn, field, filter, table } from "@/components/pms/ui";
import { getStoredBranch, getStoredStaffUsername } from "@/lib/pms/auth";
import { formatDate, formatDateTime } from "@/lib/pms/format";
import { printDocument } from "@/lib/pms/print";
import { buildReportSheet, dataTable, headingNear, periodLabel, readFigures, readSections } from "@/lib/pms/reportSheet";
import { setShowAllRows } from "@/components/pms/usePagedRows";
import { BRANDS, GROUP_BRAND, brandForBranch, logoForBranch } from "@/components/pms/theme/brands";
import TableScroll from "@/components/pms/TableScroll";

// The branded report sheet, at the root (owner, 2026-11-12: "do this at the
// component/root level so each table can receive it as a prop"). A table
// takes it with one prop:
//
//   <TableCard report="Stay-Overs" heading={<h2>...</h2>}>  <table>...</table> </TableCard>
//   <ReportSection title="Arrivals" report>                  <table>...</table> </ReportSection>
//   <DataTable ... report="Occupancy by Branch" />
//
// and gets a Print Report button that prints exactly what the table shows -
// every row, a paged list's other pages included - on a sheet wearing the
// branch's logo and colours (lib/pms/reportSheet.js). A report wraps its
// content in <ReportScope> to say which dates it covers; `report={{ title,
// subtitle, figures: true }}` also carries the report's headline figures
// (SummaryCard / StatTile) onto the sheet.
//
// The buttons sit in the table's own heading row, beside its other downloads
// (CSV, Excel), never on a row of their own (owner, 2026-11-13: "the new
// button is pushing the table down"); on a phone two or more fold into one
// Export menu (ExportActions).

const ScopeContext = createContext(null);

/** The dates (and, if the page's own title won't do, the name) a report covers. */
export function ReportScope({ name, from, to, date, period, children }) {
  const ref = useRef(null);
  const label = period || periodLabel(from ?? date, to ?? date, formatDate);
  return (
    <ScopeContext.Provider value={{ name, period: label, ref }}>
      <div ref={ref} className="contents">
        {children}
      </div>
    </ScopeContext.Provider>
  );
}

// The report's name when no scope gives one: the page's title and the tab
// open on it ("Reports - Accommodation").
function pageReportName() {
  const page = document.querySelector("[data-report-page]")?.getAttribute("data-report-page") || "";
  const tab = document.querySelector('[role="tab"][aria-selected="true"]')?.innerText?.trim() || "";
  return [page, tab].filter(Boolean).join(" - ") || document.title || "Report";
}

// Loaders for tables the server pages (report.load), by the id on their card.
const loaders = new Map();

const absolute = (img) => (img ? new URL(typeof img === "string" ? img : img.src, window.location.href).href : "");

/**
 * Makes the sheet. `target` is a ref to what holds the table(s); `title`
 * names it on the sheet (the heading above it when not given). Returns
 * { run, busy, failed }.
 */
function useReportExport({ target, title, subtitle, figures = false, named = false }) {
  const scope = useContext(ScopeContext);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  // `leaveOut`: optional tables left off this time (a full report's choice).
  // The report as the page shows it - every row of every table, a paged
  // list's other pages and a server-paged table's rows included - as the
  // sheet model: { name, title, period, place, figures, sections }. What
  // printing lays out, and what a sign-off review starts from (phase-104).
  // Null if it couldn't be read (`failed` says why).
  const collect = async ({ leaveOut = [] } = {}) => {
    const root = target?.current;
    if (!root) return null;
    // Every paged list shows all its rows for this one render.
    let sections;
    flushSync(() => setShowAllRows(true));
    try {
      sections = readSections(root, leaveOut);
    } finally {
      flushSync(() => setShowAllRows(false));
    }
    setFailed(null);
    // A table the server pages fetches every row, as its CSV does.
    if (sections.some((s) => s.loadId && loaders.has(s.loadId))) {
      try {
        setBusy(true);
        sections = await Promise.all(sections.map(async (s) => (s.loadId && loaders.has(s.loadId) ? { ...s, ...dataTable(await loaders.get(s.loadId)()) } : s)));
      } catch (err) {
        setFailed(err?.message || "Could not load the rows for the report.");
        return null;
      } finally {
        setBusy(false);
      }
    }
    const name = scope?.name || pageReportName();
    const heading = title || sections[0]?.heading || headingNear(root) || name;
    // The full report is titled by the report itself.
    const whole = scope && root === scope.ref.current;
    const branch = getStoredBranch();
    return {
      name,
      title: whole ? name : heading,
      subtitle,
      named: named && !whole,
      period: scope?.period || "",
      place: branch?.name || "Head Office",
      figures: figures ? readFigures(scope?.ref.current) : [],
      sections: sections.length ? sections : [{ heading, columns: [], rows: [], totals: [], note: "" }],
    };
  };
  const run = async (options) => {
    const sheet = await collect(options);
    if (!sheet) return;
    printSheet(sheet);
  };
  return { run, collect, busy, failed };
}

/**
 * Prints a sheet model (see collect) on the branch's branded report sheet -
 * or the group's, at Head Office. `branch` overrides the signed-in one: the
 * auditor prints a branch's signed report under that branch's own brand.
 */
export function printSheet(sheet, { branch = getStoredBranch(), preparedBy = getStoredStaffUsername() } = {}) {
  const brand = branch ? brandForBranch(branch) : GROUP_BRAND;
  printDocument(
    buildReportSheet({
      brand,
      logo: absolute(branch ? logoForBranch(branch) : GROUP_BRAND.logo),
      marks: [BRANDS.fc, BRANDS.ci, BRANDS.rr].map((b) => ({ name: b.name, src: absolute(b.logoOnLight) })),
      place: sheet.place || branch?.name || "Head Office",
      report: sheet.name,
      title: sheet.title,
      subtitle: sheet.subtitle,
      period: sheet.period || "",
      preparedBy,
      generatedAt: formatDateTime(new Date()),
      figures: sheet.figures || [],
      sections: sheet.sections,
      named: Boolean(sheet.named),
    }),
  );
}

/** The whole report in its <ReportScope>, as a sheet model - for a sign-off review. */
export function useCollectReport() {
  const scope = useContext(ScopeContext);
  return useReportExport({ target: scope?.ref, title: scope?.name, figures: true });
}

const SheetIcon = () => <IoPrintOutline size={20} aria-hidden="true" className="shrink-0" />;

/**
 * A table's or a report's download buttons, side by side - and on a phone,
 * when there are two or more, one Export menu holding them.
 *   actions: [{ label, onClick, disabled, title }] - its own (CSV, Excel);
 *   report:  { target, title, subtitle, figures } - adds Print Report;
 *   full:    adds Print Full Report (the whole <ReportScope> it is in).
 */
// `compact`: sized to a FilterBar's fields, when it sits in one.
export function ExportActions({ actions = [], report, full = false, className = "", compact = false }) {
  const look = compact ? filter.secondary : btn.secondary;
  const scope = useContext(ScopeContext);
  const one = useReportExport(report || {});
  const all = useReportExport({ target: scope?.ref, title: scope?.name, figures: true });
  const [open, setOpen] = useState(false);
  // Which edge of the Export button the menu lines up with: its right edge,
  // unless that would run it off the left of the screen (owner, 2026-11-21:
  // the menu bled off a phone's screen when Export sat on the left).
  const [align, setAlign] = useState("right");
  const menuRef = useRef(null);
  const listRef = useRef(null);
  useLayoutEffect(() => {
    if (!open || !menuRef.current || !listRef.current) return;
    const button = menuRef.current.getBoundingClientRect();
    const width = listRef.current.offsetWidth;
    const gutter = 8;
    setAlign(button.right - width >= gutter || button.left + width > window.innerWidth - gutter ? "right" : "left");
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => menuRef.current && !menuRef.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);

  // Print Full Report asks first when the report has optional tables
  // (owner, 2026-11-23: Every Website Booking on Web Analytics, a long list
  // not always wanted with the rest). All start ticked.
  const [choosing, setChoosing] = useState(null);
  const printFull = () => {
    const labels = [...new Set([...(scope?.ref.current?.querySelectorAll("[data-report-optional]") || [])].map((n) => n.getAttribute("data-report-optional")))];
    if (!labels.length) {
      all.run();
      return;
    }
    setChoosing(labels.map((label) => ({ label, on: true })));
  };

  const list = [
    ...actions.filter(Boolean),
    ...(report ? [{ label: one.busy ? "Preparing..." : "Print Report", onClick: one.run, disabled: one.busy, sheet: true }] : []),
    ...(full && scope ? [{ label: all.busy ? "Preparing..." : "Print Full Report", onClick: printFull, disabled: all.busy, sheet: true }] : []),
  ];
  const failed = one.failed || all.failed;
  if (!list.length) return null;

  const button = (a, extra = "") => (
    <button key={a.label} type="button" onClick={a.onClick} disabled={a.disabled} title={a.title} className={`${look} inline-flex items-center justify-center gap-2 whitespace-nowrap ${extra}`}>
      {a.sheet && <SheetIcon />}
      {a.label}
    </button>
  );

  return (
    <div className={`flex flex-col items-end gap-2 ${className}`}>
      {/* Side by side from a small tablet up. */}
      <div className={`${list.length > 1 ? "max-sm:hidden" : ""} flex flex-wrap items-center justify-end gap-3`}>{list.map((a) => button(a))}</div>
      {/* A phone: one Export menu. */}
      {list.length > 1 && (
        <div ref={menuRef} className="sm:hidden relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`${look} inline-flex items-center gap-2`}
          >
            Export
            <IoChevronDown size={18} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div ref={listRef} role="menu" className={`absolute ${align === "left" ? "left-0" : "right-0"} z-30 mt-2 min-w-[15rem] max-w-[calc(100vw-1rem)] bg-(--card) border border-(--accent-2) rounded-xl shadow-lg overflow-hidden`}>
              {list.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  role="menuitem"
                  disabled={a.disabled}
                  title={a.title}
                  onClick={() => {
                    setOpen(false);
                    a.onClick();
                  }}
                  className="w-full flex items-center gap-3 px-5 py-4 text-xl text-left whitespace-nowrap cursor-pointer text-(--text-color) hover:bg-black/5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {a.sheet && <SheetIcon />}
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {failed && (
        <span role="alert" className="text-lg text-red-600">
          {failed}
        </span>
      )}
      {choosing && (
        <Modal
          onClose={() => setChoosing(null)}
          title="Print Full Report"
          size="sm"
          footer={
            <>
              <button type="button" onClick={() => setChoosing(null)} className={btn.secondary}>
                Back
              </button>
              <button
                type="button"
                className={btn.primary}
                onClick={() => {
                  const leaveOut = choosing.filter((c) => !c.on).map((c) => c.label);
                  setChoosing(null);
                  all.run({ leaveOut });
                }}
              >
                Print
              </button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <p className={field.label}>Include with the report:</p>
            {choosing.map((c) => (
              <label key={c.label} className="flex items-center gap-3 text-xl cursor-pointer">
                <input
                  type="checkbox"
                  className="w-6 h-6 cursor-pointer"
                  checked={c.on}
                  onChange={() => setChoosing((list) => list.map((x) => (x.label === c.label ? { ...x, on: !x.on } : x)))}
                />
                {c.label}
              </label>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** One Print Report button (a ReportSection's heading). */
export function ReportExportButton({ target, title, subtitle, figures = false }) {
  return <ExportActions report={{ target, title, subtitle, figures }} />;
}

/**
 * The whole report on one sheet - every section and table in the
 * <ReportScope>, with its headline figures. Where a report has its own
 * downloads, give them to <ExportActions full actions={...}> instead, so they
 * sit together.
 */
export function ReportExportAll({ className = "" }) {
  return <ExportActions full className={className} />;
}

// `report`: a title string, true (the heading above the table), or
// { title, subtitle, figures, load, named } - `named`: the title is the
// sheet's whole name, the file's too ("Clock In Report for Nov 22, 2026"). `load` is for a table the server pages:
// it fetches every row as { columns, rows, right } (lib/pms/reportSheet.js
// dataTable), so the sheet isn't just the page on the screen.
export const reportProps = (report) => {
  if (!report || typeof report !== "object") return { title: typeof report === "string" ? report : undefined };
  const { load: _load, ...rest } = report;
  return rest;
};

/**
 * The PMS's table card (table.card + table.scroll). With `report` it gets an
 * Print Report button; `heading` (the table's title) and `actions` (its other
 * downloads) share that one row with it, the buttons on the right.
 */
// `optional`: a name for the table (e.g. "Every Website Booking") - Print
// Full Report then asks whether to include it.
export function TableCard({ report, heading, actions, optional, className = "", children }) {
  const ref = useRef(null);
  const id = useId();
  const load = report && typeof report === "object" ? report.load : null;
  // The newest loader, for both this card's button and a full report's.
  useEffect(() => {
    if (!load) return undefined;
    loaders.set(id, load);
    return () => loaders.delete(id);
  }, [id, load]);
  // With a heading or actions row, the table's Lock and Full screen buttons
  // join it; without one, they get a slim row of their own (TableScroll).
  const [toolsHost, setToolsHost] = useState(null);
  const hasRow = Boolean(report || heading || actions?.length);
  const card = (
    <div ref={ref} data-report-load={load ? id : undefined} data-report-optional={optional || undefined} className={`${table.card} ${className}`}>
      <TableScroll toolsHost={hasRow ? toolsHost : null}>{children}</TableScroll>
    </div>
  );
  if (!hasRow) return card;
  return (
    <div className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {heading || <span />}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span ref={setToolsHost} className="contents" />
          <ExportActions actions={actions} report={report ? { target: ref, ...reportProps(report) } : undefined} />
        </div>
      </div>
      {card}
    </div>
  );
}
