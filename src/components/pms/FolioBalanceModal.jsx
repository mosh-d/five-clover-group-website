"use client";
"use no memo";

// Carried over from the branch PMS's components/shared/FolioBalanceModal.jsx (2026-09-28).
import Modal from "@/components/pms/Modal";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import StatusBadge from "@/components/pms/StatusBadge";
import PaymentSplitRows from "@/components/pms/PaymentSplitRows";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import { ACCOUNT_LABELS, accountSummary, chargeTypeLabel, chargedToRoom, settlementByAccount } from "@/components/pms/folioCharges";
import { formatDateTime, formatPaymentMethod, money } from "@/lib/pms/format";
import { btn, field } from "@/components/pms/ui";
import { Tip } from "@/components/pms/Tip";

// Compact — a balance summary + payment form, not the full Folio Detail
// experience (no tax/discount, refunds, or closing here; that stays
// Folios-page-only). A modal rather than an inline card: it used to render
// below the guest-folio list, which meant clicking "View / Pay" produced no
// visible feedback above the fold — easy to mistake for the button not
// working at all. Every other "View" action on a folio list in this app
// (Non-Guest Sales, Folios) already opens a modal — this now matches that.
// Shared once Laundry Sales grew its own guest section (2026-09-24): the
// same guest folio, the same balance, the same payment - two copies would
// have been two places for a money-handling panel to drift apart. The state
// it renders still belongs to whichever page opened it; this only draws it.
// `account` ("fnb" or "laundry"): the page's own account (backend
// phase-103). On a folio that settles by account the dialog is about that
// account alone - what it is owed, its lines, and a payment that settles only
// it - plus, on F&B, the orders charged to the room, marked as such. On an
// old-way folio it is the whole bill, as before.
export default function FolioBalanceModal({ meta, folioDetail, loading, error, paymentForm, setPaymentForm, hasValidPaymentSplits, recordingPayment, paymentError, onRecordPayment, onClose, account }) {
  const summary = account ? accountSummary(folioDetail, account) : null;
  const balance = folioDetail ? (summary ? summary.balance : Number(folioDetail.balance)) : 0;
  const isOutstanding = folioDetail && balance > 0;
  const isCredit = folioDetail && balance < 0;
  const charged = summary ? summary.charged : folioDetail?.total_amount;
  const paid = summary ? summary.paid : folioDetail?.total_received ?? folioDetail?.amount_paid;
  // What the money received has settled, charge by charge (display only -
  // see settlementByAccount).
  const chargeSettlement = settlementByAccount(folioDetail);
  const items = (folioDetail?.items || []).filter(
    (i) => !summary || (i.account || "room") === account || (account === "fnb" && chargedToRoom(i)),
  );
  const label = summary ? ACCOUNT_LABELS[account] : null;
  const payments = (folioDetail?.payments || []).filter((p) => !summary || (p.account || "room") === account);

  return (
    <Modal
      onClose={onClose}
      title={folioDetail?.folio_number || "Folio"}
      subtitle={meta.roomNumber ? `Room ${meta.roomNumber} — ${meta.guestName}` : meta.guestName}
      size="lg"
      loading={loading}
    >
      {loading ? (
        <LoadingSpinner size="lg" />
      ) : error ? (
        <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{error}</p>
      ) : folioDetail && (
        <>
          <div className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
            <FolioStat label={label ? `${label} Balance` : "Balance"} tip="folioModal.balance" value={isOutstanding ? money(balance) : isCredit ? `Credit: ${money(Math.abs(balance))}` : "Settled"} tone={isOutstanding ? "danger" : isCredit ? "success" : "default"} />
            <FolioStat label={label ? `${label} Charged` : "Total Charged"} tip="folioModal.charged" value={money(charged)} />
            <FolioStat label={label ? `${label} Paid` : "Total Paid"} tip="folioModal.paid" value={money(paid)} />
          </div>

          {/* The full charge list, same treatment as AdminNonGuestSales'
              Charges section. It was previously the three most recent lines
              only, which hid most of a stay's food and drink and left the
              visible rows unable to account for the Total Charged above. */}
          <div className="flex flex-col gap-3 pt-4 border-t border-(--accent-2)">
            <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">Charges<Tip id="folioModal.charges" /></p>
            {!items.length ? (
              <p className="text-xl text-[color:var(--text-color)]/76">No charges yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {items.map((item) => (
                  <div key={item.id} className="flex justify-between items-start gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                    <span className="capitalize min-w-0 break-words">
                      {/* Unlike a non-guest folio line, an F&B charge here
                          stores its quantity separately and prices the row at
                          price x quantity — so "Jollof Rice - N4,000" reads
                          as a single N4,000 portion unless the count is shown. */}
                      {Number(item.quantity) > 1 && <span className="font-semibold">{item.quantity} &times; </span>}
                      {item.description}
                      {chargeTypeLabel(item) && (
                        <span className="text-[color:var(--text-color)]/68 ml-2">({chargeTypeLabel(item)})</span>
                      )}
                      {item.bill_no && <span className="text-[color:var(--text-color)]/68 ml-2">&middot; Bill No {item.bill_no}</span>}
                      {/* When it was rung up - also what makes the
                          settlement badge beside it read sensibly, since
                          money comes off a bill oldest charge first. */}
                      <span className="text-[color:var(--text-color)]/68 ml-2">&middot; {formatDateTime(item.created_at || item.date)}</span>
                      {Number(item.service_charge) > 0 && <span className="text-[color:var(--text-color)]/68 ml-2">&middot; Service Charge {money(item.service_charge)}</span>}
                      {(item.is_manager || item.is_complementary) && (
                        <span className="ml-2"><StatusBadge status={item.is_manager ? "manager" : "complementary"} /></span>
                      )}
                    </span>
                    <span className="flex items-center gap-3 shrink-0">
                      {/* On the room bill: reception collects it, not F&B. */}
                      {summary && chargedToRoom(item) ? <StatusBadge status="charged to room" /> : <StatusBadge status={chargeSettlement.get(item.id)} />}
                      <span className="font-bold whitespace-nowrap">{money(Number(item.amount) + Number(item.service_charge))}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* What has already been paid on this account (owner, 2026-12-06):
              the F&B and laundry dialogs listed the charges but never the
              money, so the desk could not see what a guest had already paid
              without leaving for the full folio. */}
          <div className="flex flex-col gap-3 pt-4 border-t border-(--accent-2)">
            <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">Payments<Tip id="folioModal.payments" /></p>
            {payments.length === 0 ? (
              <p className="text-xl text-[color:var(--text-color)]/76">No payments yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {payments.map((p) => {
                  const isRefund = p.status === "refunded";
                  return (
                    <div key={p.id} className="flex justify-between items-start gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                      <span className="min-w-0 break-words">
                        <span className="font-medium">{isRefund ? "Refund" : "Payment"} &middot; {formatPaymentMethod(p.payment_method)}</span>
                        <span className="block text-base text-[color:var(--text-color)]/60">
                          <span className="font-mono">{p.payment_reference}</span>
                          {p.receipt_number && <> &middot; Receipt #{p.receipt_number}</>} &middot; {formatDateTime(p.payment_date)}
                        </span>
                      </span>
                      <span className={`font-bold whitespace-nowrap ${isRefund ? "text-red-600" : "text-green-700"}`}>
                        {isRefund ? "−" : ""}{money(p.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 pt-4 border-t border-(--accent-2)">
            <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">{label ? `Record ${label} Payment` : "Record Payment"}<Tip id="folioModal.recordPayment" /></p>
            {paymentError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{paymentError}</p>}
            <PaymentSplitRows splits={paymentForm.splits} setSplits={(splits) => setPaymentForm({ ...paymentForm, splits })} />
            <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              <div className="flex flex-col gap-2">
                <label className={field.label}>Receipt Number (optional)<Tip id="folioModal.receipt" /></label>
                <input
                  type="text"
                  placeholder="e.g. from the receipt book"
                  value={paymentForm.receipt_number}
                  onChange={(e) => setPaymentForm({ ...paymentForm, receipt_number: e.target.value })}
                  className={field.input}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className={field.label}>Notes (optional)<Tip id="folioModal.notes" /></label>
                <AutoGrowTextarea value={paymentForm.notes} onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })} className={field.textarea} />
              </div>
            </div>
            <button
              onClick={onRecordPayment}
              disabled={recordingPayment || !hasValidPaymentSplits}
              className={`${btn.primary} self-start`}
            >
              {recordingPayment ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

function FolioStat({ label, value, tone, tip }) {
  const valueColor = tone === "danger" ? "text-red-600" : tone === "success" ? "text-green-700" : "text-[color:var(--black)]";
  return (
    <div className="bg-[color:var(--text-color)]/5 border-1 border-gray-200 rounded-lg px-5 py-4">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">{label}{tip && <Tip id={tip} />}</p>
      <p className={`text-2xl font-bold ${valueColor} truncate`}>{value}</p>
    </div>
  );
}
