"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminNonGuestSales.jsx (2026-09-28).
import PreviousShiftTick, { previousShiftDay } from "@/components/pms/PreviousShiftTick";
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import { menuServiceCharge } from "@/lib/pms/serviceCharge";
import { useState, useEffect, useCallback, useRef } from "react";
import { IoCartOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import PageOrSection from "@/components/pms/PageOrSection";
import StatusBadge from "@/components/pms/StatusBadge";
import NonGuestCreditsPanel from "@/components/pms/NonGuestCreditsPanel";
import { creditsForFolio } from "@/components/pms/nonGuestCredits";
import { settlementByCharge } from "@/components/pms/folioCharges";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import PaymentSplitRows, { splitsComplete } from "@/components/pms/PaymentSplitRows";
import ReceiptModal from "@/components/pms/ReceiptModal";
import PrintReceiptModal, { orderReceiptNote } from "@/components/pms/PrintReceiptModal";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import PhoneInput from "@/components/pms/PhoneInput";
import OrderItemRows from "@/components/pms/OrderItemRows";
import { btn, field, sectionTitle, table } from "@/components/pms/ui";
import { getStoredStaffRole } from "@/lib/pms/auth";
import { fetchFoodItems, fetchDrinkItems } from "@/lib/pms/api/menu-api";
import { formatPaymentMethod, formatDateTime, money } from "@/lib/pms/format";
import {
  fetchNonGuestFolios,
  fetchNonGuestFolioById,
  createNonGuestFolio,
  addNonGuestFolioItem,
  updateNonGuestFolioGuestInfo,
  closeNonGuestFolio,
  recordNonGuestPayment,
  fetchNonGuestCredits,
  fetchPendingNonGuestCredits,
  applyNonGuestCredit,
} from "@/lib/pms/api/non-guest-folios-api";
import Pagination from "@/components/pms/Pagination";
import { Tip } from "@/components/pms/Tip";
import { useDraft } from "@/lib/pms/drafts";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// bill_no lives at the order level now (one receipt number covers the whole
// order), not per row — see emptyNewFolioForm below. The single-item "Add a
// charge" form is its own order in that sense (its own receipt when
// submitted), so it keeps a bill_no of its own — see emptyItemForm.
const emptyRow = { item_kind: "food", reference_id: "", quantity: "1", is_complementary: false, is_manager: false };
const emptyNewFolioForm = { guest_name: "", guest_phone: "", bill_no: "", rows: [{ ...emptyRow }] };
const emptyItemForm = { ...emptyRow, bill_no: "" };
const emptyPaymentForm = { splits: [{ amount: "", payment_method: "" }], receipt_number: "", notes: "" };

// Renders as its own page, or as one section of a combined page - see
// PageOrSection and AdminFnbSales (2026-09-24).
export default function AdminNonGuestSalesPage({ asSection = false, hideTitle = false }) {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  // Nav already hides this page from an accountant session (see
  // adminNavItems.js) — same defense-in-depth fallback every other
  // role-gated page already has.
  const canAccess = getStoredStaffRole() !== "accountant";

  const [foodItems, setFoodItems] = useState([]);
  const [drinkItems, setDrinkItems] = useState([]);
  useEffect(() => {
    if (!canAccess) return;
    fetchFoodItems().then(setFoodItems).catch(() => {});
    fetchDrinkItems().then(setDrinkItems).catch(() => {});
    loadAllCredits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const menuFor = (kind) => (kind === "food" ? foodItems : drinkItems);
  const itemFor = (row) => menuFor(row.item_kind).find((i) => String(i.id) === String(row.reference_id));
  const isCompOrManager = (row) => row.is_complementary || row.is_manager;
  // Preview only — the backend re-resolves price/service_charge itself from
  // the same menu item at posting time, same "never trust the client"
  // reasoning as AdminFolios.jsx/AdminNonGuestSales.jsx.
  const rowAmount = (row) => {
    const item = itemFor(row);
    if (!item || isCompOrManager(row)) return 0;
    return Number(item.price) * (Number(row.quantity) || 0);
  };
  const rowServiceCharge = (row) => {
    const item = itemFor(row);
    if (!item || isCompOrManager(row)) return 0;
    return menuServiceCharge(item, Number(row.quantity) || 0);
  };

  const [successMessage, setSuccessMessage] = useState("");
  const [error, setError] = useState(null);

  // === New folio form — a folio is created the moment the first charge is
  // added, so this doubles as both "create" and "add first charge" in one
  // submit, mirroring AdminNonGuestSales.jsx's old multi-row form almost
  // exactly, minus the payment step (that's a separate action now). ===
  const [newFolio, setNewFolio] = useState(emptyNewFolioForm);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [nameCredits, setNameCredits] = useState([]);

  // Debounced, purely informational — the folio doesn't exist yet to apply
  // anything to; the actual Apply Credit action lives in the detail modal
  // below, once a real open folio for this guest exists.
  useEffect(() => {
    const name = newFolio.guest_name.trim();
    if (name.length < 2) {
      setNameCredits([]);
      return;
    }
    const timeout = setTimeout(() => {
      fetchNonGuestCredits(name).then(setNameCredits).catch(() => setNameCredits([]));
    }, 400);
    return () => clearTimeout(timeout);
  }, [newFolio.guest_name]);

  const newFolioTotal = newFolio.rows.reduce((sum, row) => sum + rowAmount(row) + rowServiceCharge(row), 0);
  // Bill No is optional — the system generates a bill number if it's
  // left blank (see PrintReceiptModal), so it's no longer required here the
  // way a docket/bill book number used to be.
  // Same rule as Guest Sales (see its rowUntouched): a line added and left
  // alone is dropped on submit instead of blocking the bill; a line someone
  // started has to be finished.
  const rowUntouched = (row) => !row.reference_id && String(row.quantity) === "1" && !row.is_complementary && !row.is_manager;
  const postableNewFolioRows = newFolio.rows.filter((row) => !rowUntouched(row));
  const newFolioRowsValid = postableNewFolioRows.length > 0
    && postableNewFolioRows.every((row) => row.reference_id && Number(row.quantity) > 0);
  const newFolioBlockReason = postableNewFolioRows.length === 0
    ? "Pick an item on at least one line."
    : "Finish the lines you started — each needs an item and a quantity of 1 or more.";

  const updateNewFolioRow = (index, patch) => {
    setNewFolio({ ...newFolio, rows: newFolio.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  };
  const addNewFolioRow = () => setNewFolio({ ...newFolio, rows: [...newFolio.rows, { ...emptyRow }] });
  const removeNewFolioRow = (index) => setNewFolio({ ...newFolio, rows: newFolio.rows.filter((_, i) => i !== index) });

  const handleCreateFolio = async () => {
    if (!newFolioRowsValid) return;
    const shiftDay = newFolio.previous_shift ? previousShiftDay() : null;
    if (!(await confirm({ question: "Open a folio for this non-guest?", details: [shiftDay ? `The sale goes on the previous shift (${shiftDay}) and its reports.` : null], confirmLabel: "Yes, open the folio" }))) return;
    try {
      setCreating(true);
      setCreateError(null);
      const result = await createNonGuestFolio({
        guest_name: newFolio.guest_name.trim() || undefined,
        guest_phone: newFolio.guest_phone.trim() || undefined,
        bill_no: newFolio.bill_no.trim() || undefined,
        previous_shift: shiftDay ? true : undefined,
        items: postableNewFolioRows.map((row) => ({
          item_kind: row.item_kind,
          reference_id: Number(row.reference_id),
          quantity: Number(row.quantity),
          is_complementary: row.is_complementary,
          is_manager: row.is_manager,
        })),
      });
      setNewFolio(emptyNewFolioForm);
      setNameCredits([]);
      loadFolios();
      // A receipt now only when there is nothing to pay; otherwise when it
      // is paid (owner, 2026-12-04).
      const note = orderReceiptNote({ total: result.total_amount });
      setSuccessMessage(note ? "Non-guest folio opened." : `Non-guest folio opened (bill no. ${result.items[0]?.bill_no}). Its receipt prints when it is paid.`);
      setTimeout(() => setSuccessMessage(""), 8000);
      if (note) {
        setPrintReceipt({
          billNo: result.items[0]?.bill_no,
          note,
          who: { guest_name: result.guest_name },
          items: result.items.map((i) => ({ description: i.description, quantity: i.quantity, line_total: Number(i.amount) + Number(i.service_charge) })),
          serviceCharge: result.items.reduce((s, i) => s + Number(i.service_charge || 0), 0),
          total: result.total_amount,
        });
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || "Failed to open non-guest folio.");
    } finally {
      setCreating(false);
    }
  };

  // === Folio list — mirrors AdminFolios.jsx's list (search/status
  // filter/pagination), replacing the old un-paginated "Today's Sales"
  // table. ===
  const [folios, setFolios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useDraft("filters:non-guest-sales:status", "all");
  const [searchInput, setSearchInput] = useDraft("filters:non-guest-sales:search-input", "");
  const [searchTerm, setSearchTerm] = useDraft("filters:non-guest-sales:search", "");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 10;

  const loadSeq = useRef(0);
  const loadFolios = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      setLoading(true);
      const params = { page, limit };
      if (searchTerm) params.search = searchTerm;
      else if (statusFilter !== "all") params.status = statusFilter;
      const result = await fetchNonGuestFolios(params);
      if (seq !== loadSeq.current) return;
      setFolios(result.data || []);
      setTotalPages(result.totalPages || 1);
      setError(null);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setError((err.response?.data?.message || "Failed to load non-guest folios.") + " Please refresh the page.");
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [page, statusFilter, searchTerm]);
  useEffect(() => { if (canAccess) loadFolios(); }, [canAccess, loadFolios]);

  // === Folio detail modal ===
  const [selectedFolio, setSelectedFolio] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [itemForm, setItemForm] = useState({ ...emptyItemForm });
  const [addingItem, setAddingItem] = useState(false);
  const [itemError, setItemError] = useState(null);
  const [guestInfoForm, setGuestInfoForm] = useState({ guest_name: "", guest_phone: "" });
  const [savingGuestInfo, setSavingGuestInfo] = useState(false);
  const [guestInfoError, setGuestInfoError] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState(null);
  const [closing, setClosing] = useState(false);
  const [folioCredits, setFolioCredits] = useState([]);
  // Every credit still on file at the branch — listed below the folios, and
  // the source the panel above works from.
  const [allCredits, setAllCredits] = useState([]);
  const loadAllCredits = async () => {
    try {
      const pending = await fetchPendingNonGuestCredits();
      setAllCredits(pending);
      return pending;
    } catch {
      setAllCredits([]);
      return [];
    }
  };
  const [applyingCreditId, setApplyingCreditId] = useState(null);
  const [transactionReceipt, setTransactionReceipt] = useState(null);
  const [printReceipt, setPrintReceipt] = useState(null);

  // Takes the folio, not just its name: a credit that came off THIS bill
  // (an overpayment on it) belongs to it whether or not the sale was ever
  // rung up under a name — which is the case the name-only lookup used to
  // miss entirely. See creditsForFolio.
  const loadFolioCredits = async (folio) => {
    const pending = await loadAllCredits();
    setFolioCredits(creditsForFolio(pending, folio));
  };

  const openFolioDetail = async (folio) => {
    setDetailLoading(true);
    setItemForm({ ...emptyItemForm });
    setItemError(null);
    setGuestInfoError(null);
    setPaymentForm(emptyPaymentForm);
    setPaymentError(null);
    try {
      const full = await fetchNonGuestFolioById(folio.id);
      setSelectedFolio(full);
      setGuestInfoForm({ guest_name: full.guest_name || "", guest_phone: full.guest_phone || "" });
      await loadFolioCredits(full);
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load non-guest folio.") + " Please refresh the page.");
    } finally {
      setDetailLoading(false);
    }
  };

  // Always called right after a mutation (add item, record payment, apply
  // credit, update guest info) has already succeeded — a network blip on
  // this GET must never surface as that action failing, so it swallows its
  // own errors rather than letting the caller's try/catch mistake a stale-
  // data refresh failure for the mutation itself failing (which would show
  // "Failed to add charge" etc. after the charge was actually posted, and
  // risk a staff member retrying and double-charging).
  const refreshSelectedFolio = async () => {
    if (!selectedFolio) return;
    try {
      const full = await fetchNonGuestFolioById(selectedFolio.id);
      setSelectedFolio(full);
      setGuestInfoForm({ guest_name: full.guest_name || "", guest_phone: full.guest_phone || "" });
      await loadFolioCredits(full);
    } catch {
      // Stale data until the next successful refresh — not worth surfacing
      // as an error for an action that already succeeded.
    }
  };

  const closeFolioDetail = () => {
    setSelectedFolio(null);
    setFolioCredits([]);
  };

  const handleUpdateGuestInfo = async () => {
    if (!selectedFolio) return;
    if (!(await confirm({ question: "Save these details on the folio?", confirmLabel: "Yes, save" }))) return;
    try {
      setSavingGuestInfo(true);
      setGuestInfoError(null);
      await updateNonGuestFolioGuestInfo(selectedFolio.id, {
        guest_name: guestInfoForm.guest_name,
        guest_phone: guestInfoForm.guest_phone,
      });
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage("Guest info updated.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setGuestInfoError(err.response?.data?.message || "Failed to update guest info.");
    } finally {
      setSavingGuestInfo(false);
    }
  };

  const itemFormValid = itemForm.reference_id && Number(itemForm.quantity) > 0;

  const handleAddItem = async () => {
    if (!selectedFolio || !itemFormValid) return;
    const shiftDay = itemForm.previous_shift ? previousShiftDay() : null;
    if (!(await confirm({ question: "Add this charge to the folio?", details: [shiftDay ? `It goes on the previous shift (${shiftDay}) and its reports.` : null], confirmLabel: "Yes, add the charge" }))) return;
    try {
      setAddingItem(true);
      setItemError(null);
      const result = await addNonGuestFolioItem(selectedFolio.id, {
        item_kind: itemForm.item_kind,
        reference_id: Number(itemForm.reference_id),
        quantity: Number(itemForm.quantity),
        bill_no: itemForm.bill_no.trim() || undefined,
        is_complementary: itemForm.is_complementary,
        is_manager: itemForm.is_manager,
        previous_shift: shiftDay ? true : undefined,
      });
      setItemForm({ ...emptyItemForm });
      await refreshSelectedFolio();
      loadFolios();
      const note = orderReceiptNote({ total: result.total });
      if (note) {
        setPrintReceipt({
          billNo: result.bill_no,
          note,
          who: { guest_name: selectedFolio.guest_name },
          items: [{ description: result.description, quantity: itemForm.quantity, line_total: result.total }],
          serviceCharge: result.service_charge,
          total: result.total,
        });
      } else {
        setSuccessMessage(`Added to the bill (bill no. ${result.bill_no}). Its receipt prints when it is paid.`);
        setTimeout(() => setSuccessMessage(""), 8000);
      }
    } catch (err) {
      setItemError(err.response?.data?.message || "Failed to add charge.");
    } finally {
      setAddingItem(false);
    }
  };

  const hasValidPaymentSplits = splitsComplete(paymentForm.splits);

  const handleRecordPayment = async () => {
    if (!selectedFolio || !hasValidPaymentSplits) return;
    if (!(await confirm({ question: "Record this payment on the folio?", confirmLabel: "Yes, record the payment" }))) return;
    try {
      setRecordingPayment(true);
      setPaymentError(null);
      const result = await recordNonGuestPayment({
        non_guest_folio_id: selectedFolio.id,
        payments: paymentForm.splits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
        receipt_number: paymentForm.receipt_number || undefined,
        notes: paymentForm.notes || undefined,
      });
      setPaymentForm(emptyPaymentForm);
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage(
        result.overpaid > 0
          ? `Payment recorded — ${money(result.overpaid)} over the balance kept on file as credit for ${selectedFolio.guest_name}.`
          : "Payment recorded.",
      );
      setTimeout(() => setSuccessMessage(""), 6000);
      setTransactionReceipt({ ids: result.payments.map((p) => p.id) });
    } catch (err) {
      setPaymentError(err.response?.data?.message || "Failed to record payment.");
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleApplyCredit = async (creditId) => {
    if (!selectedFolio) return;
    if (!(await confirm({ question: "Apply this credit to the folio?", details: ["It pays what the folio owes, up to the credit's amount."], confirmLabel: "Yes, apply it" }))) return;
    try {
      setApplyingCreditId(creditId);
      setPaymentError(null);
      await applyNonGuestCredit(creditId, selectedFolio.id);
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage("Credit applied.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setPaymentError(err.response?.data?.message || "Failed to apply credit.");
    } finally {
      setApplyingCreditId(null);
    }
  };

  // Manual safety-valve only — recordPayment/applyCredit auto-close the
  // moment balance settles, so this is rarely needed (e.g. writing off a
  // stray ₦0 folio).
  const canCloseFolio = selectedFolio && Number(selectedFolio.balance) <= 0;
  const handleCloseFolio = async () => {
    if (!selectedFolio) return;
    if (!(await confirm({ question: "Close this folio?", details: ["Nothing more can be charged or paid on it."], confirmLabel: "Yes, close it", danger: true }))) return;
    try {
      setClosing(true);
      await closeNonGuestFolio(selectedFolio.id);
      setSuccessMessage("Non-guest folio closed.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeFolioDetail();
      loadFolios();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to close non-guest folio.");
    } finally {
      setClosing(false);
    }
  };

  const hasOutstandingBalance = selectedFolio && Number(selectedFolio.balance) > 0;
  // What the money received has settled, charge by charge (display only -
  // see settlementByCharge).
  const chargeSettlement = settlementByCharge(
    selectedFolio?.items || [],
    selectedFolio?.total_received ?? selectedFolio?.amount_paid ?? 0,
  );

  if (!canAccess) {
    return (
      <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoCartOutline} title="Non-Guest Sales" tipId="nonGuestSales.page" dataComponent="AdminNonGuestSales">
        <p className="text-2xl text-[color:var(--text-color)]/68">
          You don't have permission to view this page.
        </p>
      </PageOrSection>
    );
  }

  return (
    <PageOrSection asSection={asSection} hideTitle={hideTitle} icon={IoCartOutline} title="Non-Guest Sales" tipId="nonGuestSales.page" dataComponent="AdminNonGuestSales">
      <p className="text-xl text-[color:var(--text-color)]/76">
        Record a food/drink order for someone who isn't a hotel guest — name is optional. Payment can be recorded now or later; it closes out automatically once the balance is settled.
      </p>

      {error && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{error}</p>}
      {successMessage && <p className="text-green-700 text-xl bg-green-50 border border-green-200 rounded-lg px-4 py-3 w-full">{successMessage}</p>}

      {/* ==== New folio form ==== */}
      <div className="w-full flex flex-col gap-4 bg-(--card) rounded-xl border border-(--accent-2) p-6">
        <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">New Non-Guest Order<Tip id="nonGuestSales.newOrder" /></p>
        {createError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{createError}</p>}

        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-2">
            <label className={field.label}>Guest Name (optional)<Tip id="nonGuestSales.name" /></label>
            <input
              type="text"
              placeholder="Not needed to order — add it if the bill might go unpaid a while"
              value={newFolio.guest_name}
              onChange={(e) => setNewFolio({ ...newFolio, guest_name: e.target.value })}
              className={field.input}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Guest Phone (optional)<Tip id="nonGuestSales.phone" /></label>
            <PhoneInput
              value={newFolio.guest_phone}
              onChange={(v) => setNewFolio({ ...newFolio, guest_phone: v })}
              selectClassName={field.select}
              inputClassName={field.input}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Bill No (optional)<Tip id="nonGuestSales.billNo" /></label>
            <input
              type="text"
              placeholder="Leave blank to have the system generate one"
              value={newFolio.bill_no}
              onChange={(e) => setNewFolio({ ...newFolio, bill_no: e.target.value })}
              className={field.input}
            />
          </div>
        </div>
        <p className="text-lg text-[color:var(--text-color)]/60">
          One bill number covers the whole order — leave it blank and the system fills one in.
        </p>

        {nameCredits.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-5 py-4 text-blue-700 text-xl">
            {newFolio.guest_name.trim()} has {money(nameCredits.reduce((s, c) => s + Number(c.amount), 0))} in credit from a previous visit — it can be applied once this order is opened.
          </div>
        )}

        <OrderItemRows
          rows={newFolio.rows}
          onUpdate={updateNewFolioRow}
          onRemove={removeNewFolioRow}
          onAdd={addNewFolioRow}
          menuFor={menuFor}
          itemFor={itemFor}
          rowAmount={rowAmount}
          rowServiceCharge={rowServiceCharge}
          showManagerToggle
        />

        <div className="flex justify-between items-center border-t border-(--accent-2) pt-4">
          <span className="text-xl font-bold uppercase tracking-wide text-[color:var(--text-color)]/68">Total<Tip id="nonGuestSales.total" /></span>
          <span className="text-2xl font-bold">{money(newFolioTotal)}</span>
        </div>

        <PreviousShiftTick id="nonguest-previous-shift" checked={newFolio.previous_shift} onChange={(v) => setNewFolio({ ...newFolio, previous_shift: v })} />

        <button
          onClick={handleCreateFolio}
          disabled={creating || !newFolioRowsValid}
          className={`${btn.primary} self-start`}
        >
          {creating ? "Opening..." : "Open Folio"}
        </button>
        {/* Never leave a disabled button unexplained. */}
        {!newFolioRowsValid && !creating && (
          <p className="text-lg text-[color:var(--text-color)]/68">{newFolioBlockReason}</p>
        )}
      </div>

      {/* ==== Folio list ==== */}
      <div className="flex gap-3 text-xl flex-wrap items-center w-full">
        {[
          { key: "all", label: "All" },
          { key: "open", label: "Open" },
          { key: "closed", label: "Closed" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => { setStatusFilter(t.key); setSearchInput(""); setSearchTerm(""); setPage(1); }}
            className={`px-6 py-3 rounded-lg font-bold cursor-pointer transition-all ${!searchTerm && statusFilter === t.key ? "bg-[color:var(--emphasis)] text-white" : "bg-black/4 text-[color:var(--text-color)] hover:bg-black/8"}`}
          >
            {t.label}
          </button>
        ))}
        <form
          onSubmit={(e) => { e.preventDefault(); setSearchTerm(searchInput); setPage(1); }}
          className="flex gap-2 items-center ml-auto"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by folio #, bill no, or guest name"
            className={`${field.input} w-auto text-xl!`}
          />
          <button type="submit" className={btn.secondary}>Search</button>
          {searchTerm && (
            <button type="button" onClick={() => { setSearchInput(""); setSearchTerm(""); setPage(1); }} className={btn.rowSecondary}>
              Clear
            </button>
          )}
        </form>
      </div>

      <div className={table.card}>
        <TableScroll>
          <table className={table.el}>
            <thead>
              <tr className={table.headRow}>
                <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="nonGuestSales.col.guest" /></th>
                <th className={table.th}>Folio #<Tip id="nonGuestSales.col.folio" /></th>
                <th className={table.th}>Date &amp; Time<Tip id="nonGuestSales.col.dateTime" /></th>
                <th className={table.th}>Total<Tip id="nonGuestSales.col.total" /></th>
                <th className={table.th}>Paid<Tip id="nonGuestSales.col.paid" /></th>
                <th className={table.th}>Balance<Tip id="nonGuestSales.col.balance" /></th>
                <th className={`${table.th} hidden md:table-cell`}>Payment Status<Tip id="nonGuestSales.col.status" /></th>
                <th className={table.th}>Actions<Tip id="nonGuestSales.col.actions" /></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
              ) : folios.length === 0 ? (
                <tr><td colSpan={8} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">{searchTerm ? "No non-guest folios match that search." : "No non-guest folios yet."}</td></tr>
              ) : (
                folios.map((f) => (
                  <tr key={f.id} className={table.row}>
                    {/* Most of these folios are opened without a name, so
                        fall back to the bill number the order was written on
                        — that is what staff actually track a nameless order
                        by, and what the folio search already matches. */}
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
                    <td className={`${table.td} font-bold ${Number(f.balance) > 0 ? "text-red-500" : ""}`}>{money(f.balance)}{Number(f.balance) > 0 && <span className="block mt-1"><OwedOnTags account="fnb" /></span>}</td>
                    <td className={`${table.td} hidden md:table-cell`}><StatusBadge status={f.payment_status} /></td>
                    <td className={table.td}>
                      <div className={table.actions}>
                        <button onClick={() => openFolioDetail(f)} className={btn.rowPrimary}>View</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableScroll>
      </div>

      {/* Right under the sales it pages (2026-09-28) - it used to sit below
          the credits panel, where it read as nobody's pager. */}
      <Pagination page={page} totalPages={totalPages} onPage={setPage} className="-mt-4" />

      <NonGuestCreditsPanel credits={allCredits} loading={loading} onRefunded={loadAllCredits} serviceType="fnb" />

      {/* ==== Folio Detail Modal ==== */}
      {(selectedFolio || detailLoading) && (
        <Modal
          onClose={closeFolioDetail}
          loading={detailLoading || !selectedFolio}
          title={selectedFolio?.folio_number || ""}
          subtitle={selectedFolio ? selectedFolio.guest_name : ""}
          badge={selectedFolio && <StatusBadge status={selectedFolio.payment_status} />}
          size="lg"
          footer={selectedFolio && (
            <>
              <button onClick={closeFolioDetail} className={btn.secondary}>Close</button>
              {selectedFolio.status !== "closed" && (
                <button
                  onClick={handleCloseFolio}
                  disabled={!canCloseFolio || closing}
                  className={btn.primary}
                  title={!canCloseFolio ? "Settle the full balance before closing" : ""}
                >
                  {closing ? "Closing..." : "Close Folio"}
                </button>
              )}
            </>
          )}
        >
          {detailLoading || !selectedFolio ? (
            <LoadingSpinner size="lg" />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4">
                <SummaryStat label="Total Charged" tip="nonGuestSales.sum.charged" value={money(selectedFolio.total_amount)} />
                <SummaryStat label="Total Paid" tip="nonGuestSales.sum.paid" value={money(selectedFolio.amount_paid)} />
                <SummaryStat
                  label="Balance Due"
                  tip="nonGuestSales.sum.balance"
                  value={hasOutstandingBalance ? money(selectedFolio.balance) : "Settled"}
                  tone={hasOutstandingBalance ? "danger" : "success"}
                />
              </div>

              {/* Guest info — optional, addable/changeable any time (open or
                  closed), typically once it's clear this folio needs to be
                  traced back to a person: an unpaid balance, or a credit
                  from an overpayment. */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Guest Info (optional)<Tip id="nonGuestSales.guestInfo" /></h3>
                {guestInfoError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{guestInfoError}</p>}
                <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Guest Name<Tip id="nonGuestSales.guestInfo.name" /></label>
                    <input
                      type="text"
                      value={guestInfoForm.guest_name}
                      onChange={(e) => setGuestInfoForm({ ...guestInfoForm, guest_name: e.target.value })}
                      className={field.input}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Guest Phone<Tip id="nonGuestSales.guestInfo.phone" /></label>
                    <PhoneInput
                      value={guestInfoForm.guest_phone}
                      onChange={(v) => setGuestInfoForm({ ...guestInfoForm, guest_phone: v })}
                      selectClassName={field.select}
                      inputClassName={field.input}
                    />
                  </div>
                </div>
                <button
                  onClick={handleUpdateGuestInfo}
                  disabled={savingGuestInfo || (guestInfoForm.guest_name === (selectedFolio.guest_name || "") && guestInfoForm.guest_phone === (selectedFolio.guest_phone || ""))}
                  className={`${btn.secondary} self-start`}
                >
                  {savingGuestInfo ? "Saving..." : "Save Guest Info"}
                </button>
              </section>

              {/* Charges */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Charges<Tip id="nonGuestSales.charges" /></h3>
                {(!selectedFolio.items || selectedFolio.items.length === 0) ? (
                  <p className="text-xl text-[color:var(--text-color)]/76">No charges yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {selectedFolio.items.map((item) => (
                      <div key={item.id} className="flex justify-between items-start gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                        <span className="capitalize min-w-0 break-words">
                          {item.description}
                          {item.bill_no && <span className="text-[color:var(--text-color)]/68 ml-2">· Bill No {item.bill_no}</span>}
                          <span className="text-[color:var(--text-color)]/68 ml-2">· {formatDateTime(item.created_at)}</span>
                          {Number(item.service_charge) > 0 && <span className="text-[color:var(--text-color)]/68 ml-2">· Service Charge {money(item.service_charge)}</span>}
                          {(item.is_manager || item.is_complementary) && (
                            <span className="ml-2"><StatusBadge status={item.is_manager ? "manager" : "complementary"} /></span>
                          )}
                        </span>
                        <span className="flex items-center gap-3 shrink-0">
                          <StatusBadge status={chargeSettlement.get(item.id)} />
                          <span className="font-bold whitespace-nowrap">{money(Number(item.amount) + Number(item.service_charge))}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedFolio.status !== "closed" && (
                  <div className="flex flex-col gap-4 mt-2">
                    {itemError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{itemError}</p>}
                    <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">Add a charge<Tip id="nonGuestSales.addCharge" /></p>
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Kind<Tip id="nonGuestSales.kind" /></label>
                        <Select
                          value={itemForm.item_kind}
                          onChange={(e) => setItemForm({ ...itemForm, item_kind: e.target.value, reference_id: "", is_complementary: false, is_manager: false })}
                          className={field.select}
                        >
                          <option value="food">Food</option>
                          <option value="drink">Drink</option>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Item<Tip id="nonGuestSales.item" /></label>
                        <Select value={itemForm.reference_id} onChange={(e) => setItemForm({ ...itemForm, reference_id: e.target.value })} className={field.select}>
                          <option value="">Select an item</option>
                          {menuFor(itemForm.item_kind).map((i) => <option key={i.id} value={i.id}>{i.name} — {money(i.price)}</option>)}
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Quantity<Tip id="nonGuestSales.quantity" /></label>
                        <input type="number" min="1" value={itemForm.quantity} onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })} className={field.input} />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Bill No (optional)<Tip id="nonGuestSales.itemBillNo" /></label>
                        <input
                          type="text"
                          placeholder="Leave blank to have the system generate one"
                          value={itemForm.bill_no}
                          onChange={(e) => setItemForm({ ...itemForm, bill_no: e.target.value })}
                          className={field.input}
                        />
                      </div>
                    </div>
                    <div className="flex gap-6 flex-wrap items-center">
                      <label className="flex items-center gap-2 text-xl cursor-pointer">
                        <input
                          type="checkbox"
                          checked={itemForm.is_complementary || itemForm.is_manager}
                          disabled={itemForm.is_manager}
                          onChange={(e) => setItemForm({ ...itemForm, is_complementary: e.target.checked })}
                          className="w-5 h-5 cursor-pointer"
                        />
                        Complementary
                        <Tip id="nonGuestSales.complementary" />
                      </label>
                      <label className="flex items-center gap-2 text-xl cursor-pointer">
                        <input
                          type="checkbox"
                          checked={itemForm.is_manager}
                          onChange={(e) => setItemForm({ ...itemForm, is_manager: e.target.checked, is_complementary: e.target.checked ? true : itemForm.is_complementary })}
                          className="w-5 h-5 cursor-pointer"
                        />
                        For Manager
                        <Tip id="nonGuestSales.forManager" />
                      </label>
                    </div>
                    {Number(rowServiceCharge(itemForm)) > 0 && (
                      <p className="text-lg text-[color:var(--text-color)]/60">Service Charge: {money(rowServiceCharge(itemForm))}</p>
                    )}
                    <PreviousShiftTick id="nonguest-item-previous-shift" checked={itemForm.previous_shift} onChange={(v) => setItemForm({ ...itemForm, previous_shift: v })} />
                    <button onClick={handleAddItem} disabled={addingItem || !itemFormValid} className={`${btn.secondary} self-start`}>
                      {addingItem ? "Adding..." : "Add Charge"}
                    </button>
                  </div>
                )}
              </section>

              {/* Payments */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Payments<Tip id="nonGuestSales.payments" /></h3>
                {(!selectedFolio.payments || selectedFolio.payments.length === 0) ? (
                  <p className="text-xl text-[color:var(--text-color)]/76">No payments recorded yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {selectedFolio.payments.map((p) => (
                      <div key={p.id} className="flex justify-between items-center gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                        <div className="min-w-0">
                          <span className="font-medium">Payment · {formatPaymentMethod(p.payment_method)}</span>
                          {p.notes && <span className="text-[color:var(--text-color)]/68 ml-2">· {p.notes}</span>}
                          <span className="block text-base text-[color:var(--text-color)]/60">
                            <span className="font-mono">{p.payment_reference}</span>
                            {p.receipt_number && <> · Receipt #{p.receipt_number}</>} · {formatDateTime(p.payment_date)}
                          </span>
                        </div>
                        <span className="flex items-center gap-3 shrink-0">
                          <span className="font-bold whitespace-nowrap text-green-700">{money(p.amount)}</span>
                          {/* Any payment's receipt, again, any time (owner, 2026-12-04). */}
                          <button type="button" onClick={() => setTransactionReceipt({ ids: [p.id] })} className={btn.rowSecondary}>
                            Print Receipt
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedFolio.status !== "closed" && (
                  <div className="flex flex-col gap-4 mt-2">
                    {paymentError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{paymentError}</p>}
                    <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">
                      Record a payment{hasOutstandingBalance ? ` — balance due: ${money(selectedFolio.balance)}` : ""}
                      <Tip id="nonGuestSales.recordPayment" />
                    </p>
                    <PaymentSplitRows splits={paymentForm.splits} setSplits={(splits) => setPaymentForm({ ...paymentForm, splits })} />
                    <p className="text-lg text-[color:var(--text-color)]/60">
                      If the guest pays more than the balance and no change is available, enter the full amount received — the excess is automatically kept on file as credit for {selectedFolio.guest_name}.
                    </p>
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Receipt Number<Tip id="nonGuestSales.receipt" /></label>
                        <input
                          type="text"
                          value={paymentForm.receipt_number}
                          onChange={(e) => setPaymentForm({ ...paymentForm, receipt_number: e.target.value })}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Remarks<Tip id="nonGuestSales.remarks" /></label>
                        <AutoGrowTextarea
                          value={paymentForm.notes}
                          onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                          className={field.textarea}
                        />
                      </div>
                    </div>
                    <button onClick={handleRecordPayment} disabled={recordingPayment || !hasValidPaymentSplits} className={`${btn.success} self-start`}>
                      {recordingPayment ? "Recording..." : "Record Payment"}
                    </button>
                  </div>
                )}

                {selectedFolio.status !== "closed" && folioCredits.length > 0 && (
                  <div className="flex flex-col gap-3 mt-2 border-t border-(--accent-2) pt-6">
                    <p className="text-lg font-semibold uppercase tracking-wide text-blue-700">Credit on File for {selectedFolio.guest_name}<Tip id="nonGuestSales.creditOnFile" /></p>
                    {folioCredits.map((c) => (
                      <div key={c.id} className="flex justify-between items-center gap-4 bg-blue-50 border border-blue-200 rounded-lg px-5 py-3 text-xl">
                        <span>
                          <span className="font-bold">{money(c.amount)}</span>
                          <span className="text-[color:var(--text-color)]/60 ml-2 font-mono text-base">{c.credit_reference}</span>
                        </span>
                        <button
                          onClick={() => handleApplyCredit(c.id)}
                          disabled={applyingCreditId === c.id}
                          className={btn.rowPrimary}
                        >
                          {applyingCreditId === c.id ? "Applying..." : "Apply Credit"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </Modal>
      )}

      {transactionReceipt && <ReceiptModal kind="non_guest" ids={transactionReceipt.ids} onClose={() => setTransactionReceipt(null)} />}

      {printReceipt && (
        <PrintReceiptModal
          billNo={printReceipt.billNo}
          who={printReceipt.who}
          items={printReceipt.items}
          serviceCharge={printReceipt.serviceCharge}
          total={printReceipt.total}
          note={printReceipt.note}
          onClose={() => setPrintReceipt(null)}
        />
      )}
      {confirmDialog}
    </PageOrSection>
  );
}

function SummaryStat({ label, value, tone, tip }) {
  const valueColor =
    tone === "danger" ? "text-red-600" : tone === "success" ? "text-green-700" : "text-[color:var(--black)]";
  return (
    <div className="bg-[color:var(--text-color)]/5 border-1 border-gray-200 rounded-lg px-5 py-4">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">{label}{tip && <Tip id={tip} />}</p>
      <p className={`text-2xl font-bold ${valueColor} truncate`}>{value}</p>
    </div>
  );
}
