"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminLaundryGuestSales.jsx (2026-09-28).
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import { useState, useEffect } from "react";
import { IoShirtOutline } from "react-icons/io5";
import PageOrSection from "@/components/pms/PageOrSection";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import StatusBadge from "@/components/pms/StatusBadge";
import PrintReceiptModal, { orderReceiptNote } from "@/components/pms/PrintReceiptModal";
import ReceiptModal from "@/components/pms/ReceiptModal";
import Notice from "@/components/pms/Notice";
import FolioBalanceModal from "@/components/pms/FolioBalanceModal";
import { splitsComplete } from "@/components/pms/PaymentSplitRows";
import { LAUNDRY_SERVICE_TYPES } from "@/components/pms/laundryServices";
import { btn, field, table } from "@/components/pms/ui";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { getStoredStaffRole } from "@/lib/pms/auth";
import { fetchLaundryItems } from "@/lib/pms/api/menu-api";
import { fetchInHouse } from "@/lib/pms/api/front-office-api";
import { addFolioItemsBatch, fetchFolioById, fetchPendingFolios, recordPayment } from "@/lib/pms/api/folios-api";
import GuestName from "@/components/pms/GuestName";
import { withGuestTags } from "@/lib/pms/guest-tags";
import Pagination from "@/components/pms/Pagination";
import usePagedRows from "@/components/pms/usePagedRows";
import { Tip } from "@/components/pms/Tip";
import { useDraft } from "@/lib/pms/drafts";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// What Laundry is owed on a guest's bill (backend phase-103): its own
// account, never the room bill; the whole balance on an old-way folio.
const laundryDue = (folio) => Number(folio?.laundry_due ?? folio?.balance ?? 0);
const emptyRow = { reference_id: "", laundry_service_type: "wash_and_iron", quantity: "1" };
const emptyOrder = { reservation_id: "", bill_no: "", rows: [{ ...emptyRow }] };
const emptyPaymentForm = { splits: [{ amount: "", payment_method: "" }], receipt_number: "", notes: "" };

/**
 * An in-house guest's laundry, posted to their own room folio.
 *
 * The non-guest half of this page opens a non-guest folio; a guest already in
 * the house has a folio of their own, so their laundry belongs on it and is
 * settled with the rest of the stay at check-out. Until now the only way to
 * record it was the Folios page's generic "Add a Charge" form, which meant
 * finding the folio first and typing the price by hand — off the same
 * catalogue the non-guest side prices automatically.
 *
 * The list below works the same as F&B Guest Sales (owner, 2026-11-27):
 * In-House, and Checked-Out - every guest who left in the last 30 days having
 * sent laundry, owing or settled - so a guest's laundry sale stays on record
 * after they leave instead of vanishing at check-out. New laundry is still
 * posted only to a guest in the house.
 */
export default function AdminLaundryGuestSales({ asSection = false, hideTitle = false }) {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  // Laundry is front-desk work (owner's call, 2026-09-14) — the server
  // refuses a waitron's laundry charge, and this keeps the form off their
  // screen rather than letting them fill it in and be refused on submit.
  const canAccess = ["receptionist", "manager", "developer"].includes(getStoredStaffRole());

  const [items, setItems] = useState([]);
  const [inHouse, setInHouse] = useState([]);
  const [loadingGuests, setLoadingGuests] = useState(true);
  // In-house guests who have actually sent laundry - the list under the form.
  const [laundryGuests, setLaundryGuests] = useState([]);
  const [loadingLaundryGuests, setLoadingLaundryGuests] = useState(true);
  // 10 rows a page (2026-09-28), owing first - who to take a payment from.
  const inHousePage = usePagedRows([...laundryGuests].sort((a, b) => laundryDue(b.folio) - laundryDue(a.folio)));
  // Guests who sent laundry and have since checked out (last 30 days, owing
  // or settled), as on F&B Guest Sales. Owing first, then the most recently
  // checked out.
  const [checkedOutFolios, setCheckedOutFolios] = useState([]);
  const [loadingCheckedOut, setLoadingCheckedOut] = useState(true);
  const [folioTab, setFolioTab] = useState("in-house");
  const checkedOutPage = usePagedRows(
    [...checkedOutFolios].sort(
      (a, b) =>
        Number(laundryDue(b) > 0) - Number(laundryDue(a) > 0) ||
        new Date(b.reservation?.actual_check_out || 0) - new Date(a.reservation?.actual_check_out || 0),
    ),
  );
  // Kept as a draft until it is posted (lib/pms/drafts.js, owner 2026-11-27).
  const [order, setOrder] = useDraft("laundry-guest-order", emptyOrder);
  const [garmentFilter, setGarmentFilter] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [printReceipt, setPrintReceipt] = useState(null);

  // The form's guest picker offers every in-house guest; the list below
  // only those who actually sent laundry (owner, 2026-09-28 - same as the
  // F&B Guest Sales list).
  const loadGuests = () => Promise.all([
    fetchInHouse()
      .then((list) => setInHouse(list.filter((r) => r.folio)))
      .catch(() => setInHouse([]))
      .finally(() => setLoadingGuests(false)),
    fetchInHouse({ with_sales: "laundry" })
      .then((list) => setLaundryGuests(list.filter((r) => r.folio)))
      .catch(() => setLaundryGuests([]))
      .finally(() => setLoadingLaundryGuests(false)),
    fetchPendingFolios({ with_sales: "laundry", include_settled: "1" })
      .then((list) => setCheckedOutFolios((list || []).filter((f) => f.reservation?.actual_check_out)))
      .catch(() => setCheckedOutFolios([]))
      .finally(() => setLoadingCheckedOut(false)),
  ]);

  useEffect(() => {
    if (!canAccess) return;
    fetchLaundryItems().then(setItems).catch(() => setItems([]));
    loadGuests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itemFor = (row) => items.find((i) => String(i.id) === String(row.reference_id));
  const serviceFor = (row) => LAUNDRY_SERVICE_TYPES.find((s) => s.value === row.laundry_service_type);
  // Preview only — the server re-prices every line from the same catalogue
  // at posting time (FoliosService.resolveLaundryCharge), so a stale price
  // on this screen can never become the price on the bill.
  const rowTotal = (row) => {
    const item = itemFor(row);
    const service = serviceFor(row);
    if (!item || !service) return 0;
    return Number(item[service.priceField] || 0) * (Number(row.quantity) || 0);
  };

  const selectedGuest = inHouse.find((r) => String(r.id) === String(order.reservation_id));
  const orderTotal = order.rows.reduce((sum, row) => sum + rowTotal(row), 0);
  // Same "an untouched line never blocks the order" rule as Guest Sales —
  // a line someone started still has to be finished, since dropping it
  // silently would under-post the bill.
  const rowUntouched = (row) => !row.reference_id && String(row.quantity) === "1";
  const postableRows = order.rows.filter((row) => !rowUntouched(row));
  const orderValid = Boolean(order.reservation_id) && postableRows.length > 0
    && postableRows.every((row) => row.reference_id && Number(row.quantity) > 0);
  const orderBlockReason = !order.reservation_id
    ? "Select a guest to post this laundry to."
    : postableRows.length === 0
      ? "Pick a garment on at least one line."
      : "Finish the lines you started — each needs a garment and a quantity of 1 or more.";

  const setRow = (index, patch) =>
    setOrder((p) => ({ ...p, rows: p.rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) }));

  // The folio opened from the list below, kept separate from
  // order.reservation_id for the same reason Guest Sales keeps them apart:
  // staff can take a payment on any guest's folio without that guest being
  // the one the form above is posting to.
  // Which one is open is kept like a draft, so leaving the page and coming
  // back lands on it again (owner, 2026-12-02).
  const [selectedFolioMeta, setSelectedFolioMeta] = useDraft("dialog:laundry-folio", null);
  const [folioDetail, setFolioDetail] = useState(null);
  const [loadingFolio, setLoadingFolio] = useState(false);
  const [folioError, setFolioError] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState(null);
  const [transactionReceipt, setTransactionReceipt] = useState(null);
  const [postedNotice, setPostedNotice] = useState(null);

  const folioId = selectedFolioMeta?.folioId ?? null;

  const loadFolioDetail = async (id) => {
    if (!id) {
      setFolioDetail(null);
      return;
    }
    try {
      setLoadingFolio(true);
      setFolioError(null);
      setFolioDetail(await fetchFolioById(id));
    } catch (err) {
      setFolioError(err.response?.data?.message || "Failed to load folio balance.");
    } finally {
      setLoadingFolio(false);
    }
  };

  useEffect(() => {
    loadFolioDetail(folioId);
    setPaymentForm(emptyPaymentForm);
    setPaymentError(null);
  }, [folioId]);

  const handleSubmit = async () => {
    if (!orderValid || !selectedGuest) return;
    if (!(await confirm({
      question: "Post this laundry order to the guest's folio?",
      details: [
        `Guest: ${selectedGuest.guest_name}${selectedGuest.room_assignments?.[0]?.room_number ? ` · Room ${selectedGuest.room_assignments[0].room_number}` : ""}`,
        ...postableRows.map((row) => `${itemFor(row)?.name || "Garment"} × ${row.quantity} — ${money(rowTotal(row))}`),
        `Total: ${money(orderTotal)}`,
      ],
      confirmLabel: "Yes, post the order",
    }))) return;
    try {
      setSubmitting(true);
      setError(null);
      const result = await addFolioItemsBatch(selectedGuest.folio.id, {
        bill_no: order.bill_no.trim() || undefined,
        items: postableRows.map((row) => ({
          item_type: "laundry_charge",
          reference_id: Number(row.reference_id),
          laundry_service_type: row.laundry_service_type,
          quantity: Number(row.quantity),
          amount: rowTotal(row), // preview only — server resolves the real price
          description: itemFor(row)?.name || "",
        })),
      });
      const roomNumber = selectedGuest.room_assignments?.[0]?.room_number;
      setOrder({ ...emptyOrder, reservation_id: order.reservation_id }); // keep the guest selected for a follow-up
      // The receipt prints now only when nothing is left to pay; otherwise
      // when the guest pays (owner, 2026-12-04).
      const note = orderReceiptNote({ total: result.total, paidInFull: result.paid_in_full });
      if (note) {
        setPostedNotice(null);
        setPrintReceipt({
          billNo: result.bill_no,
          note,
          who: { room_number: roomNumber, guest_name: selectedGuest.guest_name },
          items: result.items.map((i) => ({
            description: i.description,
            quantity: i.quantity,
            line_total: Number(i.amount) + Number(i.service_charge || 0),
          })),
          total: result.total,
        });
      } else {
        setPostedNotice(`Laundry posted to ${selectedGuest.guest_name}'s folio (bill no. ${result.bill_no}). Its receipt prints when it is paid.`);
      }
      // The list's own balances are now stale for this guest, and so is the
      // open folio panel if it happens to be this same folio.
      await loadGuests();
      if (String(selectedFolioMeta?.folioId) === String(selectedGuest.folio.id)) {
        await loadFolioDetail(selectedGuest.folio.id);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to post the laundry charge.");
    } finally {
      setSubmitting(false);
    }
  };

  const hasValidPaymentSplits = splitsComplete(paymentForm.splits);

  const handleRecordPayment = async () => {
    if (!folioDetail || !hasValidPaymentSplits) return;
    if (!(await confirm({ question: "Record this payment on the Laundry account?", confirmLabel: "Yes, record the payment" }))) return;
    try {
      setRecordingPayment(true);
      setPaymentError(null);
      // Laundry money settles Laundry only (backend phase-103).
      const result = await recordPayment({
        folio_id: folioDetail.id,
        account: "laundry",
        payments: paymentForm.splits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
        receipt_number: paymentForm.receipt_number.trim() || undefined,
        notes: paymentForm.notes.trim() || undefined,
      });
      setPaymentForm(emptyPaymentForm);
      await loadFolioDetail(folioDetail.id);
      await loadGuests();
      setTransactionReceipt({ ids: result.payments.map((p) => p.id) });
    } catch (err) {
      setPaymentError(err.response?.data?.message || "Failed to record payment.");
    } finally {
      setRecordingPayment(false);
    }
  };

  if (!canAccess) {
    return (
      <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoShirtOutline} title="Guest Sales" tipId="laundryGuestSales.page" dataComponent="AdminLaundryGuestSales">
        <p className="text-2xl text-[color:var(--text-color)]/68">
          You don&apos;t have permission to view this page.
        </p>
      </PageOrSection>
    );
  }

  return (
    <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoShirtOutline} title="Guest Sales" tipId="laundryGuestSales.page" dataComponent="AdminLaundryGuestSales">
      <p className="text-xl text-[color:var(--text-color)]/76">
        Laundry for a guest who is in the house — it goes on their room folio and settles with the rest of the stay.
      </p>

      {error && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{error}</p>}
      <Notice message={postedNotice} onDismiss={() => setPostedNotice(null)} />

      <div className="w-full flex flex-col gap-4 bg-(--card) rounded-xl border border-(--accent-2) p-6">
        <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">New Guest Laundry<Tip id="laundryGuest.new" /></p>

        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-2">
            <label className={field.label}>Guest<Tip id="laundryGuest.guest" /></label>
            {loadingGuests ? (
              <LoadingSpinner />
            ) : (
              <Select
                value={order.reservation_id}
                onChange={(e) => setOrder({ ...order, reservation_id: e.target.value })}
                className={field.select}
              >
                <option value="">Select an in-house guest</option>
                {inHouse.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_assignments?.[0]?.room_number || "—"} — {withGuestTags(r.guest_name, r.guest_tags)}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Bill No (optional)<Tip id="laundryGuest.billNo" /></label>
            <input
              type="text"
              placeholder="Leave blank to have the system generate one"
              value={order.bill_no}
              onChange={(e) => setOrder({ ...order, bill_no: e.target.value })}
              className={field.input}
            />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {order.rows.map((row, index) => (
            <div key={index} className="grid grid-cols-4 gap-4 max-sm:grid-cols-1 items-end">
              <div className="flex flex-col gap-2">
                <label className={field.label}>Clothes{index === 0 && <Tip id="laundry.clothes" />}</label>
                <input
                  type="text"
                  value={garmentFilter[index] || ""}
                  onChange={(e) => setGarmentFilter((all) => ({ ...all, [index]: e.target.value }))}
                  placeholder="Tap to filter the list"
                  className={field.input}
                />
                <Select
                  value={row.reference_id}
                  className={field.select}
                  onChange={(e) => {
                    setRow(index, { reference_id: e.target.value });
                    setGarmentFilter((all) => ({ ...all, [index]: "" }));
                  }}
                >
                  <option value="">-- Select --</option>
                  {items
                    .filter((i) => String(i.id) === String(row.reference_id)
                      || !String(garmentFilter[index] || "").trim()
                      || i.name.toLowerCase().includes(String(garmentFilter[index]).toLowerCase()))
                    .map((i) => <option key={i.id} value={String(i.id)}>{i.name}</option>)}
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <label className={field.label}>Type{index === 0 && <Tip id="laundry.type" />}</label>
                <Select
                  value={row.laundry_service_type}
                  className={field.select}
                  onChange={(e) => setRow(index, { laundry_service_type: e.target.value })}
                >
                  {LAUNDRY_SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <label className={field.label}>Number of Items{index === 0 && <Tip id="laundry.count" />}</label>
                <input
                  type="number"
                  min={1}
                  value={row.quantity}
                  className={field.input}
                  onChange={(e) => setRow(index, { quantity: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-2xl font-bold text-[color:var(--black)]">{money(rowTotal(row))}</span>
                {order.rows.length > 1 && (
                  <button
                    type="button"
                    className={btn.rowDanger}
                    onClick={() => setOrder((p) => ({ ...p, rows: p.rows.filter((_, i) => i !== index) }))}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          <button
            type="button"
            className={`${btn.secondary} self-start`}
            onClick={() => setOrder((p) => ({ ...p, rows: [...p.rows, { ...emptyRow }] }))}
          >
            Add another item
          </button>
        </div>

        <div className="flex justify-between items-center border-t border-(--accent-2) pt-4">
          <span className="text-xl font-bold uppercase tracking-wide text-[color:var(--text-color)]/68">Total<Tip id="laundryGuest.total" /></span>
          <span className="text-2xl font-bold">{money(orderTotal)}</span>
        </div>

        <button onClick={handleSubmit} disabled={submitting || !orderValid} className={`${btn.primary} self-start`}>
          {submitting ? "Posting..." : "Post to Folio"}
        </button>
        {/* Never leave a disabled button unexplained. */}
        {!orderValid && !submitting && (
          <p className="text-lg text-[color:var(--text-color)]/68">{orderBlockReason}</p>
        )}
      </div>

      <div className={`${table.card} w-full`}>
        <div className="px-8 py-4 border-b border-(--accent-2) flex gap-3 flex-wrap">
          {[
            { key: "in-house", label: "In-House" },
            { key: "checked-out", label: "Checked-Out" },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setFolioTab(t.key)}
              className={`px-5 py-2.5 rounded-lg text-lg font-bold cursor-pointer transition-all ${
                folioTab === t.key ? "bg-[color:var(--emphasis)] text-white" : "bg-black/4 text-[color:var(--text-color)] hover:bg-black/8"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {folioTab === "in-house" ? (
        <TableScroll>
          <table className={table.el}>
            <thead>
              <tr className={table.headRow}>
                <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="laundryGuest.col.guest" /></th>
                <th className={table.th}>Room<Tip id="laundryGuest.col.room" /></th>
                <th className={table.th}>Folio #<Tip id="laundryGuest.col.folio" /></th>
                <th className={table.th}>Date &amp; Time<Tip id="laundryGuest.col.dateTime" /></th>
                <th className={table.th}>Status<Tip id="laundryGuest.col.status" /></th>
                <th className={table.th}>Actions<Tip id="laundryGuest.col.actions" /></th>
              </tr>
            </thead>
            <tbody>
              {loadingLaundryGuests ? (
                <tr><td colSpan={6} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
              ) : laundryGuests.length === 0 ? (
                <tr><td colSpan={6} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No in-house guest has sent laundry yet.</td></tr>
              ) : (
                // Owing folios first, same as Guest Sales — that's who staff
                // actually need to take a payment from.
                inHousePage.rows.map((r) => {
                    const isSelected = String(r.folio.id) === String(selectedFolioMeta?.folioId);
                    const balance = laundryDue(r.folio);
                    return (
                      <tr key={r.id} className={`${table.row} ${isSelected ? "bg-[color:var(--emphasis)]/5" : ""}`}>
                        {/* The sticky cell carries its own opaque background,
                            so a selected row's tint has to be matched here
                            too or it sits plain white over the tint. */}
                        <td className={`${table.td} sticky left-0 z-10 max-lg:whitespace-normal! max-lg:min-w-[18rem] [box-shadow:inset_-1px_0_0_color-mix(in_srgb,var(--text-color)_12%,transparent)] ${isSelected ? "bg-[color-mix(in_srgb,var(--emphasis)_5%,var(--card))]" : "bg-(--card) group-hover:bg-[color-mix(in_srgb,black_6%,var(--card))]"}`}><GuestName name={r.guest_name} tags={r.guest_tags} /></td>
                        <td className={table.td}>{r.room_assignments?.[0]?.room_number || "—"}</td>
                        <td className={table.td}>{r.folio.folio_number}</td>
                        {/* When this guest's bill was opened. */}
                        <td className={`${table.td} whitespace-nowrap`}>{formatDateTime(r.folio.last_sale_at || r.folio.created_at)}</td>
                        <td className={table.td}><StatusBadge status={balance > 0 ? "owing" : "paid"} /></td>
                        <td className={table.td}>
                          <button
                            onClick={() => setSelectedFolioMeta({ folioId: r.folio.id, guestName: r.guest_name, roomNumber: r.room_assignments?.[0]?.room_number })}
                            className={btn.rowPrimary}
                          >
                            {isSelected ? "Viewing" : "View / Pay"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </TableScroll>
        ) : (
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="laundryGuest.col.guest" /></th>
                  <th className={table.th}>Folio #<Tip id="laundryGuest.col.folio" /></th>
                  <th className={table.th}>Checked Out<Tip id="laundryGuest.col.checkedOut" /></th>
                  <th className={table.th}>Balance<Tip id="laundryGuest.col.balance" /></th>
                  <th className={table.th}>Status<Tip id="laundryGuest.col.status" /></th>
                  <th className={table.th}>Actions<Tip id="laundryGuest.col.actions" /></th>
                </tr>
              </thead>
              <tbody>
                {loadingCheckedOut ? (
                  <tr><td colSpan={6} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                ) : checkedOutFolios.length === 0 ? (
                  <tr><td colSpan={6} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No guest who sent laundry has checked out in the last 30 days.</td></tr>
                ) : (
                  checkedOutPage.rows.map((f) => {
                    const isSelected = String(f.id) === String(selectedFolioMeta?.folioId);
                    const guestName = f.guest ? `${f.guest.first_name} ${f.guest.last_name}` : (f.reservation?.guest_name || "N/A");
                    return (
                      <tr key={f.id} className={`${table.row} ${isSelected ? "bg-[color:var(--emphasis)]/5" : ""}`}>
                        <td className={`${table.td} ${table.stickyTd}`}><GuestName name={guestName} tags={f.guest_tags || f.reservation?.guest_tags} /></td>
                        <td className={table.td}>{f.folio_number}</td>
                        <td className={table.td}>{formatDate(f.reservation?.actual_check_out)}</td>
                        <td className={`${table.td} font-bold ${laundryDue(f) > 0 ? "text-red-500" : ""}`}>{money(Math.max(laundryDue(f), 0))}{laundryDue(f) > 0 && <span className="block mt-1"><OwedOnTags account={f.settles_by_account === false ? "whole" : "laundry"} /></span>}</td>
                        <td className={table.td}><StatusBadge status={laundryDue(f) > 0 ? "owing" : "paid"} /></td>
                        <td className={table.td}>
                          <button
                            onClick={() => setSelectedFolioMeta({ folioId: f.id, guestName, roomNumber: null })}
                            className={btn.rowPrimary}
                          >
                            {isSelected ? "Viewing" : "View / Pay"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableScroll>
        )}
        {folioTab === "in-house" ? (
          <Pagination page={inHousePage.page} totalPages={inHousePage.totalPages} onPage={inHousePage.setPage} className="my-4" />
        ) : (
          <Pagination page={checkedOutPage.page} totalPages={checkedOutPage.totalPages} onPage={checkedOutPage.setPage} className="my-4" />
        )}
      </div>

      {selectedFolioMeta && (
        <FolioBalanceModal
          account="laundry"
          meta={selectedFolioMeta}
          folioDetail={folioDetail}
          loading={loadingFolio}
          error={folioError}
          paymentForm={paymentForm}
          setPaymentForm={setPaymentForm}
          hasValidPaymentSplits={hasValidPaymentSplits}
          recordingPayment={recordingPayment}
          paymentError={paymentError}
          onRecordPayment={handleRecordPayment}
          onClose={() => setSelectedFolioMeta(null)}
        />
      )}

      {printReceipt && (
        <PrintReceiptModal
          billNo={printReceipt.billNo}
          who={printReceipt.who}
          items={printReceipt.items}
          total={printReceipt.total}
          note={printReceipt.note}
          onClose={() => setPrintReceipt(null)}
        />
      )}

      {transactionReceipt && <ReceiptModal kind="payment" ids={transactionReceipt.ids} onClose={() => setTransactionReceipt(null)} />}
      {confirmDialog}
    </PageOrSection>
  );
}
