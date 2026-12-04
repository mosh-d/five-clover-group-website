"use client";

import { useDraft } from "@/lib/pms/drafts";
import { useCallback, useEffect, useState } from "react";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import Notice from "@/components/pms/Notice";
import DateInput from "@/components/pms/DateInput";
import FilterBar, { FilterField } from "@/components/pms/FilterBar";
import { TableCard } from "@/components/pms/ReportExport";
import { StatTile, StatRow } from "@/components/pms/hq/metrics/parts";
import { STATUS_LABELS, StatusBadge, commissionText, downloadCsv } from "@/components/pms/hq/AffiliatesSection";
import { Tip } from "@/components/pms/Tip";
import { btn, field, filter, page, table } from "@/components/pms/ui";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { todayISO } from "@/lib/pms/dates";
import { PmsApiError } from "@/lib/pms/client";
import { approveCommission, fetchCommission, fetchCommissions, fetchPayouts, recordPayout, undoPayout, voidCommission } from "@/lib/pms/api/affiliates-api";
import Select from "@/components/pms/Select";

// Accounting > Affiliate Commissions (owner, 2026-12-02; backend phase-110):
// the branch accountant checks each commission an affiliate earned on this
// branch's stays, approves it (the amount is then fixed) or voids it with a
// reason, and records the bank transfer that paid it. The PMS records the
// transfer; it never makes it. A commission is not a guest's money: it is on
// no folio and in no folio report.

const errorText = (err) => (err instanceof PmsApiError ? err.message : "Could not reach the server. Check your connection and try again.");
const n = (v) => Number(v || 0).toLocaleString("en-NG");

function CommissionDialog({ id, onClose, onChanged }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("view");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchCommission(id).then(setC).catch((err) => setError(errorText(err)));
  }, [id]);

  const act = async (fn, message) => {
    try {
      setBusy(true);
      setError(null);
      await fn();
      onChanged(message);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const amount = c ? c.approved_amount ?? c.amount : 0;
  return (
    <Modal title={c ? `Commission — ${c.guest_name}` : "Commission"} onClose={busy ? undefined : onClose} size="lg" loading={!c && !error}>
      {error && mode === "view" && <p className={field.error} role="alert">{error}</p>}
      {c && mode === "approve" && (
        <ConfirmPanel
          question={`Approve ${money(c.amount)} for ${c.affiliate_name}?`}
          details={[
            `On ${c.guest_name}'s stay (booking ref ${c.booking_reference}), ${formatDate(c.check_in)} to ${formatDate(c.check_out)}.`,
            "The amount is then fixed. If the bill drops later (a refund), the difference comes off this affiliate's next payout from this branch.",
          ]}
          confirmLabel="Yes, approve"
          busyLabel="Approving..."
          busy={busy}
          error={error}
          onBack={() => setMode("view")}
          onConfirm={() => act(() => approveCommission(c.id), `Approved ${money(c.amount)} for ${c.affiliate_name}.`)}
        />
      )}
      {c && mode === "void" && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 3) setError("Say why this commission is void.");
            else {
              setError(null);
              setMode("void-confirm");
            }
          }}
        >
          {error && <p className={field.error} role="alert">{error}</p>}
          <div className="flex flex-col gap-2">
            <label htmlFor="void-reason" className={field.label}>Why is it void?<Tip id="affiliateCommissions.voidReason" /></label>
            <textarea id="void-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={field.textarea} placeholder="e.g. The guest says the affiliate didn't send them" />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={btn.primary}>Review</button>
            <button type="button" className={btn.secondary} onClick={() => setMode("view")}>Cancel</button>
          </div>
        </form>
      )}
      {c && mode === "void-confirm" && (
        <ConfirmPanel
          question={`Void ${c.affiliate_name}'s commission on ${c.guest_name}'s stay?`}
          details={[`Reason: ${reason.trim()}`, "The affiliate is not paid for this stay."]}
          confirmLabel="Yes, void it"
          busyLabel="Voiding..."
          danger
          busy={busy}
          error={error}
          onBack={() => setMode("void")}
          onConfirm={() => act(() => voidCommission(c.id, reason.trim()), `Voided ${c.affiliate_name}'s commission on ${c.guest_name}'s stay.`)}
        />
      )}
      {c && mode === "view" && (
        <div className="flex flex-col gap-8">
          <dl className="grid grid-cols-1 sm:grid-cols-[16rem_1fr] gap-x-6 gap-y-3 text-xl">
            <dt className="font-semibold text-(--text-color)/68">Status</dt>
            <dd><StatusBadge status={c.status} /></dd>
            <dt className="font-semibold text-(--text-color)/68">Affiliate</dt>
            <dd>{c.affiliate_name} ({c.affiliate_code})</dd>
            <dt className="font-semibold text-(--text-color)/68">Stay</dt>
            <dd>{c.guest_name}, booking ref {c.booking_reference}<span className="block text-lg text-(--text-color)/68">{formatDate(c.check_in)} to {formatDate(c.check_out)}, checked out {formatDateTime(c.actual_check_out)}</span></dd>
            <dt className="font-semibold text-(--text-color)/68">Room nights on the bill</dt>
            <dd>{money(c.room_charges)}<span className="block text-lg text-(--text-color)/68">Breakfast left out; points spent and corrections taken off</span></dd>
            <dt className="font-semibold text-(--text-color)/68">Share of the bill paid</dt>
            <dd>{Math.round(c.paid_share * 1000) / 10}%</dd>
            <dt className="font-semibold text-(--text-color)/68">Room nights paid</dt>
            <dd>{money(c.base)} ({n(c.room_nights)} room-night{Number(c.room_nights) === 1 ? "" : "s"})</dd>
            <dt className="font-semibold text-(--text-color)/68">Terms</dt>
            <dd>{commissionText(c.commission_type, c.commission_value)}</dd>
            <dt className="font-semibold text-(--text-color)/68">Commission</dt>
            <dd className="font-bold">
              {money(amount)}
              {c.self_referral && <span className="block text-lg font-normal text-(--text-color)/68">Booked by the affiliate themselves, so nothing is earned</span>}
              {c.approved_amount != null && c.approved_amount !== c.amount && (
                <span className="block text-lg font-normal text-amber-800">
                  The bill changed after approval: now works out at {money(c.amount)}.{c.clawback > 0 ? ` ${money(c.clawback)} comes off the next payout.` : ""}
                </span>
              )}
            </dd>
            {c.approved_by && (
              <>
                <dt className="font-semibold text-(--text-color)/68">Approved</dt>
                <dd>By {c.approved_by}, {formatDateTime(c.approved_at)}</dd>
              </>
            )}
            {c.status === "void" && (
              <>
                <dt className="font-semibold text-(--text-color)/68">Void</dt>
                <dd>By {c.voided_by || "—"}, {formatDateTime(c.voided_at)}: &ldquo;{c.void_reason}&rdquo;</dd>
              </>
            )}
            <dt className="font-semibold text-(--text-color)/68">Worked out</dt>
            <dd>{formatDateTime(c.calculated_at)}<span className="block text-lg text-(--text-color)/68">Re-worked every morning while pending, as payments come in</span></dd>
          </dl>
          {(c.status === "pending" || c.status === "approved") && (
            <div className="flex flex-wrap gap-3">
              {c.status === "pending" && <button type="button" className={btn.success} onClick={() => setMode("approve")}>Approve</button>}
              <button type="button" className={btn.danger} onClick={() => setMode("void")}>Void</button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function PayoutDialog({ due, onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [ticked, setTicked] = useState([]);
  const [paidOn, setPaidOn] = useState(todayISO());
  const [ref, setRef] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchCommissions("approved")
      .then((d) => {
        const mine = d.commissions.filter((c) => c.affiliate_id === due.affiliate_id && c.branch_id === due.branch_id);
        setRows(mine);
        setTicked(mine.map((c) => c.id));
      })
      .catch((err) => setError(errorText(err)));
  }, [due]);

  const chosen = (rows || []).filter((c) => ticked.includes(c.id));
  const subtotal = chosen.reduce((s, c) => s + Number(c.approved_amount || 0), 0);
  const total = Math.round((subtotal - Number(due.clawback || 0)) * 100) / 100;
  const toggle = (id) => setTicked(ticked.includes(id) ? ticked.filter((t) => t !== id) : [...ticked, id]);

  const review = (e) => {
    e.preventDefault();
    let problem = null;
    if (!chosen.length) problem = "Tick the commissions this transfer paid.";
    else if (!paidOn) problem = "Pick the date the transfer was made.";
    else if (paidOn > todayISO()) problem = "The transfer date can't be in the future.";
    else if (ref.trim().length < 3) problem = "Type the transfer's bank reference.";
    else if (total < 0) problem = "The drops in bills after approval come to more than the commissions ticked. Wait for more approved commissions before paying.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await recordPayout({ affiliate_id: due.affiliate_id, commission_ids: chosen.map((c) => c.id), paid_on: paidOn, bank_reference: ref.trim() });
      onSaved(`Recorded a ${money(total)} transfer to ${due.affiliate_name}.`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={`Record Payout — ${due.affiliate_name}`} onClose={busy ? undefined : onClose} size="lg" loading={!rows && !error}>
      {step === "confirm" ? (
        <ConfirmPanel
          question={`Record a ${money(total)} transfer to ${due.affiliate_name}?`}
          details={[
            `${chosen.length} commission${chosen.length === 1 ? "" : "s"}: ${money(subtotal)}.`,
            ...(Number(due.clawback) > 0 ? [`Less ${money(due.clawback)} for bills that dropped after their commission was approved.`] : []),
            `Paid on ${formatDate(paidOn)}, bank reference ${ref.trim()}.`,
            `To ${[due.bank_name, due.account_name, due.account_last4 ? `account ending ${due.account_last4}` : null].filter(Boolean).join(", ") || "the affiliate"}.`,
            "This records a transfer already made; the PMS moves no money. It can be undone today only.",
          ]}
          confirmLabel="Yes, record it"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-6">
          {error && <p className={field.error} role="alert">{error}</p>}
          <p className={page.sectionIntro}>
            Pay to: {[due.bank_name, due.account_name, due.account_last4 ? `account ending ${due.account_last4}` : null].filter(Boolean).join(", ") || "no bank details yet - Head Office adds them on the affiliate"}.
          </p>
          {rows && (
            <fieldset className="flex flex-col gap-2">
              <legend className={`${field.label} mb-2`}>Commissions this transfer paid<Tip id="affiliateCommissions.payoutRows" /></legend>
              {rows.map((c) => (
                <label key={c.id} className="flex items-start gap-3 text-xl cursor-pointer">
                  <input type="checkbox" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} className="w-5 h-5 mt-1 cursor-pointer" />
                  <span>
                    {money(c.approved_amount)} — {c.guest_name} ({c.booking_reference})
                    <span className="block text-lg text-(--text-color)/68">Checked out {formatDate(c.actual_check_out)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="payout-date" className={field.label}>Transfer date<Tip id="affiliateCommissions.payoutDate" /></label>
              <DateInput id="payout-date" value={paidOn} max={todayISO()} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <label htmlFor="payout-ref" className={field.label}>Bank reference<Tip id="affiliateCommissions.payoutRef" /></label>
              <input id="payout-ref" value={ref} maxLength={80} onChange={(e) => setRef(e.target.value)} className={field.input} />
            </div>
          </div>
          <p className="text-2xl font-bold">
            To pay: {money(total)}
            {Number(due.clawback) > 0 && <span className="block text-lg font-normal text-(--text-color)/68">{money(subtotal)} less {money(due.clawback)} for bills that dropped after approval</span>}
          </p>
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}

function PayoutsSection({ refreshKey, onNotice }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [paying, setPaying] = useDraft("dialog:AffiliateCommissionsTab:PayoutsSection", null);
  const [undoing, setUndoing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchPayouts()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load, refreshKey]);

  const changed = (message) => {
    setPaying(null);
    setUndoing(null);
    setBusy(false);
    onNotice(message);
    load();
  };

  if (error) return <p className={`${field.error} w-full`} role="alert">{error}</p>;
  if (!data) return <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>;

  return (
    <div className="w-full flex flex-col gap-8">
      <TableCard report="Affiliate Payouts Due" heading={<h2 className={page.sectionTitle}>Due to Pay<Tip id="affiliateCommissions.due" /></h2>}>
        <table className={table.el}>
          <thead>
            <tr className={table.headRow}>
              <th className={`${table.th} ${table.stickyTh}`}>Affiliate</th>
              <th className={table.th}>Approved<Tip id="affiliateCommissions.col.approved" /></th>
              <th className={table.th}>Bills Dropped<Tip id="affiliateCommissions.col.clawback" /></th>
              <th className={table.th}>To Pay<Tip id="affiliateCommissions.col.toPay" /></th>
              <th className={table.th}>Pay To<Tip id="affiliateCommissions.col.payTo" /></th>
              <th className={table.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.due.length === 0 ? (
              <tr><td colSpan={6} className={table.empty}>Nothing approved and waiting to be paid.</td></tr>
            ) : (
              data.due.map((d) => (
                <tr key={`${d.affiliate_id}-${d.branch_id}`} className={table.row}>
                  <td className={`${table.td} ${table.stickyTd}`}><span className="font-semibold">{d.affiliate_name}</span><span className="block text-lg text-(--text-color)/68">{d.affiliate_code} · {n(d.commissions)} stay{d.commissions === 1 ? "" : "s"}</span></td>
                  <td className={table.td}>{money(d.approved)}</td>
                  <td className={table.td}>{Number(d.clawback) > 0 ? `-${money(d.clawback)}` : "—"}</td>
                  <td className={`${table.td} font-semibold`}>{money(d.to_pay)}</td>
                  <td className={table.td}>{[d.bank_name, d.account_name, d.account_last4 ? `ending ${d.account_last4}` : null].filter(Boolean).join(", ") || "No bank details yet"}</td>
                  <td className={table.td}><button type="button" className={btn.rowPrimary} onClick={() => setPaying(d)}>Record Payout</button></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableCard>

      <TableCard
        report="Affiliate Payouts"
        heading={<h2 className={page.sectionTitle}>Payouts Recorded<Tip id="affiliateCommissions.payouts" /></h2>}
        actions={[
          {
            label: "Download CSV",
            onClick: () =>
              downloadCsv(
                `affiliate_payouts_${todayISO()}.csv`,
                ["Paid on", "Affiliate", "Code", "Branch", "Amount", "Bank reference", "Commissions", "Recorded by", "Recorded at", "Undone"],
                data.payouts.map((p) => [String(p.paid_on).slice(0, 10), p.affiliate_name, p.affiliate_code, p.branch, p.amount, p.bank_reference, p.commissions, p.recorded_by || "", p.created_at, p.undone_at ? "Yes" : ""]),
              ),
          },
        ]}
      >
        <table className={table.el}>
          <thead>
            <tr className={table.headRow}>
              <th className={table.th}>Paid On</th>
              <th className={table.th}>Affiliate</th>
              <th className={table.th}>Amount</th>
              <th className={table.th}>Bank Reference</th>
              <th className={table.th}>Recorded By</th>
              <th className={table.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.payouts.length === 0 ? (
              <tr><td colSpan={6} className={table.empty}>No payouts recorded yet.</td></tr>
            ) : (
              data.payouts.map((p) => (
                <tr key={p.id} className={`${table.row} ${p.undone_at ? "opacity-60" : ""}`}>
                  <td className={table.td}>{formatDate(p.paid_on)}{p.undone_at && <span className="block text-lg">Undone</span>}</td>
                  <td className={table.td}>{p.affiliate_name}<span className="block text-lg text-(--text-color)/68">{p.commissions} commission{p.commissions === 1 ? "" : "s"}</span></td>
                  <td className={`${table.td} font-semibold`}>{money(p.amount)}</td>
                  <td className={table.td}>{p.bank_reference}</td>
                  <td className={table.td}>{p.recorded_by || "—"}<span className="block text-lg text-(--text-color)/68">{formatDateTime(p.created_at)}</span></td>
                  <td className={table.td}>{p.can_undo ? <button type="button" className={btn.rowDanger} onClick={() => setUndoing(p)}>Undo</button> : "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableCard>

      {paying && <PayoutDialog due={paying} onClose={() => setPaying(null)} onSaved={changed} />}
      {undoing && (
        <Modal title="Undo Payout" onClose={busy ? undefined : () => setUndoing(null)} size="sm">
          <ConfirmPanel
            question={`Undo the ${money(undoing.amount)} transfer to ${undoing.affiliate_name}?`}
            details={[`Bank reference ${undoing.bank_reference}.`, "Its commissions go back to approved and unpaid. Only for a payout recorded by mistake today."]}
            confirmLabel="Yes, undo it"
            busyLabel="Undoing..."
            danger
            busy={busy}
            error={undoing.error}
            backLabel="Cancel"
            onBack={() => setUndoing(null)}
            onConfirm={async () => {
              try {
                setBusy(true);
                await undoPayout(undoing.id);
                changed(`Undid the ${money(undoing.amount)} transfer to ${undoing.affiliate_name}.`);
              } catch (err) {
                setBusy(false);
                setUndoing({ ...undoing, error: errorText(err) });
              }
            }}
          />
        </Modal>
      )}
    </div>
  );
}

export default function AffiliateCommissionsTab() {
  const [status, setStatus] = useDraft("filters:accounting:commissions:status", "pending");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Kept, so leaving the page and coming back lands on it again (owner, 2026-12-02).
  const [open, setOpen] = useDraft("dialog:AffiliateCommissionsTab:AffiliateCommissionsTab", null);
  const [notice, setNotice] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchCommissions(status || undefined)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [status, refreshKey]);

  const changed = (message) => {
    setOpen(null);
    setNotice(message);
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="w-full flex flex-col gap-8">
      <p className={page.sectionIntro}>
        Commission affiliates earned on this branch&apos;s stays: worked out at check-out on the room nights paid (breakfast left out), and again each morning
        while the bill is still being paid. Check each one, approve or void it, then record the bank transfer that paid it.
      </p>
      <Notice message={notice} onDismiss={() => setNotice(null)} />
      {data && (
        <StatRow>
          <StatTile label="Pending" tip="affiliateCommissions.pending" value={money(data.totals.pending)} sub="Waiting for you to check" />
          <StatTile label="Approved, Unpaid" tip="affiliateCommissions.approved" value={money(data.totals.approved)} sub="To pay by bank transfer" />
          <StatTile label="Paid" tip="affiliateCommissions.paid" value={money(data.totals.paid)} sub="Recorded transfers, since the start" />
        </StatRow>
      )}
      <FilterBar>
        <FilterField label="Status" tip="affiliateCommissions.status" htmlFor="commission-status">
          <Select id="commission-status" value={status} onChange={(e) => setStatus(e.target.value)} className={filter.select}>
            <option value="">Every status</option>
            {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </FilterField>
      </FilterBar>
      {error && <p className={`${field.error} w-full`} role="alert">{error}</p>}
      {!data && !error && <div className="w-full flex justify-center py-10"><LoadingSpinner size="lg" /></div>}
      {data && (
        <TableCard
          report="Affiliate Commissions"
          heading={<h2 className={page.sectionTitle}>Commissions<Tip id="affiliateCommissions.list" /></h2>}
          actions={[
            {
              label: "Download CSV",
              onClick: () =>
                downloadCsv(
                  `affiliate_commissions_${status || "all"}_${todayISO()}.csv`,
                  ["Guest", "Booking ref", "Check-in", "Check-out", "Affiliate", "Code", "Room nights paid", "Room revenue paid", "Commission", "Status"],
                  data.commissions.map((c) => [c.guest_name, c.booking_reference, String(c.check_in).slice(0, 10), String(c.check_out).slice(0, 10), c.affiliate_name, c.affiliate_code, c.room_nights, c.base, c.approved_amount ?? c.amount, STATUS_LABELS[c.status]]),
                ),
            },
          ]}
        >
          <table className={table.el}>
            <thead>
              <tr className={table.headRow}>
                <th className={`${table.th} ${table.stickyTh}`}>Stay<Tip id="affiliateCommissions.col.stay" /></th>
                <th className={table.th}>Affiliate<Tip id="affiliateCommissions.col.affiliate" /></th>
                <th className={table.th}>Room Revenue Paid<Tip id="affiliateCommissions.col.revenue" /></th>
                <th className={table.th}>Commission<Tip id="affiliateCommissions.col.commission" /></th>
                <th className={table.th}>Status<Tip id="affiliateCommissions.col.status" /></th>
                <th className={table.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.commissions.length === 0 ? (
                <tr><td colSpan={6} className={table.empty}>No commissions{status ? ` ${STATUS_LABELS[status].toLowerCase()}` : ""}.</td></tr>
              ) : (
                data.commissions.map((c) => (
                  <tr key={c.id} className={table.row}>
                    <td className={`${table.td} ${table.stickyTd}`}><span className="font-semibold">{c.guest_name}</span><span className="block text-lg text-(--text-color)/68">{c.booking_reference} · checked out {formatDate(c.actual_check_out)}</span></td>
                    <td className={table.td}>{c.affiliate_name}<span className="block text-lg text-(--text-color)/68">{c.affiliate_code}</span></td>
                    <td className={table.td}>{money(c.base)}<span className="block text-lg text-(--text-color)/68">{n(c.room_nights)} room-night{Number(c.room_nights) === 1 ? "" : "s"}</span></td>
                    <td className={`${table.td} font-semibold`}>
                      {money(c.approved_amount ?? c.amount)}
                      {c.clawback > 0 && <span className="block text-lg font-normal text-amber-800">Bill dropped: -{money(c.clawback)} next payout</span>}
                    </td>
                    <td className={table.td}><StatusBadge status={c.status} /></td>
                    <td className={table.td}><button type="button" className={btn.rowPrimary} onClick={() => setOpen(c.id)}>View</button></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableCard>
      )}
      <PayoutsSection refreshKey={refreshKey} onNotice={(m) => { setNotice(m); setRefreshKey((k) => k + 1); }} />
      {open && <CommissionDialog id={open} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}
