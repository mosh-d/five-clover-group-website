"use client";
"use no memo";

import { useEffect, useState } from "react";
import Modal from "@/components/pms/Modal";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import CopyIconButton from "@/components/pms/CopyIconButton";
import { btn } from "@/components/pms/ui";
import { Tip } from "@/components/pms/Tip";
import { formatDate, formatDateTime, formatPaymentMethod, money } from "@/lib/pms/format";
import { printElement } from "@/lib/pms/print";
import { fetchDepositReceipt, fetchNonGuestPaymentReceipt, fetchPaymentReceipt } from "@/lib/pms/api/receipts-api";

// The receipt for money taken or paid back (owner, 2026-12-04: "When a
// payment is recorded, a receipt should also be generated with a print
// button"; backend docs/PAYMENT-RECEIPTS-PLAN.md). Shown the moment a
// payment, refund or deposit is recorded, and from any payment line later.
// The server works it out from the records, so a reprint matches the first.
//
// kind: "payment" (a guest folio's payment or refund), "non_guest" (a
// non-guest bill's payment) or "deposit" (`refund` for its refund). `ids`:
// the ids of one action's splits. `notice`: a line under the receipt, not
// printed (e.g. an overpayment kept as a deposit).

const TITLES = {
  payment: "Payment Receipt",
  refund: "Refund Receipt",
  deposit: "Deposit Receipt",
  deposit_refund: "Deposit Refund",
  non_guest_payment: "Payment Receipt",
};
const ACCOUNT_LABELS = { room: "Room", fnb: "F&B", laundry: "Laundry" };

const muted = "text-[color:var(--text-color)]/68";
const rule = "border-dashed border-[color:var(--text-color)]/25";

function Row({ label, children }) {
  return (
    <p className="flex justify-between gap-4">
      <span className={muted}>{label}</span>
      <span className="text-right">{children}</span>
    </p>
  );
}

// The printed sheet itself.
export function ReceiptSheet({ receipt }) {
  const r = receipt;
  const accountLabel = r.account ? ACCOUNT_LABELS[r.account] : null;
  const isRefund = r.kind === "refund" || r.kind === "deposit_refund";
  const owing = r.owing_after;
  return (
    <div id="print-receipt" className="w-full max-w-[30rem] mx-auto flex flex-col gap-4 text-xl text-[color:var(--black)]">
      <div className={`text-center flex flex-col gap-1 pb-4 border-b ${rule}`}>
        <p className="text-2xl font-bold">{r.branch_name || "Receipt"}</p>
        <p className="text-xl font-semibold uppercase tracking-wide">{TITLES[r.kind] || "Receipt"}</p>
        <p className={`text-lg ${muted}`}>{formatDateTime(r.at)}</p>
      </div>

      <div className="flex flex-col gap-1 text-lg">
        <Row label="Guest">{r.guest_name || (r.kind === "non_guest_payment" ? "Non-guest" : "—")}</Row>
        {r.rooms?.length > 0 && <Row label={r.rooms.length > 1 ? "Rooms" : "Room"}>{r.rooms.join(", ")}</Row>}
        {r.booking_reference && <Row label="Booking Ref">{r.booking_reference}</Row>}
        {r.folio_number && <Row label="Folio">{r.folio_number}</Row>}
        {(r.kind === "deposit" || r.kind === "deposit_refund") && (
          <Row label="Stay">{r.check_in ? `${formatDate(`${r.check_in}T12:00:00Z`)} to ${formatDate(`${r.check_out}T12:00:00Z`)}` : "Dates to be set"}</Row>
        )}
        {accountLabel && <Row label={isRefund ? "Refunded From" : "Paying For"}>{accountLabel}</Row>}
        {r.taken_by && <Row label={isRefund ? "Paid Back By" : "Received By"}>{r.taken_by}</Row>}
      </div>

      <table className={`w-full text-lg border-t border-b ${rule}`}>
        <thead>
          <tr className={`text-left ${muted}`}>
            <th className="py-2 font-semibold">Reference</th>
            <th className="py-2 font-semibold">Method</th>
            <th className="py-2 font-semibold text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {r.payments.map((p) => (
            <tr key={p.reference}>
              <td className="py-1.5 font-mono break-all">{p.reference}</td>
              <td className="py-1.5">{formatPaymentMethod(p.method)}</td>
              <td className="py-1.5 text-right whitespace-nowrap">{money(p.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.payments.some((p) => p.receipt_number) && (
        <p className={`text-lg ${muted}`}>Receipt No. {[...new Set(r.payments.map((p) => p.receipt_number).filter(Boolean))].join(", ")}</p>
      )}

      {r.lines?.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className={`text-lg font-semibold ${muted}`}>This Paid For</p>
          <table className={`w-full text-lg border-b ${rule}`}>
            <tbody>
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-1 capitalize">
                    {l.description}
                    {l.status === "part paid" && <span className={`text-base normal-case ${muted}`}> (part paid)</span>}
                  </td>
                  <td className="py-1 text-right">{l.quantity > 1 ? `× ${l.quantity}` : ""}</td>
                  <td className="py-1 text-right whitespace-nowrap">{money(l.paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-2xl font-bold">
          <span>{isRefund ? "Total Paid Back" : "Total Paid"}</span>
          <span>{money(r.total)}</span>
        </div>
        {owing != null && (
          <p className={`flex justify-between text-lg ${muted}`}>
            <span>{owing > 0 ? `Still owed${accountLabel ? ` on ${accountLabel}` : ""}` : owing < 0 ? `Credit left${accountLabel ? ` on ${accountLabel}` : ""}` : "Balance"}</span>
            <span>{owing === 0 ? "Settled" : money(Math.abs(owing))}</span>
          </p>
        )}
      </div>

      <p className={`text-center text-lg ${muted} pt-2`}>Thank you.</p>
    </div>
  );
}

const LOADERS = {
  payment: (ids) => fetchPaymentReceipt(ids),
  non_guest: (ids) => fetchNonGuestPaymentReceipt(ids),
  deposit: (ids, refund) => fetchDepositReceipt(ids, refund),
};

export default function ReceiptModal({ kind = "payment", ids, refund = false, notice = null, onClose }) {
  const key = [kind, refund ? 1 : 0, ...(Array.isArray(ids) ? ids : [ids])].join(":");
  const [state, setState] = useState({ key: null, receipt: null, error: null });

  useEffect(() => {
    let cancelled = false;
    LOADERS[kind](ids, refund)
      .then((receipt) => !cancelled && setState({ key, receipt, error: null }))
      .catch((err) => !cancelled && setState({ key, receipt: null, error: err.response?.data?.message || err.message || "The receipt could not be loaded." }));
    return () => {
      cancelled = true;
    };
    // `key` covers kind, ids and refund.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const ready = state.key === key ? state : { receipt: null, error: null };
  const r = ready.receipt;

  return (
    <Modal
      onClose={onClose}
      title={r ? TITLES[r.kind] || "Receipt" : "Receipt"}
      size="sm"
      footer={
        <>
          <button onClick={onClose} className={btn.secondary}>Done</button>
          <button
            onClick={() => printElement(document.getElementById("print-receipt"), `${TITLES[r?.kind] || "Receipt"} ${r?.payments?.[0]?.reference || ""}`.trim())}
            disabled={!r}
            className={btn.primary}
          >
            Print
          </button>
        </>
      }
    >
      {ready.error ? (
        <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3" role="alert">{ready.error}</p>
      ) : !r ? (
        <div className="flex justify-center py-10"><LoadingSpinner size="lg" /></div>
      ) : (
        <div className="flex flex-col gap-6">
          <ReceiptSheet receipt={r} />
          {notice && <p className="text-blue-700 text-xl bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">{notice}</p>}
          <div className="flex flex-col items-center gap-3 border-t border-(--accent-2) pt-5">
            <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">
              {r.payments.length > 1 ? "References" : "Reference"}
              <Tip id="transactionReceipt.reference" />
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {r.payments.map((p) => (
                <CopyIconButton key={p.reference} value={p.reference} label={r.payments.length > 1 ? `Copy ${p.reference}` : "Copy Reference"} />
              ))}
            </div>
            <p className="text-lg text-[color:var(--text-color)]/60 text-center">Print it for the guest, or have them write the reference down.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
