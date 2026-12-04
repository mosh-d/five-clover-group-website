"use client";
"use no memo";

// Carried over from the branch PMS's components/shared/PrintReceiptModal.jsx (2026-09-28).
import Modal from "@/components/pms/Modal";
import { btn } from "@/components/pms/ui";
import { getStoredBranch, getStoredStaffUsername } from "@/lib/pms/auth";
import { money } from "@/lib/pms/format";
import { printElement } from "@/lib/pms/print";

const formatDateTime = (d) =>
  new Date(d).toLocaleString("en-US", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

// An order's receipt. Since 2026-12-04 (owner; backend
// docs/PAYMENT-RECEIPTS-PLAN.md) it opens when an order is posted only if
// nothing is left to pay: `note` says why ("Paid by room bill", "Paid from
// the guest's credit", "Complimentary"). Any other order is receipted when
// it is paid (ReceiptModal). `items` is
// [{ description, quantity, line_total }]; `who` is either
// { room_number, guest_name } for a guest folio or { guest_name } (possibly
// null — non-guest orders don't require a name) for a non-guest one. Branch
// and staff name are resolved from the logged-in session, not passed in.
//
// Print prints the receipt alone (printElement): it goes into a hidden frame
// with the page's own styles, so nothing else on the screen is printed.
// Why an order needs nothing more paid as it is posted - its receipt prints
// then - or null when it is to be paid later (and receipted then).
export function orderReceiptNote({ chargedToRoom = false, total = 0, paidInFull = false } = {}) {
  if (chargedToRoom) return "Paid by room bill";
  if (Number(total) <= 0) return "Complimentary";
  if (paidInFull) return "Paid from the guest's credit";
  return null;
}

export default function PrintReceiptModal({ billNo, who, items, serviceCharge, total, note, onClose }) {
  const branch = getStoredBranch();
  const staffName = getStoredStaffUsername();
  const now = new Date();

  return (
    <Modal onClose={onClose} title="Receipt" size="sm" footer={
      <>
        <button onClick={onClose} className={btn.secondary}>Close</button>
        <button onClick={() => printElement(document.getElementById("print-receipt"), `Receipt ${billNo || ""}`.trim())} className={btn.primary}>Print</button>
      </>
    }>
      <div id="print-receipt" className="w-full max-w-[30rem] mx-auto flex flex-col gap-4 text-xl">
        <div className="text-center flex flex-col gap-1 pb-4 border-b border-dashed border-[color:var(--text-color)]/25">
          <p className="text-2xl font-bold text-[color:var(--black)]">{branch?.name || "Receipt"}</p>
          <p className="text-lg text-[color:var(--text-color)]/68">{formatDateTime(now)}</p>
          <p className="text-lg font-mono text-[color:var(--text-color)]/68">Bill No. {billNo}</p>
          {note && <p className="mt-2 text-xl font-bold uppercase tracking-wide text-[color:var(--black)]">{note}</p>}
        </div>

        <div className="flex flex-col gap-1">
          {who?.room_number && (
            <p><span className="text-[color:var(--text-color)]/68">Room</span> {who.room_number}</p>
          )}
          <p><span className="text-[color:var(--text-color)]/68">Guest</span> {who?.guest_name || "Non-guest"}</p>
          {staffName && <p><span className="text-[color:var(--text-color)]/68">Served by</span> {staffName}</p>}
        </div>

        <table className="w-full text-lg border-t border-b border-dashed border-[color:var(--text-color)]/25 py-2">
          <thead>
            <tr className="text-left text-[color:var(--text-color)]/68">
              <th className="py-2 font-semibold">Item</th>
              <th className="py-2 font-semibold text-right">Qty</th>
              <th className="py-2 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i}>
                <td className="py-1.5 capitalize">{item.description}</td>
                <td className="py-1.5 text-right">{item.quantity}</td>
                <td className="py-1.5 text-right">{money(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-col gap-1">
          {Number(serviceCharge) > 0 && (
            <div className="flex justify-between text-[color:var(--text-color)]/76">
              <span>Service Charge</span>
              <span>{money(serviceCharge)}</span>
            </div>
          )}
          <div className="flex justify-between text-2xl font-bold text-[color:var(--black)]">
            <span>Total</span>
            <span>{money(total)}</span>
          </div>
        </div>

        <p className="text-center text-lg text-[color:var(--text-color)]/60 pt-2">Thank you.</p>
      </div>
    </Modal>
  );
}
