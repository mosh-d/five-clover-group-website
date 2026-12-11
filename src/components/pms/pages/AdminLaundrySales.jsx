"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminLaundrySales.jsx (2026-09-28).
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import { useState, useEffect, useCallback } from "react";
import { IoShirtOutline } from "react-icons/io5";
import PageOrSection from "@/components/pms/PageOrSection";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import StatusBadge from "@/components/pms/StatusBadge";
import PhoneInput from "@/components/pms/PhoneInput";
import PaymentSplitRows from "@/components/pms/PaymentSplitRows";
import ReceiptModal from "@/components/pms/ReceiptModal";
import PrintReceiptModal, { orderReceiptNote } from "@/components/pms/PrintReceiptModal";
import Notice from "@/components/pms/Notice";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import { btn, field, sectionTitle, table } from "@/components/pms/ui";
import { formatDateTime, formatPaymentMethod, money } from "@/lib/pms/format";
import { settlementByCharge } from "@/components/pms/folioCharges";
import NonGuestCreditsPanel from "@/components/pms/NonGuestCreditsPanel";
import { creditsForFolio } from "@/components/pms/nonGuestCredits";
import { LAUNDRY_SERVICE_TYPES as SERVICE_TYPES } from "@/components/pms/laundryServices";
import { fetchLaundryItems } from "@/lib/pms/api/menu-api";
import { getStoredStaffRole } from "@/lib/pms/auth";
import {
  fetchNonGuestFolios,
  fetchNonGuestFolioById,
  createNonGuestFolio,
  addNonGuestFolioItem,
  updateNonGuestFolioGuestInfo,
  recordNonGuestPayment,
  fetchPendingNonGuestCredits,
  applyNonGuestCredit,
} from "@/lib/pms/api/non-guest-folios-api";
import Pagination from "@/components/pms/Pagination";
import { PAGE_SIZE } from "@/components/pms/usePagedRows";
import { Tip } from "@/components/pms/Tip";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

const emptyRow = { reference_id: "", laundry_service_type: "wash_and_iron", quantity: 1 };
const emptyNewFolio = { guest_name: "", guest_phone: "", bill_no: "", rows: [{ ...emptyRow }] };
const emptyPayment = { splits: [{ amount: "", payment_method: "" }], receipt_number: "", notes: "" };

/**
 * Laundry sales to non-guests — the same workflow as Non-Guest Sales, for a
 * different catalogue.
 *
 * It shares the non_guest_folios tables wholesale rather than duplicating the
 * folio/payment/credit machinery, and is kept apart from the F&B page purely
 * by service_type (derived server-side from the lines, never sent from here).
 * A guest already in the house is charged for laundry on their own folio
 * instead — this page is only for non-guest laundry customers.
 */
// Renders as its own page, or as one section of a combined page - see
// PageOrSection and AdminFnbSales (2026-09-24).
// title: the page is called Laundry Sales, but inside the combined page
// it is the non-guest half of it (see AdminLaundry).
export default function AdminLaundrySalesPage({ asSection = false, hideTitle = false, title = "Laundry Sales" }) {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  const [items, setItems] = useState([]);
  const [folios, setFolios] = useState([]);
  const [loading, setLoading] = useState(true);
  // 10 sales a page, fetched a page at a time (2026-09-28) - it loaded the
  // latest 50 into one long table.
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState(null);

  const [newFolio, setNewFolio] = useState(emptyNewFolio);
  const [garmentFilter, setGarmentFilter] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [printReceipt, setPrintReceipt] = useState(null);
  const [postedNotice, setPostedNotice] = useState(null);

  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  // Credit on file at the branch — an overpayment here used to vanish from
  // the screen entirely (owner, 2026-09-24).
  const [credits, setCredits] = useState([]);
  const loadCredits = async () => {
    try {
      const pending = await fetchPendingNonGuestCredits();
      setCredits(pending);
      return pending;
    } catch {
      setCredits([]);
      return [];
    }
  };

  const loadFolios = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchNonGuestFolios({ service_type: "laundry", page, limit: PAGE_SIZE });
      setFolios(data?.data || []);
      setTotalPages(data?.totalPages || 1);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load laundry sales.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchLaundryItems().then(setItems).catch(() => setItems([]));
    loadFolios();
    loadCredits();
  }, [loadFolios]);

  const itemFor = (row) => items.find((i) => String(i.id) === String(row.reference_id));
  const priceFor = (row) => {
    const item = itemFor(row);
    const service = SERVICE_TYPES.find((s) => s.value === row.laundry_service_type);
    return item && service ? Number(item[service.priceField] || 0) : 0;
  };
  const rowTotal = (row) => priceFor(row) * Number(row.quantity || 0);
  const orderTotal = newFolio.rows.reduce((sum, r) => sum + rowTotal(r), 0);
  const orderValid = newFolio.rows.some((r) => r.reference_id && Number(r.quantity) > 0);

  const setRow = (index, patch) => {
    setNewFolio((p) => ({
      ...p,
      rows: p.rows.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    }));
  };

  const handleCreate = async () => {
    if (!orderValid) return;
    if (!(await confirm({ question: "Record this laundry sale?", confirmLabel: "Yes, record the sale" }))) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await createNonGuestFolio({
        guest_name: newFolio.guest_name.trim() || undefined,
        guest_phone: newFolio.guest_phone.trim() || undefined,
        bill_no: newFolio.bill_no.trim() || undefined,
        items: newFolio.rows
          .filter((r) => r.reference_id && Number(r.quantity) > 0)
          .map((r) => ({
            item_kind: "laundry",
            reference_id: Number(r.reference_id),
            laundry_service_type: r.laundry_service_type,
            quantity: Number(r.quantity),
          })),
      });
      // A receipt now only when there is nothing to pay; otherwise when it
      // is paid (owner, 2026-12-04).
      const note = orderReceiptNote({ total: result.total_amount });
      if (note) {
        setPostedNotice(null);
        setPrintReceipt({
          billNo: result.items?.[0]?.bill_no,
          note,
          who: { guest_name: result.guest_name },
          items: (result.items || []).map((i) => ({
            description: i.description,
            quantity: i.quantity,
            line_total: Number(i.amount) + Number(i.service_charge || 0),
          })),
          total: result.total_amount,
        });
      } else {
        setPostedNotice(`Laundry sale recorded (bill no. ${result.items?.[0]?.bill_no}). Its receipt prints when it is paid.`);
      }
      setNewFolio(emptyNewFolio);
      await loadFolios();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to record the sale.");
    } finally {
      setSubmitting(false);
    }
  };

  const openFolio = async (folio) => {
    setSelected(folio);
    setDetailLoading(true);
    try {
      setDetail(await fetchNonGuestFolioById(folio.id));
      await loadCredits();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to open the folio.");
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (id) => {
    setDetail(await fetchNonGuestFolioById(id));
    await loadFolios();
    await loadCredits();
  };

  // Laundry is posted by the front desk (owner's call, 2026-09-14). The nav
  // no longer offers it to a waitron and the server refuses their laundry
  // charge; this covers someone reaching the page by its address.
  const canAccessLaundry = ["receptionist", "manager", "developer"].includes(getStoredStaffRole());
  if (!canAccessLaundry) {
    return (
      <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoShirtOutline} title={title} tipId="laundryNonGuestSales.page" dataComponent="AdminLaundrySales">
        <p className="text-2xl text-[color:var(--text-color)]/68">
          You don&apos;t have permission to view this page.
        </p>
      </PageOrSection>
    );
  }

  return (
    <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoShirtOutline} title={title} tipId="laundryNonGuestSales.page" dataComponent="AdminLaundrySales">
      <p className="text-xl text-[color:var(--text-color)]/76">
        Laundry for a non-guest customer. An in-house guest&apos;s laundry goes on the Guest Sales tab, charged to their own folio.
      </p>

      {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xl w-full">{error}</div>}
      <Notice message={postedNotice} onDismiss={() => setPostedNotice(null)} />

      {/* ── New sale ── */}
      <div className="w-full bg-(--card) rounded-xl border border-(--accent-2) p-8 flex flex-col gap-6">
        <h2 className={sectionTitle}>New Laundry Sale<Tip id="laundrySales.new" /></h2>

        <div className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-2">
            <label className={field.label}>Customer Name (optional)<Tip id="laundrySales.name" /></label>
            <input type="text" value={newFolio.guest_name} className={field.input}
              placeholder="Not needed to record — add it if the bill might go unpaid a while"
              onChange={(e) => setNewFolio({ ...newFolio, guest_name: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Phone (optional)<Tip id="laundrySales.phone" /></label>
            <PhoneInput value={newFolio.guest_phone} onChange={(v) => setNewFolio({ ...newFolio, guest_phone: v })}
              selectClassName={field.select} inputClassName={field.input} />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Bill No (optional)<Tip id="laundrySales.billNo" /></label>
            <input type="text" value={newFolio.bill_no} className={field.input}
              onChange={(e) => setNewFolio({ ...newFolio, bill_no: e.target.value })} />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {newFolio.rows.map((row, index) => (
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
                <Select value={row.reference_id} className={field.select}
                  onChange={(e) => {
                    setRow(index, { reference_id: e.target.value });
                    setGarmentFilter((all) => ({ ...all, [index]: "" }));
                  }}>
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
                <Select value={row.laundry_service_type} className={field.select}
                  onChange={(e) => setRow(index, { laundry_service_type: e.target.value })}>
                  {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <label className={field.label}>Number of Items{index === 0 && <Tip id="laundry.count" />}</label>
                <input type="number" min={1} value={row.quantity} className={field.input}
                  onChange={(e) => setRow(index, { quantity: e.target.value })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-2xl font-bold text-[color:var(--black)]">{money(rowTotal(row))}</span>
                {newFolio.rows.length > 1 && (
                  <button type="button" className={btn.rowDanger}
                    onClick={() => setNewFolio((p) => ({ ...p, rows: p.rows.filter((_, i) => i !== index) }))}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          <button type="button" className={`${btn.secondary} self-start`}
            onClick={() => setNewFolio((p) => ({ ...p, rows: [...p.rows, { ...emptyRow }] }))}>
            Add another item
          </button>
        </div>

        <div className="flex justify-between items-center border-t border-(--accent-2) pt-4">
          <span className="text-2xl font-bold">Total: {money(orderTotal)}<Tip id="laundrySales.total" /></span>
          <button disabled={!orderValid || submitting} onClick={handleCreate} className={btn.primary}>
            {submitting ? "Recording..." : "Record Sale"}
          </button>
        </div>
      </div>

      {/* ── Existing folios ── */}
      <div className="w-full flex flex-col gap-4">
        <h2 className={sectionTitle}>Laundry Folios<Tip id="laundrySales.folios" /></h2>
        {/* Only before the first rows: turning a page keeps the table (and
            its full screen) up while the next page loads. */}
        {loading && folios.length === 0 ? (
          <LoadingSpinner size="lg" />
        ) : (
          <div className={table.card}>
            <TableScroll>
              <table className={table.el}>
                <thead>
                  <tr className={table.headRow}>
                    <th className={`${table.th} ${table.stickyTh}`}>Customer<Tip id="laundrySales.col.customer" /></th>
                    <th className={table.th}>Folio #<Tip id="laundrySales.col.folio" /></th>
                    <th className={table.th}>Date &amp; Time<Tip id="laundrySales.col.dateTime" /></th>
                    <th className={table.th}>Total<Tip id="laundrySales.col.total" /></th>
                    <th className={table.th}>Paid<Tip id="laundrySales.col.paid" /></th>
                    <th className={table.th}>Balance<Tip id="laundrySales.col.balance" /></th>
                    <th className={`${table.th} hidden md:table-cell`}>Payment Status<Tip id="laundrySales.col.status" /></th>
                    <th className={table.th}>Actions<Tip id="laundrySales.col.actions" /></th>
                  </tr>
                </thead>
                <tbody>
                  {folios.length === 0 ? (
                    <tr><td colSpan={8} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No laundry sales yet.</td></tr>
                  ) : (
                    folios.map((f) => (
                      <tr key={f.id} className={table.row}>
                        {/* Same bill-number fallback the F&B list uses — most
                            of these are recorded without a name. */}
                        <td className={`${table.td} ${table.stickyTd}`}>
                          {f.guest_name
                            || (f.bill_no && <span className="text-[color:var(--text-color)]/68">Bill No {f.bill_no}</span>)
                            || <span className="text-[color:var(--text-color)]/40">—</span>}
                        </td>
                        <td className={`${table.td} font-medium`}>{f.folio_number}</td>
                        {/* When the sale was rung up. */}
                        <td className={`${table.td} whitespace-nowrap`}>{formatDateTime(f.created_at)}</td>
                        <td className={table.td}>{money(f.total_amount)}</td>
                        <td className={table.td}>{money(f.amount_paid)}</td>
                        <td className={`${table.td} font-bold ${Number(f.balance) > 0 ? "text-red-500" : ""}`}>{money(f.balance)}{Number(f.balance) > 0 && <span className="block mt-1"><OwedOnTags account="laundry" /></span>}</td>
                        <td className={`${table.td} hidden md:table-cell`}><StatusBadge status={f.payment_status} /></td>
                        <td className={table.td}>
                          <div className={table.actions}>
                            <button onClick={() => openFolio(f)} className={btn.rowPrimary}>View / Pay</button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableScroll>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} onPage={setPage} />
      </div>

      <NonGuestCreditsPanel credits={credits} loading={loading} onRefunded={loadCredits} serviceType="laundry" />

      {selected && (
        <LaundryFolioModal
          folio={selected}
          detail={detail}
          loading={detailLoading}
          items={items}
          credits={creditsForFolio(credits, detail)}
          onApplyCredit={(creditId) => applyNonGuestCredit(creditId, selected.id)}
          onRefresh={refreshDetail}
          onClose={() => { setSelected(null); setDetail(null); }}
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
      {confirmDialog}
    </PageOrSection>
  );
}

function LaundryFolioModal({ folio, detail, loading, items, credits = [], onApplyCredit, onRefresh, onClose }) {
  // Same charge-by-charge settlement the guest and F&B views show.
  const chargeSettlement = settlementByCharge(detail?.items || [], detail?.amount_paid ?? 0);
  const [guestInfo, setGuestInfo] = useState({ guest_name: "", guest_phone: "" });
  const [charge, setCharge] = useState({ ...emptyRow });
  const [payment, setPayment] = useState(emptyPayment);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (detail) setGuestInfo({ guest_name: detail.guest_name || "", guest_phone: detail.guest_phone || "" });
  }, [detail]);

  const run = async (action) => {
    setBusy(true);
    setErr(null);
    try {
      await action();
      await onRefresh(folio.id);
    } catch (e) {
      setErr(e.response?.data?.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const validSplits = payment.splits.filter((s) => Number(s.amount) > 0);
  // Every row with an amount needs its method picked (none is preselected).
  const methodsPicked = validSplits.every((s) => s.payment_method);
  const chargeValid = charge.reference_id && Number(charge.quantity) > 0;

  return (
    <>
      <Modal onClose={onClose} title={folio.folio_number} subtitle={folio.guest_name || "Laundry sale"} size="lg" loading={loading}>
        {loading ? <LoadingSpinner size="lg" /> : detail && (
          <>
            {err && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{err}</p>}
            {note && <p className="text-blue-800 text-xl bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 w-full">{note}</p>}

            <div className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
              <Stat label="Balance" tip="laundrySales.sum.balance" value={Number(detail.balance) > 0 ? money(detail.balance) : "Settled"} danger={Number(detail.balance) > 0} />
              <Stat label="Total" tip="laundrySales.sum.total" value={money(detail.total_amount)} />
              <Stat label="Paid" tip="laundrySales.sum.paid" value={money(detail.amount_paid)} />
            </div>

            <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
              <h3 className={sectionTitle}>Charges<Tip id="laundrySales.charges" /></h3>
              {(!detail.items || detail.items.length === 0) ? (
                <p className="text-xl text-[color:var(--text-color)]/76">No charges yet.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {detail.items.map((item) => (
                    <div key={item.id} className="flex justify-between items-start gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                      <span className="min-w-0 break-words">
                        {Number(item.quantity) > 1 && <span className="font-semibold">{item.quantity} &times; </span>}
                        {item.description}
                        {item.bill_no && <span className="text-[color:var(--text-color)]/68 ml-2">&middot; Bill No {item.bill_no}</span>}
                        <span className="text-[color:var(--text-color)]/68 ml-2">&middot; {formatDateTime(item.created_at)}</span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0">
                        <StatusBadge status={chargeSettlement.get(item.id)} />
                        <span className="font-bold whitespace-nowrap">{money(item.amount)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {detail.status !== "closed" && (
                <div className="grid grid-cols-4 gap-4 max-sm:grid-cols-1 items-end mt-2">
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Clothes<Tip id="laundry.clothes" /></label>
                    <Select value={charge.reference_id} className={field.select}
                      onChange={(e) => setCharge({ ...charge, reference_id: e.target.value })}>
                      <option value="">-- Select --</option>
                      {items.map((i) => <option key={i.id} value={String(i.id)}>{i.name}</option>)}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Type<Tip id="laundry.type" /></label>
                    <Select value={charge.laundry_service_type} className={field.select}
                      onChange={(e) => setCharge({ ...charge, laundry_service_type: e.target.value })}>
                      {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Number of Items<Tip id="laundry.count" /></label>
                    <input type="number" min={1} value={charge.quantity} className={field.input}
                      onChange={(e) => setCharge({ ...charge, quantity: e.target.value })} />
                  </div>
                  <button disabled={busy || !chargeValid} className={btn.secondary}
                    onClick={() => run(async () => {
                      await addNonGuestFolioItem(folio.id, {
                        item_kind: "laundry",
                        reference_id: Number(charge.reference_id),
                        laundry_service_type: charge.laundry_service_type,
                        quantity: Number(charge.quantity),
                      });
                      setCharge({ ...emptyRow });
                    })}>
                    Add Charge
                  </button>
                </div>
              )}
            </section>

            {/* Each payment, with its receipt to print again (owner, 2026-12-04). */}
            {detail.payments?.length > 0 && (
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Payments<Tip id="laundrySales.payments" /></h3>
                <div className="flex flex-col gap-2">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="flex justify-between items-center gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                      <span className="min-w-0">
                        <span className="font-medium">Payment · {formatPaymentMethod(p.payment_method)}</span>
                        <span className="block text-base text-[color:var(--text-color)]/60">
                          <span className="font-mono">{p.payment_reference}</span>
                          {p.receipt_number && <> · Receipt #{p.receipt_number}</>} · {formatDateTime(p.payment_date)}
                        </span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0">
                        <span className="font-bold whitespace-nowrap text-green-700">{money(p.amount)}</span>
                        <button type="button" onClick={() => setReceipt({ ids: [p.id] })} className={btn.rowSecondary}>
                          Print Receipt
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
              <h3 className={sectionTitle}>Customer<Tip id="laundrySales.customer" /></h3>
              <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                <div className="flex flex-col gap-2">
                  <label className={field.label}>Name<Tip id="laundrySales.customer.name" /></label>
                  <input type="text" value={guestInfo.guest_name} className={field.input}
                    onChange={(e) => setGuestInfo({ ...guestInfo, guest_name: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label className={field.label}>Phone<Tip id="laundrySales.customer.phone" /></label>
                  <PhoneInput value={guestInfo.guest_phone} onChange={(v) => setGuestInfo({ ...guestInfo, guest_phone: v })}
                    selectClassName={field.select} inputClassName={field.input} />
                </div>
              </div>
              <button
                disabled={busy || (guestInfo.guest_name === (detail.guest_name || "") && guestInfo.guest_phone === (detail.guest_phone || ""))}
                className={`${btn.secondary} self-start`}
                onClick={() => run(() => updateNonGuestFolioGuestInfo(folio.id, guestInfo))}>
                Save Customer Info
              </button>
            </section>

            {detail.status !== "closed" && credits.length > 0 && (
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className="text-2xl font-bold text-blue-700">Credit on File<Tip id="laundrySales.creditOnFile" /></h3>
                {credits.map((c) => (
                  <div key={c.id} className="flex justify-between items-center gap-4 bg-blue-50 border border-blue-200 rounded-lg px-5 py-3 text-xl">
                    <span>
                      <span className="font-bold">{money(c.amount)}</span>
                      <span className="text-[color:var(--text-color)]/60 ml-2 font-mono text-base">{c.credit_reference}</span>
                    </span>
                    <button
                      disabled={busy}
                      className={btn.rowPrimary}
                      onClick={() => run(async () => {
                        await onApplyCredit(c.id);
                        setNote("");
                      })}
                    >
                      Apply Credit
                    </button>
                  </div>
                ))}
              </section>
            )}

            {detail.status !== "closed" && (
              <section className="flex flex-col gap-4 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Record Payment<Tip id="laundrySales.recordPayment" /></h3>
                <PaymentSplitRows splits={payment.splits} setSplits={(splits) => setPayment({ ...payment, splits })} />
                <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Receipt Number (optional)<Tip id="laundrySales.receipt" /></label>
                    <input type="text" value={payment.receipt_number} className={field.input}
                      onChange={(e) => setPayment({ ...payment, receipt_number: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Notes (optional)<Tip id="laundrySales.notes" /></label>
                    <AutoGrowTextarea value={payment.notes} className={field.textarea}
                      onChange={(e) => setPayment({ ...payment, notes: e.target.value })} />
                  </div>
                </div>
                <button disabled={busy || validSplits.length === 0 || !methodsPicked} className={`${btn.primary} self-start`}
                  onClick={() => run(async () => {
                    const result = await recordNonGuestPayment({
                      non_guest_folio_id: folio.id,
                      payments: validSplits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
                      receipt_number: payment.receipt_number.trim() || undefined,
                      notes: payment.notes.trim() || undefined,
                    });
                    setPayment(emptyPayment);
                    // An overpayment doesn't sit on the folio as a negative
                    // balance - the excess becomes a credit - so unless it
                    // is said out loud here, the bill just reads "settled"
                    // and the extra money looks like it was never taken.
                    setNote(
                      result.overpaid > 0
                        ? `Payment recorded \u2014 ${money(result.overpaid)} over the balance is kept on file as credit, and can be applied back to this bill.`
                        : "",
                    );
                    setReceipt({ ids: (result.payments || []).map((p) => p.id) });
                  })}>
                  {busy ? "Recording..." : "Record Payment"}
                </button>
              </section>
            )}
          </>
        )}
      </Modal>

      {receipt && (
        <ReceiptModal kind="non_guest" ids={receipt.ids} onClose={() => setReceipt(null)} />
      )}
    </>
  );
}

function Stat({ label, value, danger, tip }) {
  return (
    <div className="bg-[color:var(--text-color)]/5 border-1 border-gray-200 rounded-lg px-5 py-4">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">{label}{tip && <Tip id={tip} />}</p>
      <p className={`text-2xl font-bold truncate ${danger ? "text-red-600" : "text-[color:var(--black)]"}`}>{value}</p>
    </div>
  );
}
