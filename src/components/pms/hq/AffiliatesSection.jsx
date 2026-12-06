"use client";

import { useDraft } from "@/lib/pms/drafts";
import { useCallback, useEffect, useState } from "react";
import PageTabs from "@/components/pms/PageTabs";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import DateInput from "@/components/pms/DateInput";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import Notice from "@/components/pms/Notice";
import BranchTicks from "@/components/pms/hq/BranchTicks";
import ModuleSwitch from "@/components/pms/hq/ModuleSwitch";
import FilterBar, { DateRangeFields, FilterField, GenerateButton } from "@/components/pms/FilterBar";
import { ReportScope, TableCard } from "@/components/pms/ReportExport";
import { StatTile, StatRow } from "@/components/pms/hq/metrics/parts";
import { Tip } from "@/components/pms/Tip";
import { btn, card, field, filter, page, table } from "@/components/pms/ui";
import MoneyInput from "@/components/pms/MoneyInput";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { addDaysISO, todayISO } from "@/lib/pms/dates";
import { PmsApiError } from "@/lib/pms/client";
import { fetchBranches } from "@/lib/pms/api/hq-api";
import {
  createAffiliate,
  fetchAffiliate,
  fetchAffiliateReport,
  fetchAffiliates,
  fetchAffiliateSettings,
  fetchAllAffiliateCommissions,
  updateAffiliate,
  updateAffiliateSettings,
} from "@/lib/pms/api/affiliates-api";
import SectionHeading from "@/components/pms/SectionHeading";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// Affiliates (owner, 2026-12-02; backend phase-110, docs/AFFILIATES-PLAN.md):
// travel agents, influencers, companies and partner websites with a code and
// a link to each hotel site. A booking made with the code earns them a
// commission on the room nights paid (breakfast left out); the branch's
// accountant approves and pays it on the Accounting page. Every change here
// is a dialog: fill it in, review it in words, then confirm.

const errorText = (err) => (err instanceof PmsApiError ? err.message : "Could not reach the server. Check your connection and try again.");
const n = (v) => Number(v || 0).toLocaleString("en-NG");

export const AFFILIATE_TYPES = [
  ["travel_agent", "Travel agent"],
  ["influencer", "Influencer"],
  ["company", "Company"],
  ["partner_site", "Partner website"],
];
const typeLabel = (t) => AFFILIATE_TYPES.find(([k]) => k === t)?.[1] || t;

export const commissionText = (type, value) => (type === "fixed" ? `${money(value)} per room-night` : `${Number(value)}% of the room nights paid`);
export const discountText = (pct, cap) =>
  Number(pct) > 0 ? `${Number(pct)}% off the room${Number(cap) > 0 ? `, up to ${money(cap)} a night` : ""}` : "None";

export const STATUS_LABELS = { pending: "Pending", approved: "Approved", paid: "Paid", void: "Void" };
const STATUS_TONES = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-blue-100 text-blue-800",
  paid: "bg-green-100 text-green-800",
  void: "bg-gray-200 text-gray-700",
};
export function StatusBadge({ status }) {
  return <span className={`text-sm font-bold uppercase px-2.5 py-1 rounded-full whitespace-nowrap ${STATUS_TONES[status] || STATUS_TONES.void}`}>{STATUS_LABELS[status] || status}</span>;
}

/** A CSV download (it opens in Excel). */
export function downloadCsv(filename, header, rows) {
  const quote = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [header, ...rows].map((l) => l.map(quote).join(","));
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * A code made from the affiliate's name (owner, 2026-12-03): up to 8 of its
 * letters and digits, then 3 random digits - "Tomi Travels" -> TOMITRAV482.
 * No name yet: AFF and 5 digits. Always 4 to 20 capitals and digits, as the
 * server requires; the server still refuses one another affiliate has.
 */
export function makeCode(name, random = Math.random) {
  const stem = String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  const digits = (count) => Array.from({ length: count }, () => Math.floor(random() * 10)).join("");
  return stem.length >= 2 ? `${stem}${digits(3)}` : `AFF${digits(5)}`;
}

// ----------------------------------------------------------- an affiliate

const EMPTY = {
  name: "",
  type: "travel_agent",
  code: "",
  phone: "",
  email: "",
  bank_name: "",
  account_number: "",
  account_name: "",
  is_active: true,
  starts_on: "",
  ends_on: "",
  all_branches: true,
  branch_ids: [],
  commission_type: "percent",
  commission_value: "",
  discount_percent: "",
  discount_cap: "",
  notes: "",
};

function AffiliateDialog({ affiliate, settings, branches, onClose, onSaved }) {
  const isNew = !affiliate;
  const [form, setForm] = useState(() =>
    isNew
      ? { ...EMPTY, commission_type: settings.default_commission_type, commission_value: String(settings.default_commission_value) }
      : {
          ...EMPTY,
          ...affiliate,
          phone: affiliate.phone || "",
          email: affiliate.email || "",
          bank_name: affiliate.bank_name || "",
          account_number: "",
          account_name: affiliate.account_name || "",
          starts_on: affiliate.starts_on ? String(affiliate.starts_on).slice(0, 10) : "",
          ends_on: affiliate.ends_on ? String(affiliate.ends_on).slice(0, 10) : "",
          commission_value: String(affiliate.commission_value),
          discount_percent: affiliate.discount_percent ? String(affiliate.discount_percent) : "",
          discount_cap: affiliate.discount_cap ? String(affiliate.discount_cap) : "",
          notes: affiliate.notes || "",
        },
  );
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const code = form.code.trim().toUpperCase();
  const branchNames = (ids) => ids.map((id) => branches.find((b) => Number(b.id) === Number(id))?.name || `Branch ${id}`).join(", ");

  const payload = () => ({
    name: form.name.trim(),
    type: form.type,
    code,
    phone: form.phone.trim() || null,
    email: form.email.trim() || null,
    bank_name: form.bank_name.trim() || null,
    // Left blank on an edit: the stored number stays (it is never shown in full).
    ...(isNew || form.account_number.trim() ? { account_number: form.account_number.trim() || null } : {}),
    account_name: form.account_name.trim() || null,
    is_active: Boolean(form.is_active),
    starts_on: form.starts_on || null,
    ends_on: form.ends_on || null,
    all_branches: Boolean(form.all_branches),
    branch_ids: form.all_branches ? [] : form.branch_ids.map(Number),
    commission_type: form.commission_type,
    commission_value: Number(form.commission_value),
    discount_percent: Number(form.discount_percent) > 0 ? Number(form.discount_percent) : null,
    discount_cap: Number(form.discount_percent) > 0 && Number(form.discount_cap) > 0 ? Number(form.discount_cap) : null,
    notes: form.notes.trim() || null,
  });

  const review = (e) => {
    e.preventDefault();
    const p = payload();
    let problem = null;
    if (p.name.length < 2) problem = "Type the affiliate's name.";
    else if (!/^[A-Z0-9]{4,20}$/.test(p.code)) problem = "A code is 4 to 20 letters and digits, with no spaces.";
    else if (form.account_number.trim() && !/^\d{10}$/.test(form.account_number.trim())) problem = "An account number is 10 digits.";
    else if (!(p.commission_value >= 0) || form.commission_value === "") problem = "Type the commission.";
    else if (p.commission_type === "percent" && p.commission_value > 100) problem = "A percent commission can be at most 100%.";
    else if (p.discount_percent && p.discount_percent > settings.max_discount_percent) problem = `A code may take at most ${settings.max_discount_percent}% off (Settings).`;
    else if (p.starts_on && p.ends_on && p.ends_on < p.starts_on) problem = "The end date is before the start date.";
    else if (!p.all_branches && !p.branch_ids.length) problem = "Tick at least one branch, or choose Every branch.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      if (isNew) await createAffiliate(payload());
      else await updateAffiliate(affiliate.id, payload());
      onSaved(isNew ? `Added ${payload().name}, code ${code}.` : `Saved ${payload().name}.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const p = payload();
  const details = [
    `${typeLabel(p.type)}, code ${p.code}${p.is_active ? "" : " (paused)"}.`,
    `Commission: ${commissionText(p.commission_type, p.commission_value)}.`,
    `Guest discount: ${settings.discounts_enabled ? discountText(p.discount_percent, p.discount_cap) : `${discountText(p.discount_percent, p.discount_cap)} (codes give no discounts while Settings say so)`}.`,
    `Works at: ${p.all_branches ? "every branch" : branchNames(p.branch_ids)}${p.starts_on || p.ends_on ? `, ${p.starts_on ? `from ${formatDate(p.starts_on)}` : ""}${p.ends_on ? ` until ${formatDate(p.ends_on)}` : ""}` : ""}.`,
    p.bank_name || p.account_name ? `Paid to: ${[p.bank_name, p.account_name, form.account_number.trim() ? `account ending ${form.account_number.trim().slice(-4)}` : affiliate?.account_last4 ? `account ending ${affiliate.account_last4}` : null].filter(Boolean).join(", ")}.` : "No bank details yet.",
  ];

  const input = (k, label, tip, extra = {}) => (
    <div className="flex flex-col gap-2 min-w-0">
      <label htmlFor={`aff-${k}`} className={field.label}>
        {label}
        <Tip id={tip} />
      </label>
      <input id={`aff-${k}`} value={form[k]} onChange={set(k)} className={field.input} {...extra} />
    </div>
  );

  return (
    <Modal title={isNew ? "Add Affiliate" : `Edit Affiliate — ${affiliate.name}`} onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" ? (
        <ConfirmPanel
          question={isNew ? `Add ${p.name}?` : `Save ${p.name}?`}
          details={[...details, "Bookings already made keep their price and their commission terms."]}
          confirmLabel={isNew ? "Yes, add the affiliate" : "Yes, save"}
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-6">
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {input("name", "Name", "affiliates.name", { maxLength: 120, placeholder: "e.g. Tomi Travels" })}
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="aff-type" className={field.label}>Type<Tip id="affiliates.type" /></label>
              <Select id="aff-type" value={form.type} onChange={set("type")} className={`${field.select} w-full`}>
                {AFFILIATE_TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </Select>
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="aff-code" className={field.label}>
                Code
                <Tip id="affiliates.code" />
              </label>
              <div className="flex gap-2 min-w-0">
                <input
                  id="aff-code"
                  value={form.code}
                  onChange={set("code")}
                  maxLength={20}
                  placeholder="e.g. TOMI10"
                  className={`${field.input} uppercase min-w-0 flex-1`}
                  disabled={!isNew && affiliate.bookings > 0}
                />
                {/* Makes one from the name (owner, 2026-12-03); the server
                    still refuses a code another affiliate has. */}
                {(isNew || !(affiliate.bookings > 0)) && (
                  <button type="button" className={`${btn.rowSecondary} shrink-0`} onClick={() => setForm({ ...form, code: makeCode(form.name) })}>
                    Generate
                  </button>
                )}
              </div>
            </div>
            {input("phone", "Phone", "affiliates.phone", { type: "tel", maxLength: 30 })}
            {input("email", "Email", "affiliates.email", { type: "email", maxLength: 200 })}
          </div>
          {!isNew && affiliate.bookings > 0 && <p className={`${field.hint} -mt-3`}>The code is on bookings already, so it can&apos;t change. Pause this affiliate and add a new one for a new code.</p>}

          <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <legend className={`${field.label} mb-3`}>Commission and discount<Tip id="affiliates.terms" /></legend>
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="aff-commission_type" className={field.label}>Commission is<Tip id="affiliates.commissionType" /></label>
              <Select id="aff-commission_type" value={form.commission_type} onChange={set("commission_type")} className={`${field.select} w-full`}>
                <option value="percent">A % of the room nights paid</option>
                <option value="fixed">A fixed ₦ per room-night paid</option>
              </Select>
            </div>
            {input("commission_value", form.commission_type === "fixed" ? "₦ per room-night" : "Percent (%)", "affiliates.commissionValue", { type: "number", min: "0", step: "0.01", inputMode: "decimal" })}
            {input("discount_percent", "Guest discount (%)", "affiliates.discountPercent", { type: "number", min: "0", max: String(settings.max_discount_percent), step: "0.01", placeholder: "None" })}
            {input("discount_cap", "Discount cap (₦ a night)", "affiliates.discountCap", { type: "number", min: "0", step: "1", placeholder: "No cap", disabled: !(Number(form.discount_percent) > 0) })}
          </fieldset>

          <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <legend className={`${field.label} mb-3`}>Bank details for payouts<Tip id="affiliates.bank" /></legend>
            {input("bank_name", "Bank", "affiliates.bankName", { maxLength: 80 })}
            {input("account_number", "Account number", "affiliates.accountNumber", {
              inputMode: "numeric",
              maxLength: 10,
              placeholder: !isNew && affiliate.account_last4 ? `Ends ${affiliate.account_last4} - blank keeps it` : "10 digits",
            })}
            {input("account_name", "Account name", "affiliates.accountName", { maxLength: 120 })}
          </fieldset>

          <div className="grid grid-cols-2 gap-5">
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="aff-starts_on" className={field.label}>Starts<Tip id="affiliates.startsOn" /></label>
              <DateInput id="aff-starts_on" value={form.starts_on} onChange={set("starts_on")} />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="aff-ends_on" className={field.label}>Ends<Tip id="affiliates.endsOn" /></label>
              <DateInput id="aff-ends_on" value={form.ends_on} min={form.starts_on || undefined} onChange={set("ends_on")} />
            </div>
          </div>

          <fieldset className="flex flex-col gap-3">
            <legend className={`${field.label} mb-2`}>Where the code works<Tip id="affiliates.branches" /></legend>
            <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
              <input type="radio" name="aff-branches" checked={form.all_branches} onChange={() => setForm({ ...form, all_branches: true })} className="w-5 h-5 cursor-pointer" />
              Every branch
            </label>
            <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
              <input type="radio" name="aff-branches" checked={!form.all_branches} onChange={() => setForm({ ...form, all_branches: false })} className="w-5 h-5 cursor-pointer" />
              Only these branches
            </label>
            {!form.all_branches && <BranchTicks id="aff-branch" branches={branches} value={form.branch_ids} onChange={(ids) => setForm({ ...form, branch_ids: ids })} tip="affiliates.branches" />}
          </fieldset>

          <div className="flex flex-col gap-2">
            <label htmlFor="aff-notes" className={field.label}>Notes<Tip id="affiliates.notes" /></label>
            <textarea id="aff-notes" maxLength={2000} rows={3} value={form.notes} onChange={set("notes")} className={field.textarea} />
          </div>
          <label className="flex items-center gap-3 text-xl font-semibold cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.is_active)} onChange={set("is_active")} className="w-5 h-5 cursor-pointer" />
            The code works (untick to pause it)
            <Tip id="affiliates.active" />
          </label>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={btn.rowSecondary}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function AffiliateDetail({ id, onClose, onEdit }) {
  const [a, setA] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetchAffiliate(id).then(setA).catch((err) => setError(errorText(err)));
  }, [id]);

  return (
    <Modal title={a ? `Affiliate — ${a.name}` : "Affiliate"} onClose={onClose} size="lg" loading={!a && !error}>
      {error && <p className={field.error} role="alert">{error}</p>}
      {a && (
        <div className="flex flex-col gap-8">
          <dl className="grid grid-cols-1 sm:grid-cols-[14rem_1fr] gap-x-6 gap-y-3 text-xl">
            <dt className="font-semibold text-(--text-color)/68">Code</dt>
            <dd className="font-bold">{a.code}{!a.is_active && <span className="ml-3 text-sm font-bold uppercase px-2.5 py-1 rounded-full bg-gray-200 text-gray-700">Paused</span>}</dd>
            <dt className="font-semibold text-(--text-color)/68">Type</dt>
            <dd>{a.type_label}</dd>
            <dt className="font-semibold text-(--text-color)/68">Commission</dt>
            <dd>{commissionText(a.commission_type, a.commission_value)}</dd>
            <dt className="font-semibold text-(--text-color)/68">Guest discount</dt>
            <dd>{discountText(a.discount_percent, a.discount_cap)}</dd>
            <dt className="font-semibold text-(--text-color)/68">Works at</dt>
            <dd>{a.all_branches ? "Every branch" : a.branch_names.join(", ")}{a.starts_on ? `, from ${formatDate(a.starts_on)}` : ""}{a.ends_on ? ` until ${formatDate(a.ends_on)}` : ""}</dd>
            <dt className="font-semibold text-(--text-color)/68">Phone</dt>
            <dd>{a.phone || "—"}</dd>
            <dt className="font-semibold text-(--text-color)/68">Email</dt>
            <dd>{a.email || "—"}</dd>
            <dt className="font-semibold text-(--text-color)/68">Paid to</dt>
            <dd>{[a.bank_name, a.account_name, a.account_last4 ? `account ending ${a.account_last4}` : null].filter(Boolean).join(", ") || "No bank details yet"}</dd>
            {a.notes && (
              <>
                <dt className="font-semibold text-(--text-color)/68">Notes</dt>
                <dd className="whitespace-pre-wrap">{a.notes}</dd>
              </>
            )}
          </dl>
          <button type="button" className={`${btn.primary} self-start`} onClick={() => onEdit(a)}>Edit</button>

          <section className="flex flex-col gap-3">
            <h3 className="text-2xl font-bold">Links<Tip id="affiliates.links" /></h3>
            <p className={page.sectionIntro}>A guest who opens one of these has the code remembered on that site, and typed into the booking form for them.</p>
            <ul className="flex flex-col gap-2">
              {a.links.map((l) => (
                <li key={l.url} className="flex flex-wrap items-center justify-between gap-3 border-b border-(--text-color)/10 pb-2">
                  <span className="min-w-0">
                    <span className="block font-semibold">{l.site}</span>
                    <span className="block text-lg break-all text-(--text-color)/68">{l.url}</span>
                  </span>
                  <CopyButton text={l.url} />
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="text-2xl font-bold">Commissions<Tip id="affiliates.detailCommissions" /></h3>
            <div className={table.card}>
              <TableScroll>
                <table className={table.el}>
                  <thead>
                    <tr className={table.headRow}>
                      <th className={table.th}>Stay</th>
                      <th className={table.th}>Branch</th>
                      <th className={table.th}>Commission</th>
                      <th className={table.th}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.commissions.length === 0 ? (
                      <tr><td colSpan={4} className={table.empty}>No stays checked out with this code yet.</td></tr>
                    ) : (
                      a.commissions.map((c) => (
                        <tr key={c.id} className={table.row}>
                          <td className={table.td}>
                            <span className="font-semibold">{c.guest_name}</span>
                            <span className="block text-lg text-(--text-color)/68">{c.booking_reference} · {formatDate(c.check_in)} to {formatDate(c.check_out)}</span>
                          </td>
                          <td className={table.td}>{c.branch}</td>
                          <td className={table.td}>{money(c.approved_amount ?? c.amount)}{c.self_referral && <span className="block text-lg text-(--text-color)/68">Booked by the affiliate themselves</span>}</td>
                          <td className={table.td}><StatusBadge status={c.status} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableScroll>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="text-2xl font-bold">Payouts<Tip id="affiliates.detailPayouts" /></h3>
            <div className={table.card}>
              <TableScroll>
                <table className={table.el}>
                  <thead>
                    <tr className={table.headRow}>
                      <th className={table.th}>Paid On</th>
                      <th className={table.th}>Branch</th>
                      <th className={table.th}>Amount</th>
                      <th className={table.th}>Bank Reference</th>
                      <th className={table.th}>Recorded By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.payouts.length === 0 ? (
                      <tr><td colSpan={5} className={table.empty}>Nothing paid yet.</td></tr>
                    ) : (
                      a.payouts.map((p) => (
                        <tr key={p.id} className={`${table.row} ${p.undone_at ? "opacity-60" : ""}`}>
                          <td className={table.td}>{formatDate(p.paid_on)}{p.undone_at && <span className="block text-lg">Undone</span>}</td>
                          <td className={table.td}>{p.branch}</td>
                          <td className={`${table.td} font-semibold`}>{money(p.amount)}</td>
                          <td className={table.td}>{p.bank_reference}</td>
                          <td className={table.td}>{p.recorded_by || "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableScroll>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

function AffiliatesList({ settings, branches, onNotice }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [dialog, setDialog] = useDraft("dialog:AffiliatesSection:AffiliatesList", null);

  const load = useCallback(() => {
    fetchAffiliates()
      .then((d) => {
        setRows(d);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);

  const saved = (message) => {
    setDialog(null);
    onNotice(message);
    load();
  };

  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!rows) return <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>;

  const csv = () =>
    downloadCsv(
      `affiliates_${todayISO()}.csv`,
      ["Name", "Type", "Code", "Status", "Commission", "Guest discount", "Works at", "Bookings", "Pending", "Approved (owed)", "Paid"],
      rows.map((a) => [a.name, a.type_label, a.code, a.is_active ? "Active" : "Paused", commissionText(a.commission_type, a.commission_value), discountText(a.discount_percent, a.discount_cap), a.all_branches ? "Every branch" : a.branch_names.join("; "), a.bookings, a.pending, a.approved, a.paid]),
    );

  // Never null while drawing (null = no dialog open): the React Compiler
  // reads a dialog's fields before checking one is open, which crashed
  // the Campaigns tab (2026-12-03), even with ?. in the source.
  const openDialog = dialog || {};
  return (
    <div className="w-full flex flex-col gap-6">
      <TableCard
        report="Affiliates"
        heading={
          <div className="flex flex-wrap items-center gap-4">
            <h2 className={page.sectionTitle}>Affiliates<Tip id="affiliates.list" /></h2>
            <button type="button" className={btn.primary} onClick={() => setDialog({ kind: "edit", affiliate: null })}>+ Add Affiliate</button>
          </div>
        }
        actions={[{ label: "Download CSV", onClick: csv }]}
      >
        <table className={table.el}>
          <thead>
            <tr className={table.headRow}>
              <th className={`${table.th} ${table.stickyTh}`}>Affiliate<Tip id="affiliates.col.name" /></th>
              <th className={table.th}>Code<Tip id="affiliates.col.code" /></th>
              <th className={table.th}>Commission<Tip id="affiliates.col.commission" /></th>
              <th className={table.th}>Guest Discount<Tip id="affiliates.col.discount" /></th>
              <th className={table.th}>Bookings<Tip id="affiliates.col.bookings" /></th>
              <th className={table.th}>Pending<Tip id="affiliates.col.pending" /></th>
              <th className={table.th}>Owed<Tip id="affiliates.col.owed" /></th>
              <th className={table.th}>Paid<Tip id="affiliates.col.paid" /></th>
              <th className={table.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={9} className={table.empty}>No affiliates yet. Add one to give them a code and links.</td></tr>
            ) : (
              rows.map((a) => (
                <tr key={a.id} className={table.row}>
                  <td className={`${table.td} ${table.stickyTd}`}>
                    <span className="font-semibold">{a.name}</span>
                    <span className="block text-lg text-(--text-color)/68">{a.type_label}{a.all_branches ? "" : ` · ${a.branch_names.join(", ")}`}</span>
                  </td>
                  <td className={`${table.td} font-bold`}>{a.code}{!a.is_active && <span className="ml-2 text-sm font-bold uppercase px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">Paused</span>}</td>
                  <td className={table.td}>{commissionText(a.commission_type, a.commission_value)}</td>
                  <td className={table.td}>{discountText(a.discount_percent, a.discount_cap)}</td>
                  <td className={table.td}>{n(a.bookings)}</td>
                  <td className={table.td}>{money(a.pending)}</td>
                  <td className={`${table.td} font-semibold`}>{money(a.approved)}</td>
                  <td className={table.td}>{money(a.paid)}</td>
                  <td className={table.td}>
                    <div className={table.actions}>
                      <button type="button" className={btn.rowPrimary} onClick={() => setDialog({ kind: "view", id: a.id })}>View</button>
                      <button type="button" className={btn.rowSecondary} onClick={() => setDialog({ kind: "edit", affiliate: a })}>Edit</button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableCard>
      {openDialog.kind === "view" && <AffiliateDetail id={openDialog.id} onClose={() => setDialog(null)} onEdit={(a) => setDialog({ kind: "edit", affiliate: { ...a, bookings: rows.find((r) => r.id === a.id)?.bookings || 0 } })} />}
      {openDialog.kind === "edit" && <AffiliateDialog affiliate={openDialog.affiliate} settings={settings} branches={branches} onClose={() => setDialog(null)} onSaved={saved} />}
    </div>
  );
}

// ------------------------------------------------------------------ report

function ReportView() {
  const [from, setFrom] = useDraft("filters:affiliates:report:from", () => addDaysISO(todayISO(), -29));
  const [to, setTo] = useDraft("filters:affiliates:report:to", () => todayISO());
  // The last 30 days on opening; then whatever Generate is pressed for.
  const [applied, setApplied] = useDraft("filters:affiliates:report:applied", () => ({ from: addDaysISO(todayISO(), -29), to: todayISO() }));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchAffiliateReport(applied)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((err) => !cancelled && setError(errorText(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [applied]);
  const load = () => {
    setLoading(true);
    setApplied({ from, to });
  };

  const s = data?.summary;
  const csv = () =>
    downloadCsv(
      `affiliates_report_${data.from}_to_${data.to}.csv`,
      ["Affiliate", "Code", "Link visits", "Bookings", "Bookings to visits %", "Stays checked out", "Room nights paid", "Room revenue paid", "Pending", "Approved", "Paid"],
      data.rows.map((r) => [r.name, r.code, r.visits, r.bookings, r.conversion ?? "", r.stays, r.room_nights, r.revenue, r.pending, r.approved, r.paid]),
    );

  return (
    <div className="w-full flex flex-col gap-6">
      <SectionHeading title="Report" tip="affiliates.report.heading" />
      <FilterBar actions={<GenerateButton onClick={load} loading={loading} />}>
        <DateRangeFields idPrefix="aff-report" from={from} to={to} onFrom={setFrom} onTo={setTo} max={todayISO()} fromTip="affiliates.report.from" toTip="affiliates.report.to" />
      </FilterBar>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {data && (
        <ReportScope name="Affiliates Report" from={data.from} to={data.to}>
          <StatRow>
            <StatTile label="Link Visits" tip="affiliates.report.visits" value={n(s.visits)} sub={s.conversion == null ? "No visits counted" : `${s.conversion}% became bookings`} />
            <StatTile label="Bookings" tip="affiliates.report.bookings" value={n(s.bookings)} sub={`${n(s.stays)} stays checked out, ${n(s.room_nights)} room nights paid`} />
            <StatTile label="Room Revenue Paid" tip="affiliates.report.revenue" value={money(s.revenue)} sub={`Commission: ${money(s.pending)} pending, ${money(s.approved)} approved, ${money(s.paid)} paid`} />
          </StatRow>
          <TableCard report="Affiliates Report" heading={<h2 className={page.sectionTitle}>By Affiliate<Tip id="affiliates.report.table" /></h2>} actions={[{ label: "Download CSV", onClick: csv }]}>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Affiliate</th>
                  <th className={table.th}>Visits<Tip id="affiliates.report.col.visits" /></th>
                  <th className={table.th}>Bookings<Tip id="affiliates.report.col.bookings" /></th>
                  <th className={table.th}>Bookings to Visits<Tip id="affiliates.report.col.conversion" /></th>
                  <th className={table.th}>Room Nights Paid<Tip id="affiliates.report.col.nights" /></th>
                  <th className={table.th}>Room Revenue Paid<Tip id="affiliates.report.col.revenue" /></th>
                  <th className={table.th}>Pending<Tip id="affiliates.col.pending" /></th>
                  <th className={table.th}>Approved<Tip id="affiliates.col.owed" /></th>
                  <th className={table.th}>Paid<Tip id="affiliates.col.paid" /></th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 ? (
                  <tr><td colSpan={9} className={table.empty}>No affiliates yet.</td></tr>
                ) : (
                  data.rows.map((r) => (
                    <tr key={r.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd}`}><span className="font-semibold">{r.name}</span><span className="block text-lg text-(--text-color)/68">{r.code}</span></td>
                      <td className={table.td}>{n(r.visits)}</td>
                      <td className={table.td}>{n(r.bookings)}</td>
                      <td className={table.td}>{r.conversion == null ? "—" : `${r.conversion}%`}</td>
                      <td className={table.td}>{n(r.room_nights)}</td>
                      <td className={table.td}>{money(r.revenue)}</td>
                      <td className={table.td}>{money(r.pending)}</td>
                      <td className={table.td}>{money(r.approved)}</td>
                      <td className={table.td}>{money(r.paid)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableCard>
        </ReportScope>
      )}
    </div>
  );
}

// ------------------------------------------------------------- commissions

function CommissionsView() {
  const [status, setStatus] = useDraft("filters:affiliates:commissions:status", "");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchAllAffiliateCommissions(status || undefined)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [status]);

  return (
    <div className="w-full flex flex-col gap-6">
      <SectionHeading title="Commissions" tip="affiliates.commissions.heading">
        Every branch&apos;s commissions, to read. Each branch&apos;s accountant approves them and records the payouts on the Accounting page.
      </SectionHeading>
      <FilterBar>
        <FilterField label="Status" tip="affiliates.commissions.status" htmlFor="aff-status">
          <Select id="aff-status" value={status} onChange={(e) => setStatus(e.target.value)} className={filter.select}>
            <option value="">Every status</option>
            {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </FilterField>
      </FilterBar>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!data && !error && <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>}
      {data && (
        <TableCard report="Affiliate Commissions">
          <table className={table.el}>
            <thead>
              <tr className={table.headRow}>
                <th className={`${table.th} ${table.stickyTh}`}>Stay</th>
                <th className={table.th}>Branch</th>
                <th className={table.th}>Affiliate</th>
                <th className={table.th}>Room Revenue Paid<Tip id="affiliates.report.col.revenue" /></th>
                <th className={table.th}>Commission</th>
                <th className={table.th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.commissions.length === 0 ? (
                <tr><td colSpan={6} className={table.empty}>No commissions{status ? ` ${STATUS_LABELS[status].toLowerCase()}` : ""} yet.</td></tr>
              ) : (
                data.commissions.map((c) => (
                  <tr key={c.id} className={table.row}>
                    <td className={`${table.td} ${table.stickyTd}`}><span className="font-semibold">{c.guest_name}</span><span className="block text-lg text-(--text-color)/68">{c.booking_reference} · checked out {formatDate(c.actual_check_out)}</span></td>
                    <td className={table.td}>{c.branch}</td>
                    <td className={table.td}>{c.affiliate_name}<span className="block text-lg text-(--text-color)/68">{c.affiliate_code}</span></td>
                    <td className={table.td}>{money(c.base)}</td>
                    <td className={`${table.td} font-semibold`}>{money(c.approved_amount ?? c.amount)}</td>
                    <td className={table.td}><StatusBadge status={c.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableCard>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- settings

const SETTING_ROWS = [
  ["enabled", "Affiliates", (v) => (v ? "On" : "Off: every code is refused and no commission is worked out")],
  ["default_commission", "New affiliates start at", (_v, s) => commissionText(s.default_commission_type, s.default_commission_value)],
  ["link_days", "A link is remembered for", (v) => `${v} day${Number(v) === 1 ? "" : "s"}`],
  ["discounts_enabled", "Guest discounts", (v) => (v ? "Codes may give a discount" : "Off: codes give no discounts")],
  ["max_discount_percent", "Most a code may take off", (v) => `${v}% of the room price`],
];

function AffiliateSettingsDialog({ settings, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...settings, default_commission_value: String(settings.default_commission_value), link_days: String(settings.link_days), max_discount_percent: String(settings.max_discount_percent) }));
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const payload = () => ({
    enabled: Boolean(form.enabled),
    default_commission_type: form.default_commission_type,
    default_commission_value: Number(form.default_commission_value),
    link_days: Math.trunc(Number(form.link_days)),
    discounts_enabled: Boolean(form.discounts_enabled),
    max_discount_percent: Math.trunc(Number(form.max_discount_percent)),
  });
  const changes = () => {
    const next = payload();
    const keys = ["enabled", "default_commission_type", "default_commission_value", "link_days", "discounts_enabled", "max_discount_percent"];
    const changed = keys.filter((k) => JSON.stringify(settings[k]) !== JSON.stringify(next[k]));
    return SETTING_ROWS.filter(([k]) => changed.includes(k) || (k === "default_commission" && changed.some((c) => c.startsWith("default_commission"))))
      .map(([k, label, show]) => `${label}: ${show(next[k], next)}`);
  };
  const review = (e) => {
    e.preventDefault();
    const p = payload();
    let problem = null;
    if (!(p.default_commission_value >= 0) || form.default_commission_value === "") problem = "Type the commission new affiliates start at.";
    else if (p.default_commission_type === "percent" && p.default_commission_value > 100) problem = "A percent commission can be at most 100%.";
    else if (!(p.link_days >= 1 && p.link_days <= 365)) problem = "A link is remembered for 1 to 365 days.";
    else if (!(p.max_discount_percent >= 0 && p.max_discount_percent <= 100)) problem = "The most a code may take off is 0 to 100%.";
    else if (!changes().length) problem = "Nothing has changed.";
    setError(problem);
    if (!problem) setStep("confirm");
  };
  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await updateAffiliateSettings(payload());
      onSaved("The Affiliates settings were saved.");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Affiliates Settings" onClose={busy ? undefined : onClose} size="lg">
      {step === "confirm" ? (
        <ConfirmPanel
          question="Save these Affiliates settings?"
          details={[...changes(), "Bookings already made keep their price; affiliates already added keep their own commission."]}
          confirmLabel="Yes, save the settings"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-6">
          {error && <p className={field.error} role="alert">{error}</p>}
          <label className="flex items-center gap-3 text-xl font-semibold cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.enabled)} onChange={set("enabled")} className="w-5 h-5 cursor-pointer" />
            Affiliates are on
            <Tip id="affiliates.settings.enabled" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="aff-set-type" className={field.label}>New affiliates&apos; commission<Tip id="affiliates.settings.defaultType" /></label>
              <Select id="aff-set-type" value={form.default_commission_type} onChange={set("default_commission_type")} className={`${field.select} w-full`}>
                <option value="percent">A % of the room nights paid</option>
                <option value="fixed">A fixed ₦ per room-night paid</option>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="aff-set-value" className={field.label}>{form.default_commission_type === "fixed" ? "₦ per room-night" : "Percent (%)"}<Tip id="affiliates.settings.defaultValue" /></label>
              <MoneyInput id="aff-set-value" allowDecimal grouped={form.default_commission_type === "fixed"} value={form.default_commission_value} onChange={(default_commission_value) => set("default_commission_value")({ target: { value: default_commission_value } })} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="aff-set-days" className={field.label}>A link is remembered for (days)<Tip id="affiliates.settings.linkDays" /></label>
              <input id="aff-set-days" type="number" min="1" max="365" step="1" value={form.link_days} onChange={set("link_days")} className={field.input} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="aff-set-max" className={field.label}>Most a code may take off (%)<Tip id="affiliates.settings.maxDiscount" /></label>
              <input id="aff-set-max" type="number" min="0" max="100" step="1" value={form.max_discount_percent} onChange={set("max_discount_percent")} className={field.input} />
            </div>
          </div>
          <label className="flex items-center gap-3 text-xl cursor-pointer w-fit">
            <input type="checkbox" checked={Boolean(form.discounts_enabled)} onChange={set("discounts_enabled")} className="w-5 h-5 cursor-pointer" />
            Codes may give guests a discount
            <Tip id="affiliates.settings.discounts" />
          </label>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function SettingsView({ settings, onSaved }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="w-full flex flex-col gap-4">
      <div className="w-full flex flex-wrap items-end justify-between gap-3">
        <h2 className={page.sectionTitle}>Settings<Tip id="affiliates.settings" /></h2>
        <button type="button" className={btn.primary} onClick={() => setOpen(true)}>Edit Settings</button>
      </div>
      <dl className={`${card.surface} w-full grid grid-cols-1 md:grid-cols-[18rem_1fr] gap-x-6 gap-y-3 p-6 text-xl`}>
        {SETTING_ROWS.map(([k, label, show]) => (
          <div key={k} className="contents">
            <dt className="font-semibold text-(--text-color)/68">{label}</dt>
            <dd>{show(settings[k], settings)}</dd>
          </div>
        ))}
      </dl>
      {settings.updated_at && <p className={field.hint}>Last changed {formatDateTime(settings.updated_at)}.</p>}
      {open && (
        <AffiliateSettingsDialog
          settings={settings}
          onClose={() => setOpen(false)}
          onSaved={(m) => {
            setOpen(false);
            onSaved(m);
          }}
        />
      )}
    </section>
  );
}

// ------------------------------------------------------------------ section

export default function AffiliatesSection() {
  const [view, setView] = useState("affiliates");
  const [settings, setSettings] = useState(null);
  const [branches, setBranches] = useState([]);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadSettings = useCallback(() => {
    fetchAffiliateSettings()
      .then((s) => {
        setSettings(s);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(loadSettings, [loadSettings]);
  useEffect(() => {
    fetchBranches().then((b) => setBranches(b || [])).catch(() => {});
  }, []);

  const showNotice = (message) => {
    if (message) setNotice(message);
    loadSettings();
  };

  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!settings) return <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>;

  return (
    <section className="w-full flex flex-col gap-8">
      <Notice message={notice} onDismiss={() => setNotice(null)} />
      <ModuleSwitch
        name="Affiliates"
        tip="affiliates.switch"
        on={Boolean(settings.enabled)}
        onText="Codes work on the hotel sites and at the desk, and stays checked out with one earn their affiliate a commission."
        offText="Every code is refused, the hotel sites hide the code box, and no commission is worked out. Commissions already worked out stay."
        onToggle={(enabled) => updateAffiliateSettings({ enabled })}
        onDone={showNotice}
      />
      <PageTabs
        tabs={[
          { key: "affiliates", label: "Affiliates" },
          { key: "report", label: "Report" },
          { key: "commissions", label: "Commissions" },
          { key: "settings", label: "Settings" },
        ]}
        active={view}
        onChange={setView}
      />
      {view === "affiliates" && <AffiliatesList settings={settings} branches={branches} onNotice={showNotice} />}
      {view === "report" && <ReportView />}
      {view === "commissions" && <CommissionsView />}
      {view === "settings" && <SettingsView settings={settings} onSaved={showNotice} />}
    </section>
  );
}
