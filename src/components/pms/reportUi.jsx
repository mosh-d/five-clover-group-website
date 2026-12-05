"use client";
"use no memo";

// Carried over from the branch PMS's components/shared/reportUi.jsx (2026-09-28).
import { pct } from "@/lib/pms/format";
import { Link } from "@/lib/pms/router";
import { accessDenial, canViewAuditTrail } from "@/components/pms/pmsNavItems";
import { page, table } from "@/components/pms/ui";
import { Tip } from "@/components/pms/Tip";
import { ReportExportButton, reportProps } from "@/components/pms/ReportExport";
import { useRef, useState } from "react";
import { HelpButton } from "./GuidedTour";
import { IoDocumentTextOutline } from "react-icons/io5";
import TableScroll from "@/components/pms/TableScroll";

// Small render pieces shared by every report tab in AdminReports.jsx —
// kept in one place so each report looks and behaves identically.

// `footer` sits outside the horizontal scroll area, so a total put there
// stays in view however far a wide table is scrolled (owner, 2026-09-18).
// `report` puts the Print Report button in its heading (ReportExport.jsx):
// true for the section's own title, or a title / { title, subtitle, figures }.
export function ReportSection({ title, subtitle, children, footer, tip, report }) {
  const ref = useRef(null);
  // The title row's slot for the table's Lock and Full screen buttons.
  const [toolsHost, setToolsHost] = useState(null);
  return (
    <div ref={ref} data-report-section data-report-title={typeof title === "string" ? title : undefined} data-help-scope="section" className={`${table.card} relative`}>
      {/* A thin band of the brand's colour along the top of every report
          (2026-12-04 revamp), so each report reads as one sheet. */}
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,var(--emphasis),color-mix(in_srgb,var(--emphasis)_35%,transparent))]" />
      <div className="px-7 pt-7 pb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-[24rem]">
          <h2 className={page.sectionTitle}>{title}{tip && <Tip id={tip} />}</h2>
          {subtitle && <p className="text-xl text-(--text-color)/62 mt-1.5 max-w-[80ch]">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <HelpButton kind="section" />
          <span ref={setToolsHost} className="contents" />
          {report && <ReportExportButton target={ref} title={typeof title === "string" ? title : undefined} subtitle={typeof subtitle === "string" ? subtitle : undefined} {...(report === true ? {} : reportProps(report))} />}
        </div>
      </div>
      <TableScroll data-report-body toolsHost={toolsHost}>{children}</TableScroll>
      {footer}
    </div>
  );
}

// Every column is centred, set once for every table (ui.js table.th/td and
// globals.css; owner, 2026-12-04: "when you change the alignment in one
// place, it synchronizes everywhere"). `rightAlign` is still accepted from
// older callers and does nothing.
// `tips` maps a column label to its (i) - every report's Action column
// shares one.
export function TableHead({ cells, rightAlign, tips = {} }) {
  return (
    <thead>
      <tr className={table.headRow}>
        {cells.map((c, i) => (
          <th
            key={i}
            // The first column - whatever names the row - stays pinned while
            // a wide report scrolls sideways (every row's first cell too).
            className={`${table.th} ${i === 0 ? table.stickyTh : ""}`}
          >
            {c}
            {(tips[c] || (c === "Action" && "reports.col.action")) && <Tip id={tips[c] || "reports.col.action"} />}
          </th>
        ))}
      </tr>
    </thead>
  );
}

// What a row of money is when it isn't a guest's payment - on the Analysis
// report and the Manifest's Payments by Method (owner, 2026-09-29: "clear on
// which is a non-guest sale, reclaimed credit and refund" - the credit one
// named Credit refund, since it is a credit paid back out). The backend's
// fetchMoneyMovements sets `kind`; a guest payment with status "refunded" is
// a Refund.
const MONEY_KIND_TAGS = {
  non_guest_sale: { label: "Non-guest sale", className: "text-sky-800 bg-sky-100" },
  // Money paid ahead on a booking with no bill yet (a hold, or one waiting
  // for its dates), counted the day it was taken (owner, 2026-12-05).
  deposit: { label: "Deposit", className: "text-emerald-800 bg-emerald-100" },
  credit_refund: { label: "Credit refund", className: "text-orange-800 bg-orange-100" },
  refund: { label: "Refund", className: "text-red-700 bg-red-100" },
  // The breakfast in a room payment, filed with F&B on Analysis (owner,
  // 2026-11-27; the backend's splitOutBreakfast).
  breakfast: { label: "Breakfast", className: "text-amber-800 bg-amber-100" },
};
export function MoneyKindTag({ row }) {
  const keys = [
    row.breakfast ? "breakfast" : null,
    MONEY_KIND_TAGS[row.kind] ? row.kind : row.status === "refunded" ? "refund" : null,
  ].filter(Boolean);
  return keys.map((key) => (
    <span key={key} className={`text-sm font-bold uppercase tracking-wide px-2 py-1 rounded-full whitespace-nowrap ${MONEY_KIND_TAGS[key].className}`}>
      {MONEY_KIND_TAGS[key].label}
    </span>
  ));
}

export function EmptyRow() {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span aria-hidden="true" className="flex h-[4.8rem] w-[4.8rem] items-center justify-center rounded-full bg-(--emphasis)/10 text-(--emphasis)">
        <IoDocumentTextOutline size={24} />
      </span>
      <p className="text-2xl text-(--text-color)/62">No data for this period.</p>
    </div>
  );
}

// A headline figure (2026-12-04 revamp): a tile with its name small and
// quiet, the figure large. `accent` - the one figure a report is about - is
// the brand's colour; `warn` is money or
// work still owed, marked with an amber edge.
export function SummaryCard({ label, value, sub, accent, warn, tip }) {
  return (
    <div
      data-report-figure
      className={`relative overflow-hidden rounded-2xl p-6 ${
        accent
          ? "bg-(--emphasis) text-white shadow-(--shadow-soft)"
          : "bg-(--card) ring-1 ring-(--accent-2) shadow-(--shadow-soft)"
      }`}
    >
      {warn && !accent && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-orange-400" />}
      <p data-figure-part="label" className={`relative text-lg font-bold uppercase tracking-[0.12em] mb-3 ${accent ? "text-white/75" : "text-(--text-color)/55"}`}>
        {label}
        {tip && <Tip id={tip} light={accent} />}
      </p>
      <p data-figure-part="value" className={`relative text-4xl font-bold tracking-tight tabular-nums ${accent ? "text-white" : warn ? "text-orange-600" : "text-(--black)"}`}>
        {value}
      </p>
      {sub && (
        <p data-figure-part="sub" className={`relative text-xl mt-2 ${accent ? "text-white/70" : "text-(--text-color)/58"}`}>{sub}</p>
      )}
    </div>
  );
}

export function OccupancyBadge({ value }) {
  const v = Number(value || 0);
  const color = v >= 80 ? "bg-green-50 text-green-700 ring-green-600/20" : v >= 50 ? "bg-amber-50 text-amber-700 ring-amber-600/25" : "bg-slate-50 text-slate-600 ring-slate-500/20";
  return (
    <span className={`inline-block px-3 py-1 rounded-full text-xl font-bold ring-1 ring-inset tabular-nums ${color}`}>
      {pct(v)}
    </span>
  );
}

// "By Staff" — who actually did the work behind a report, shown on every
// report now that reports are generated directly by whoever needs them
// rather than snapshotted and handed to the accountant.
//
// Check-ins, check-outs and payments are three SEPARATE tables rather than
// one merged figure: they are different units (a count of guests vs. an
// amount of money), and a receptionist who checked ten guests in has done
// something different from one who took ten payments. A staff member appears
// in whichever tables they acted in.
//
// On a report covering a date range the backend buckets each row by business
// day and sends a `date`; single-day reports send null and the column is
// dropped. "Unattributed" covers activity recorded before individual staff
// logins existed — those rows have no staff account to resolve to.
// A row's link into the audit trail, prefilled with who acted, which guest it
// was for, and the report's OWN date range — never the date of the action it
// happens to have found, which could be months earlier (ReportsService
// stamps the window; see pinAuditWindow). No action is set: the reader may be
// checking that an amount was recorded rather than that a check-in happened,
// and the trail's own dropdown is there if they want to narrow it. A row with
// nothing to trace shows a dash.
export function AuditLink({ audit }) {
  if (!audit) return <span className="text-[color:var(--text-color)]/40">—</span>;
  // Refuses on its own, not only where a report remembers to hide the column:
  // a role that can't open the trail gets the label greyed out, with the
  // reason on hover, rather than a link into a page that would turn it away.
  const denial = accessDenial("/pms/audit-trail");
  if (denial) {
    return (
      <span title={denial} aria-disabled="true" className="text-lg font-semibold text-[color:var(--text-color)]/40 whitespace-nowrap cursor-not-allowed">
        View log
      </span>
    );
  }
  const params = new URLSearchParams();
  if (audit.staff_account_id) params.set("staff_id", String(audit.staff_account_id));
  if (audit.from) params.set("from", audit.from);
  if (audit.to) params.set("to", audit.to);
  if (audit.search) params.set("search", audit.search);
  return (
    <Link
      to={`/pms/audit-trail?${params.toString()}`}
      className="text-lg font-semibold text-[color:var(--emphasis)] hover:underline whitespace-nowrap"
    >
      View log
    </Link>
  );
}

const STAFF_COLUMN_TIPS = {
  Date: "reports.byStaff.col.date",
  Staff: "reports.byStaff.col.staff",
  Guests: "reports.byStaff.col.guests",
  Count: "reports.byStaff.col.count",
  Amount: "reports.byStaff.col.amount",
};

export function StaffActivitySection({ activity, money }) {
  if (!activity) return null;
  const showAudit = canViewAuditTrail();
  const groups = [
    { key: "check_ins", label: "Check-Ins", unit: "Guests", amount: false, tip: "reports.byStaff.checkIns" },
    { key: "check_outs", label: "Check-Outs", unit: "Guests", amount: false, tip: "reports.byStaff.checkOuts" },
    { key: "payments", label: "Payments Taken", unit: "Count", amount: true, tip: "reports.byStaff.payments" },
  ].filter((g) => (activity[g.key] || []).length > 0);

  if (groups.length === 0) {
    return (
      <ReportSection report title="By Staff" subtitle="Who handled this day's activity" tip="reports.byStaff">
        <EmptyRow />
      </ReportSection>
    );
  }

  return (
    <ReportSection report title="By Staff" subtitle="Who handled this activity — check-ins, check-outs and payments counted separately" tip="reports.byStaff">
      <div className="flex flex-col gap-8 p-6">
        {groups.map((g) => {
          const rows = activity[g.key];
          const dated = rows.some((r) => r.date);
          const cells = [...(dated ? ["Date"] : []), "Staff", g.unit, ...(g.amount ? ["Amount"] : []), ...(showAudit ? ["Action"] : [])];
          return (
            <div key={g.key} className="flex flex-col gap-2">
              {/* Pinned while its table scrolls sideways (owner, 2026-11-26:
                  the headings slid away under the left edge). */}
              <h3 className={`${page.sectionTitle} sticky left-0 w-fit`}>{g.label}<Tip id={g.tip} /></h3>
              <table className="w-full text-xl">
                <TableHead cells={cells} rightAlign={g.amount ? ["Amount"] : []} tips={STAFF_COLUMN_TIPS} />
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className={table.row}>
                      {dated && <td className={`px-6 py-4 whitespace-nowrap! text-[color:var(--text-color)]/84 ${table.stickyTd}`}>{r.date}</td>}
                      <td className={`px-6 py-4 font-medium text-[color:var(--black)] ${dated ? "" : table.stickyTd}`}>{r.staff_name}</td>
                      <td className="px-6 py-4 text-[color:var(--text-color)]/84">{r.count}</td>
                      {g.amount && (
                        <td className="px-6 py-4 text-right text-[color:var(--black)]">{money(r.total)}</td>
                      )}
                      {showAudit && <td className="px-6 py-4"><AuditLink audit={r.audit} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </ReportSection>
  );
}
