"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminFolios.jsx (2026-09-28).
import { useDraft } from "@/lib/pms/drafts";
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import Toast from "@/components/pms/Toast";
import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "@/lib/pms/router";
import { IoClose, IoReceiptOutline, IoTimeOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import StatusBadge from "@/components/pms/StatusBadge";
import { ACCOUNTS, ACCOUNT_LABELS, CHARGE_TYPE_LABELS, chargedToRoom, settlementByAccount } from "@/components/pms/folioCharges";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import { btn, field, filter, page as pageUi, sectionTitle, table } from "@/components/pms/ui";
import LoyaltyPanel from "@/components/pms/LoyaltyPanel";
import { useWebSocketContext } from "@/components/pms/live/PmsLive";
import ReceiptModal from "@/components/pms/ReceiptModal";
import RefundCreditModal from "@/components/pms/RefundCreditModal";
import CorrectRateDialog from "@/components/pms/CorrectRateDialog";
import MoneyInput from "@/components/pms/MoneyInput";
import CopyIconButton from "@/components/pms/CopyIconButton";
import PaymentSplitRows, { splitsComplete } from "@/components/pms/PaymentSplitRows";
import RoomStatusTag from "@/components/pms/RoomStatusTag";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import { canRefund, canTransferCredit, getStoredStaffRole } from "@/lib/pms/auth";
import { fetchAlerts } from "@/lib/pms/api/alerts-api";
import { markOtaSettlementPaid, createOtaSettlement, updateOtaSettlement, previewOtaAmount } from "@/lib/pms/api/ota-api";
import { fetchAuditEntryForLine } from "@/lib/pms/api/audit-log-api";
import { canOpen } from "@/components/pms/pmsNavItems";
import { fetchInHouse } from "@/lib/pms/api/front-office-api";
import { formatPaymentMethod, money, formatDate, formatDateTime, PAYMENT_METHODS } from "@/lib/pms/format";
import DateInput from "@/components/pms/DateInput";
import { adjustmentProblem, adjustmentMax } from "@/lib/pms/validation";
import { AbbrLabel } from "@/components/pms/InfoTip";
import { addDaysISO } from "@/lib/pms/dates";
import {
  fetchFolios,
  fetchPendingFolios,
  fetchOverdueFolios,
  fetchFolioById,
  addFolioItem,
  closeFolio,
  reopenFolio,
  recordPayment,
  recordRefund,
  refundDeposit,
  fetchGuestCredit,
  applyDeposit,
  transferDepositCredit,
} from "@/lib/pms/api/folios-api";
import GuestName from "@/components/pms/GuestName";
import { withGuestTags } from "@/lib/pms/guest-tags";
import Pagination from "@/components/pms/Pagination";
import { Tip } from "@/components/pms/Tip";
import FilterBar, { FilterField } from "@/components/pms/FilterBar";
import { startWalkInFor } from "@/components/pms/pages/AdminCheckIns";
import SectionHeading from "@/components/pms/SectionHeading";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";

// No laundry: it is posted from Laundry Sales, a garment at a time and
// priced from the laundry list, and the server refuses a laundry charge
// with no garment (owner, 2026-09-28).
// Late Check-Out and Early Check-In (owner, 2026-11-26): fees with their own
// Manifest columns, on the Room account.
const CHARGE_TYPES = ["room_charge", "late_checkout", "early_checkin", "penalty", "adjustment", "correction"];

// Food/drink moved to the dedicated Guest Sales page (AdminGuestSales.jsx —
// a guest picker plus the printed receipt, instead of hunting for a folio
// here first) — waitron has nothing left to post on this page, so
// their charge-type list is empty rather than special-cased; the "Add a
// charge" form's own item_type guard (see handleAddItem) already refuses to
// submit with nothing selected, so a waitstaff account that still finds
// this page via a direct link or an old bookmark can't post anything from
// it. Receptionist/manager/developer are unaffected — they never touched
// food/drink here anyway.
const allowedChargeTypesForRole = (role) => {
  if (role === "waitron") return [];
  return CHARGE_TYPES;
};

// Both tax and discount can be either a percentage of the charge amount or
// a flat figure, picked via tax_mode/discount_mode.
// account: which folio account an adjustment or correction is for (backend
// phase-103) - asked only on a folio that settles by account.
const emptyItemForm = { description: "", amount: "", negative_amount: "", tax: "0", tax_mode: "fixed", discount: "0", discount_mode: "percentage", item_type: "", notes: "", date: "", account: "" };
// tax_mode/tax and discount_mode/discount mirror the Add-a-Charge item form
// above — posted together as one 'adjustment' folio item (the same
// mechanism already used to discount/correct an already-posted charge, see
// the Adjustment type's own help text below) right before the payment
// itself is recorded, so the payment posts against the already-adjusted
// balance.
const emptyPaymentForm = {
  splits: [{ amount: "", payment_method: "" }], receipt_number: "", notes: "",
  tax_mode: "fixed", tax: "", discount_mode: "percentage", discount: "",
  // What it pays for - Room, F&B or Laundry (backend phase-103).
  account: "",
};
const emptyRefundForm = { amount: "", payment_method: "", receipt_number: "", notes: "", account: "" };

// id set means the form is adjusting that settlement's nights rather than
// adding a range. touched means someone has actually moved the nights, which
// is what allows the amount to be re-quoted (see the preview effect).
const EMPTY_OTA_FORM = { open: false, id: null, start: "", end: "", breakfast: false, amount: "", touched: false };

// A list row's balance: what is owed on any account on a folio that settles
// by account (backend phase-103) - room credit never nets off unpaid F&B -
// and its balance on an old-way folio.
const rowBalance = (f) => (f.settles_by_account && f.owing != null && Number(f.owing) > 0 ? Number(f.owing) : Number(f.balance));

export default function AdminFoliosPage() {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  // Waitstaff only ever posts charges to a folio still open for business
  // (closed folios reject new items — see FoliosService.addFolioItem), so
  // their view of this page is locked to exactly that slice: no tab/status
  // switching. Nobody makes a folio here by hand - confirming a booking opens
  // one (owner, 2026-10-02: the "+ Create Folio" button is gone).
  const staffRole = getStoredStaffRole();
  const isWaitstaffSession = staffRole === "waitron";
  // The accountant reads every folio but changes nothing here - except paying
  // a guest's credit back (Accounting, Step 4). The server refuses the rest.
  const readOnly = staffRole === "accountant";
  // A charge or payment line opens its Audit Trail entry (owner, 2026-10-09) -
  // for whoever may open the Audit Trail (manager, accountant).
  const navigate = useNavigate();
  const linesOpenTrail = canOpen(staffRole, "audit-trail");
  const [trailNote, setTrailNote] = useState(null);
  const openLineInTrail = async (type, id) => {
    if (!linesOpenTrail) return;
    setTrailNote(null);
    try {
      const found = await fetchAuditEntryForLine(type, id);
      if (found?.id) navigate(`/pms/audit-trail?entry=${found.id}&from=${found.day}&to=${found.day}`);
      else setTrailNote("No Audit Trail entry was found for that line - it may be older than the trail.");
    } catch (err) {
      setTrailNote(err.message || "Could not open the Audit Trail.");
    }
  };
  // Its own small button, never the whole line (owner, 2026-11-25: "I'm
  // looking at a folio, and all of a sudden, the screen switches to another
  // page" - a tap on a line while scrolling looked the entry up and then
  // jumped to the Audit Trail a moment later).
  const trailButton = (type, id) =>
    linesOpenTrail ? (
      <button
        type="button"
        onClick={() => openLineInTrail(type, id)}
        title="Open this line in the Audit Trail"
        aria-label="Open this line in the Audit Trail"
        className="shrink-0 p-1.5 rounded-md text-(--text-color)/55 hover:text-(--emphasis) hover:bg-black/5 cursor-pointer"
      >
        <IoTimeOutline size={20} aria-hidden="true" />
      </button>
    ) : null;

  const [subTab, setSubTab] = useDraft("filters:folios:tab", "all");
  const [statusFilter, setStatusFilter] = useDraft("filters:folios:status", isWaitstaffSession ? "open" : "all");
  const [searchInput, setSearchInput] = useDraft("filters:folios:search-input", "");
  const [searchTerm, setSearchTerm] = useDraft("filters:folios:search", "");
  const [folios, setFolios] = useState([]);
  const [guestCredits, setGuestCredits] = useState(null);
  const [creditDueError, setCreditDueError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 10;

  const [selectedFolio, setSelectedFolio] = useState(null);
  // An in-house stay whose rate a manager is correcting (owner, 2026-12-06).
  const [rateCorrectionFor, setRateCorrectionFor] = useState(null);
  // Which one is open is kept like a draft, so leaving the page and coming
  // back lands on it again (owner, 2026-12-02).
  const [keptFolioId, setKeptFolioId] = useDraft("dialog:folio", null);
  const [detailLoading, setDetailLoading] = useState(false);
  // Deep-linked from the Audit Trail page's "View folio" link
  // (?highlight_payment_id=) — scrolls the specific payment/refund row into
  // view once the folio modal's payments list exists in the DOM. Same
  // pattern as AdminRooms.jsx's highlightRoomInventoryId.
  const [highlightPaymentId, setHighlightPaymentId] = useState(null);
  const highlightedPaymentRef = useRef(null);
  useEffect(() => {
    if (highlightPaymentId && highlightedPaymentRef.current) {
      highlightedPaymentRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightPaymentId, selectedFolio]);
  const allowedChargeTypes = allowedChargeTypesForRole(staffRole);
  const resetItemForm = () => ({ ...emptyItemForm, item_type: allowedChargeTypes[0] || "" });

  const [itemForm, setItemForm] = useState(resetItemForm);
  const [addingItem, setAddingItem] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState(null);
  const [reopening, setReopening] = useState(false);

  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState(null);

  const [refundForm, setRefundForm] = useState(emptyRefundForm);
  const [recordingRefund, setRecordingRefund] = useState(false);
  const [refundError, setRefundError] = useState(null);

  // Shown right after recording a payment/refund so the reference number is
  // on screen long enough to write down or copy — not an auto-fading toast.
  const [transactionReceipt, setTransactionReceipt] = useState(null);

  // Guards against a slower, stale request (e.g. the initial "all" fetch on
  // mount) resolving *after* a newer one (e.g. the deep-link effect below
  // switching to "pending") and overwriting its correct data — a real race,
  // not just theoretical: a server restart mid-request is exactly the kind
  // of variable latency that makes the older request finish last.
  const loadSeq = useRef(0);
  const loadFolios = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      setLoading(true);
      // The Credit Due tab has its own feed below; don't fetch folios for it.
      if (subTab === "credits" && !searchTerm.trim()) {
        setLoading(false);
        return;
      }
      let nextFolios, nextTotalPages;
      if (searchTerm.trim()) {
        // A search by folio number or payment reference overrides
        // subTab/statusFilter entirely — it's a different question ("where
        // is this specific folio/transaction?") than "what's in this list
        // right now?".
        const result = await fetchFolios({ search: searchTerm.trim(), page, limit });
        nextFolios = result.data || [];
        nextTotalPages = result.totalPages || 1;
      } else if (subTab === "pending") {
        const result = await fetchPendingFolios();
        nextFolios = Array.isArray(result) ? result : [];
        nextTotalPages = 1;
      } else if (subTab === "overdue") {
        const result = await fetchOverdueFolios();
        nextFolios = Array.isArray(result) ? result : [];
        nextTotalPages = 1;
      } else {
        const params = { page, limit };
        if (statusFilter !== "all") params.status = statusFilter;
        const result = await fetchFolios(params);
        nextFolios = result.data || [];
        nextTotalPages = result.totalPages || 1;
      }
      if (seq !== loadSeq.current) return; // a newer request has since started — discard this stale one
      setFolios(nextFolios);
      setTotalPages(nextTotalPages);
      setError(null);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setError((err.response?.data?.message || "Failed to load folios.") + " Please refresh the page.");
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [subTab, statusFilter, searchTerm, page]);

  useEffect(() => { loadFolios(); }, [loadFolios]);
  useEffect(() => setPage(1), [subTab, statusFilter, searchTerm]);

  // Credit Due is not a folio balance list: these are completed stays the
  // hotel still owes money back on. It uses the same live Alerts feed the
  // sidebar badge counts, so the tab's number and its rows can never differ.
  useEffect(() => {
    if (subTab !== "credits" || searchTerm.trim()) return undefined;
    let cancelled = false;
    setGuestCredits(null);
    setCreditDueError(null);
    fetchAlerts().then(
      (data) => !cancelled && setGuestCredits(data?.guest_credits || []),
      (err) => !cancelled && setCreditDueError(err.response?.data?.message || "Could not load the guest credits."),
    );
    return () => { cancelled = true; };
  }, [subTab, searchTerm]);

  // Re-fetch whenever the socket (re)connects — e.g. after a backend
  // restart — so a page left open doesn't keep showing a load failure or
  // stale data once the connection is actually back. Same pattern already
  // used in AdminOverview.jsx/AdminRooms.jsx.
  const { isConnected, alertCounts } = useWebSocketContext();
  useEffect(() => {
    if (!isConnected) return;
    loadFolios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  const openFolioDetail = async (folio) => {
    setDetailLoading(true);
    setItemForm(resetItemForm());
    setPaymentForm(emptyPaymentForm);
    setPaymentError(null);
    setRefundForm(emptyRefundForm);
    setRefundError(null);
    try {
      const full = await fetchFolioById(folio.id);
      setSelectedFolio(full);
      setKeptFolioId(full.id);
    } catch (err) {
      setKeptFolioId(null);
      setError((err.response?.data?.message || "Failed to load folio.") + " Please refresh the page.");
    } finally {
      setDetailLoading(false);
    }
  };

  // Always called right after a mutation (add charge, record payment/refund,
  // close folio) has already succeeded — a network blip on this GET must
  // never surface as that action failing, so it swallows its own errors
  // rather than letting the caller's try/catch mistake a stale-data refresh
  // failure for the mutation itself failing (which would show "Failed to
  // add charge" etc. after the charge was actually posted, and risk a staff
  // member retrying and double-charging).
  const refreshSelectedFolio = async () => {
    if (!selectedFolio) return;
    try {
      const full = await fetchFolioById(selectedFolio.id);
      setSelectedFolio(full);
    } catch {
      // Stale data until the next successful refresh — not worth surfacing
      // as an error for an action that already succeeded.
    }
  };

  // A corrected rate re-prices the posted nights and moves the bill, so the
  // open folio is re-read rather than left showing the old figures.
  const handleRateCorrected = (result) => {
    setRateCorrectionFor(null);
    setSuccessMessage(`Rate corrected for ${result.guest_name}: ${money(result.old_room_rate)} → ${money(result.new_room_rate)} a room a night.`);
    setTimeout(() => setSuccessMessage(""), 6000);
    refreshSelectedFolio();
  };

  const closeFolioDetail = () => {    setSelectedFolio(null);
    setKeptFolioId(null);
    setItemForm(resetItemForm());
    setPaymentForm(emptyPaymentForm);
    setPaymentError(null);
    setRefundForm(emptyRefundForm);
    setRefundError(null);
  };

  // Lets other pages deep-link straight into a filtered view or a specific
  // guest's folio — e.g. the Overview page's "Outstanding" card links to
  // ?tab=pending, checking a guest in redirects to ?reservation_id=123 so a
  // payment can be recorded right away, and the Audit Trail page's "View
  // folio" links use ?folio_id=123 directly (the id is already known there,
  // no need to look it up like the reservation_id case does).
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const tab = searchParams.get("tab");
    if (!isWaitstaffSession && (tab === "pending" || tab === "overdue" || tab === "all")) {
      setSubTab(tab);
    }
    const reservationId = searchParams.get("reservation_id");
    if (reservationId) {
      fetchFolios({ reservation_id: Number(reservationId) })
        .then((result) => {
          const folio = result?.data?.[0];
          if (folio) openFolioDetail(folio);
        })
        .catch(() => {});
    }
    const folioId = searchParams.get("folio_id");
    if (folioId) {
      openFolioDetail({ id: Number(folioId) });
    }
    const highlightPaymentIdParam = searchParams.get("highlight_payment_id");
    if (highlightPaymentIdParam) {
      setHighlightPaymentId(Number(highlightPaymentIdParam));
    }
    if (!reservationId && !folioId && keptFolioId) openFolioDetail({ id: keptFolioId });
    if (tab || reservationId || folioId) setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A folio that settles by account (backend phase-103).
  const byAccount = Boolean(selectedFolio?.accounts);
  // An adjustment or correction on a folio that settles by account says
  // which account it changes (owner, 2026-11-25: picked each time).
  const chargeNeedsAccount = byAccount && (itemForm.item_type === "adjustment" || itemForm.item_type === "correction");
  const handleAddItem = async () => {
    const hasPositive = String(itemForm.amount ?? "").trim() !== "";
    const hasNegative = String(itemForm.negative_amount ?? "").trim() !== "";
    if (!selectedFolio || !itemForm.item_type || !itemForm.description || (!hasPositive && !hasNegative)) return;
    if (hasPositive && hasNegative) {
      setError("Enter either a normal amount or a negative amount, not both.");
      return;
    }
    const magnitude = hasNegative ? Math.abs(Number(itemForm.negative_amount)) : Number(itemForm.amount);
    if (!(magnitude > 0)) {
      setError("Enter an amount greater than zero.");
      return;
    }
    // The negative box takes a plain amount and turns it negative here, so
    // the phone's number pad never needs a minus key (owner, 2026-12-07).
    const amount = hasNegative ? -magnitude : magnitude;

    const accountWord = chargeNeedsAccount
      ? `${ACCOUNT_LABELS[itemForm.account] || itemForm.account} account`
      : byAccount
        ? "Room account"
        : "bill";
    const before = Number(selectedFolio.balance || 0);
    const after = before + amount;
    const details = hasNegative
      ? [
          `It takes ${money(magnitude)} off the ${accountWord}.`,
          `The bill goes from ${money(before)} to ${money(after)}${after < 0 ? ", with the extra kept as credit on file." : "."}`,
          "Tax and discount do not apply to a negative charge.",
          "It is recorded under your name, and it is not a refund of money already paid.",
        ]
      : [
          `It adds ${money(magnitude)} to the ${accountWord}.`,
          `The bill goes from ${money(before)} to ${money(after)}.`,
          "It is recorded under your name.",
        ];
    if (!(await confirm({
      question: hasNegative ? "Post this negative charge?" : "Add this charge to the folio?",
      details,
      confirmLabel: hasNegative ? "Yes, reduce the bill" : "Yes, add the charge",
      danger: hasNegative,
    }))) return;
    try {
      setAddingItem(true);
      setError("");
      // Both tax and discount can be entered as either a % of the charge or
      // a flat figure, depending on tax_mode/discount_mode — both get
      // converted to real currency amounts here before hitting the API,
      // which still stores/reports plain amounts (no schema change needed).
      // A negative charge carries neither: a "discount" on a negative amount
      // would push the bill back up.
      const discountAmount = hasNegative ? 0 : itemForm.discount_mode === "percentage"
        ? amount * (Number(itemForm.discount || 0) / 100)
        : Number(itemForm.discount || 0);
      const taxAmount = hasNegative ? 0 : itemForm.tax_mode === "percentage"
        ? amount * (Number(itemForm.tax || 0) / 100)
        : Number(itemForm.tax || 0);
      await addFolioItem(selectedFolio.id, {
        description: itemForm.description,
        amount,
        tax: taxAmount,
        discount: discountAmount,
        item_type: itemForm.item_type,
        account: chargeNeedsAccount ? itemForm.account : undefined,
        notes: itemForm.notes.trim() || undefined,
        date: itemForm.date || undefined,
      });
      setItemForm(resetItemForm());
      await refreshSelectedFolio();
      loadFolios();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to add item.");
    } finally {
      setAddingItem(false);
    }
  };

  // On a folio that settles by account a payment must say what it is for.
  const paymentAccountMissing = byAccount && !paymentForm.account;
  const hasValidPaymentSplits = splitsComplete(paymentForm.splits) && !paymentAccountMissing;
  // What a % tax or discount at payment is a share of: the chosen account's
  // balance on a folio that settles by account, the folio's otherwise.
  const paymentBase = byAccount ? Number(selectedFolio.accounts[paymentForm.account]?.balance || 0) : Number(selectedFolio?.balance || 0);
  const paymentAdjustmentProblem = adjustmentProblem("Tax", paymentForm.tax, paymentForm.tax_mode)
    || adjustmentProblem("Discount", paymentForm.discount, paymentForm.discount_mode);
  // Both computed against the folio's current balance (already on screen) —
  // unlike the Add-a-Charge Tax/Discount above, which are a % of the ONE
  // new charge being posted, these adjust what's already owed overall.
  const paymentTaxAmount = selectedFolio
    ? paymentForm.tax_mode === "percentage"
      ? paymentBase * (Number(paymentForm.tax || 0) / 100)
      : Number(paymentForm.tax || 0)
    : 0;
  const paymentDiscountAmount = selectedFolio
    ? paymentForm.discount_mode === "percentage"
      ? paymentBase * (Number(paymentForm.discount || 0) / 100)
      : Number(paymentForm.discount || 0)
    : 0;

  // Recording an OTA's share after check-in. The nights are bounded by the
  // stay, exactly as on the check-in form, and the amount is prefilled from
  // the rate for them before anyone edits it down to the OTA's net figure.
  const canRecordOta = ["receptionist", "manager", "developer"].includes(getStoredStaffRole());
  const [otaForm, setOtaForm] = useState(EMPTY_OTA_FORM);
  const [addingOta, setAddingOta] = useState(false);
  // Its own error line: this panel's failures used to surface in the payment
  // section far below, which read as the save doing nothing at all.
  const [otaError, setOtaError] = useState(null);
  const otaMin = selectedFolio?.reservation?.check_in ? String(selectedFolio.reservation.check_in).slice(0, 10) : "";
  const otaMax = selectedFolio?.reservation?.check_out ? String(selectedFolio.reservation.check_out).slice(0, 10) : "";

  useEffect(() => {
    if (!otaForm.open || !otaForm.start || !otaForm.end || otaForm.end <= otaForm.start) return undefined;
    if (!selectedFolio?.reservation?.id) return undefined;
    // An adjustment opens on the figure already agreed with the OTA — often
    // net of its commission, which nobody wants silently recomputed. It is
    // re-quoted only once someone actually moves the nights.
    if (otaForm.id && !otaForm.touched) return undefined;
    let cancelled = false;
    previewOtaAmount({
      reservationId: selectedFolio.reservation.id,
      startDate: otaForm.start,
      endDate: otaForm.end,
      includesBreakfast: otaForm.breakfast,
    })
      .then((result) => { if (!cancelled) setOtaForm((prev) => ({ ...prev, amount: String(result.amount) })); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [otaForm.open, otaForm.id, otaForm.touched, otaForm.start, otaForm.end, otaForm.breakfast, selectedFolio?.reservation?.id]);

  const handleSaveOta = async () => {
    if (!selectedFolio?.reservation?.id) return;
    if (!(await confirm({ question: "Save the nights the OTA is paying for?", confirmLabel: "Yes, save" }))) return;
    try {
      setAddingOta(true);
      setOtaError(null);
      if (otaForm.id) {
        await updateOtaSettlement(otaForm.id, {
          startDate: otaForm.start,
          endDate: otaForm.end,
          includesBreakfast: otaForm.breakfast,
          amount: otaForm.amount || undefined,
        });
      } else {
        await createOtaSettlement({
          reservationId: selectedFolio.reservation.id,
          startDate: otaForm.start,
          endDate: otaForm.end,
          includesBreakfast: otaForm.breakfast,
          amount: otaForm.amount || undefined,
        });
      }
      setOtaForm(EMPTY_OTA_FORM);
      await refreshSelectedFolio();
      loadFolios();
    } catch (err) {
      setOtaError(err.response?.data?.message
        || (otaForm.id ? "Failed to adjust the OTA nights." : "Failed to record the OTA payment."));
    } finally {
      setAddingOta(false);
    }
  };

  // A pending deposit left over on another of this guest's stays. The
  // reservation modal has offered this for a while; the folio is where a bill
  // actually gets settled, so it belongs here too (owner, 2026-09-16).
  const [guestCredit, setGuestCredit] = useState([]);
  const [creditActionLoading, setCreditActionLoading] = useState(null);
  const [creditError, setCreditError] = useState(null);
  const creditGuestId = selectedFolio?.guest?.id ?? null;
  const creditReservationId = selectedFolio?.reservation?.id ?? null;

  const loadGuestCredit = useCallback(async () => {
    if (!creditGuestId) {
      setGuestCredit([]);
      return;
    }
    try {
      const credit = await fetchGuestCredit(creditGuestId);
      // Credit held against THIS stay is already shown as Reservation
      // (Credit) below — this panel is only for money left on another one.
      setGuestCredit((credit || []).filter((c) => c.reservation_id !== creditReservationId));
    } catch {
      setGuestCredit([]);
    }
  }, [creditGuestId, creditReservationId]);

  useEffect(() => { loadGuestCredit(); }, [loadGuestCredit]);

  const handleApplyCredit = async (depositId) => {
    if (!creditReservationId) return;
    if (!(await confirm({ question: "Apply this credit to the folio?", details: ["It pays what the folio owes, up to the credit's amount."], confirmLabel: "Yes, apply it" }))) return;
    try {
      setCreditActionLoading(depositId);
      setCreditError(null);
      await applyDeposit(depositId, creditReservationId);
      await refreshSelectedFolio();
      await loadGuestCredit();
      loadFolios();
    } catch (err) {
      setCreditError(err.response?.data?.message || "Failed to apply the credit.");
    } finally {
      setCreditActionLoading(null);
    }
  };

  // The OTA's money usually arrives long after the guest has gone.
  // Recording it here settles the nights it covered; the same action lives on
  // the OTA Payments page, which is where a departed guest is still reachable.
  const [otaPayingId, setOtaPayingId] = useState(null);
  const handleMarkOtaPaid = async (settlementId, expected) => {
    // Record what actually arrived, not the expected amount: an OTA that
    // remits net of commission must not be booked as paying the guest's
    // commission too.
    const entered = window.prompt(
      "How much did the OTA actually send? Record the amount received; anything less than expected is written off as the OTA's commission.",
      String(expected ?? ""),
    );
    if (entered === null) return;
    const received = Number(String(entered).replace(/,/g, ""));
    if (!(received > 0)) { setPaymentError("Enter the amount the OTA actually sent."); return; }
    if (!(await confirm({ question: "Mark the OTA's money as received?", confirmLabel: "Yes, mark it paid" }))) return;
    try {
      setOtaPayingId(settlementId);
      setPaymentError(null);
      await markOtaSettlementPaid(settlementId, undefined, received);
      await refreshSelectedFolio();
      loadFolios();
    } catch (err) {
      setPaymentError(err.response?.data?.message || "Failed to record the OTA payment.");
    } finally {
      setOtaPayingId(null);
    }
  };

  const handleRecordPayment = async () => {
    if (!selectedFolio || !hasValidPaymentSplits || paymentAdjustmentProblem) return;
    if (!(await confirm({ question: "Record this payment on the folio?", confirmLabel: "Yes, record the payment" }))) return;
    setPaymentError(null);
    try {
      setRecordingPayment(true);
      if (paymentTaxAmount > 0 || paymentDiscountAmount > 0) {
        await addFolioItem(selectedFolio.id, {
          description: "Tax/discount adjustment applied at payment",
          amount: 0,
          tax: paymentTaxAmount,
          discount: paymentDiscountAmount,
          item_type: "adjustment",
          account: byAccount ? paymentForm.account : undefined,
        });
      }
      const result = await recordPayment({
        folio_id: selectedFolio.id,
        account: byAccount ? paymentForm.account : undefined,
        payments: paymentForm.splits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
        receipt_number: paymentForm.receipt_number || undefined,
        notes: paymentForm.notes || undefined,
      });
      setPaymentForm(emptyPaymentForm);
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage(
        result.overpayment_deposit
          ? `Payment recorded — ${money(result.overpayment_deposit.amount)} over the balance kept on file as a deposit.`
          : "Payment recorded.",
      );
      setTimeout(() => setSuccessMessage(""), 6000);
      setTransactionReceipt({ kind: "payment", ids: result.payments.map((p) => p.id) });
    } catch (err) {
      setPaymentError(err.response?.data?.message || "Failed to record payment.");
    } finally {
      setRecordingPayment(false);
    }
  };

  // Hands a deposit-backed credit straight back from the folio.
  //
  // The older refund form below only appears when folio.balance is
  // NEGATIVE, which no longer happens: an overpayment is now capped at the
  // outstanding balance and the excess parked as a pending deposit, so the
  // balance floors at 0 and that form never rendered for the very case it
  // exists to handle. This is the equivalent action for the new shape,
  // placed on the credit itself so staff don't have to leave the folio.
  // Confirmed through the app's own Modal rather than window.confirm — a
  // native browser dialog looks nothing like the rest of the admin panel
  // and can't carry the reference/amount styling the other destructive
  // confirmations use.
  const [refundCreditTarget, setRefundCreditTarget] = useState(null);

  // Moving a credit to another folio: the same guest booked under a different
  // number last time, so their two stays never matched to one account and the
  // automatic match can't see it (owner, 2026-09-16). Same roles as a refund —
  // money is moving either way.
  const [transferCreditId, setTransferCreditId] = useState(null);
  const [transferTo, setTransferTo] = useState("");
  const [inHouseOptions, setInHouseOptions] = useState([]);
  const [transferring, setTransferring] = useState(false);

  const openTransfer = async (creditId) => {
    setTransferCreditId(creditId);
    setTransferTo("");
    setRefundError(null);
    try {
      const list = await fetchInHouse();
      // Whoever is in the house now, minus this stay — a credit already on
      // this folio has nowhere to go here.
      setInHouseOptions((Array.isArray(list) ? list : []).filter((r) => r.id !== selectedFolio?.reservation?.id));
    } catch {
      setInHouseOptions([]);
    }
  };

  const closeTransfer = () => {
    setTransferCreditId(null);
    setTransferTo("");
  };

  const handleTransferCredit = async (creditId) => {
    if (!(await confirm({ question: "Move this credit to the other folio?", confirmLabel: "Yes, move it" }))) return;
    try {
      setTransferring(true);
      setRefundError(null);
      await transferDepositCredit(creditId, Number(transferTo));
      closeTransfer();
      await refreshSelectedFolio();
      loadFolios();
    } catch (err) {
      setRefundError(err.response?.data?.message || "Failed to move the credit.");
    } finally {
      setTransferring(false);
    }
  };
  const [refundingCreditId, setRefundingCreditId] = useState(null);
  const handleRefundCredit = async (refundMethod) => {
    const credit = refundCreditTarget;
    if (!selectedFolio || !credit) return;
    setRefundError(null);
    try {
      setRefundingCreditId(credit.id);
      const result = await refundDeposit(credit.id, refundMethod);
      setRefundCreditTarget(null);
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage(`Refunded ${money(result.refunded_amount ?? credit.available)} to the guest by ${formatPaymentMethod(refundMethod)}.`);
      setTimeout(() => setSuccessMessage(""), 5000);
      setTransactionReceipt({ kind: "deposit", ids: [credit.id], refund: true });
    } catch (err) {
      setRefundError(err.response?.data?.message || "Failed to refund the credit.");
      setRefundCreditTarget(null);
    } finally {
      setRefundingCreditId(null);
    }
  };

  const handleRecordRefund = async () => {
    if (!selectedFolio || !refundForm.amount || !refundForm.payment_method) return;
    if (!(await confirm({ question: "Record this refund?", details: ["Money goes back to the guest."], confirmLabel: "Yes, record the refund", danger: true }))) return;
    setRefundError(null);
    try {
      setRecordingRefund(true);
      const result = await recordRefund({
        folio_id: selectedFolio.id,
        account: byAccount ? refundForm.account : undefined,
        amount: Number(refundForm.amount),
        payment_method: refundForm.payment_method,
        receipt_number: refundForm.receipt_number || undefined,
        notes: refundForm.notes || undefined,
      });
      setRefundForm(emptyRefundForm);
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage("Refund recorded.");
      setTimeout(() => setSuccessMessage(""), 5000);
      setTransactionReceipt({ kind: "payment", ids: [result.refund.id] });
    } catch (err) {
      setRefundError(err.response?.data?.message || "Failed to record refund.");
    } finally {
      setRecordingRefund(false);
    }
  };

  const handleCloseFolio = async () => {
    if (!selectedFolio) return;
    if (!(await confirm({ question: "Close this folio?", details: ["Nothing more can be charged or paid on it."], confirmLabel: "Yes, close it", danger: true }))) return;
    try {
      setClosing(true);
      await closeFolio(selectedFolio.id);
      setSuccessMessage("Folio closed.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeFolioDetail();
      loadFolios();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to close folio.");
    } finally {
      setClosing(false);
    }
  };

  const handleReopenFolio = async () => {
    if (!selectedFolio || !reopenReason.trim()) return;
    try {
      setReopening(true);
      setReopenError(null);
      await reopenFolio(selectedFolio.id, reopenReason.trim());
      setReopenOpen(false);
      setReopenReason("");
      await refreshSelectedFolio();
      loadFolios();
      setSuccessMessage("Folio reopened. You can post the charge now.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setReopenError(err.response?.data?.message || "Failed to reopen the folio.");
    } finally {
      setReopening(false);
    }
  };

  // Closing is part of finalizing a stay once it's over — a still in-house
  // guest can still incur new charges, so a zero balance alone isn't enough;
  // matches the same precondition the backend's auto-close paths already use.
  // A no-show is the other way a stay definitively ends without an
  // actual_check_out (the guest never arrived at all).
  const canCloseFolio =
    selectedFolio &&
    (selectedFolio.accounts ? Number(selectedFolio.owing || 0) <= 0 : Number(selectedFolio.balance) <= 0) &&
    (Boolean(selectedFolio.reservation?.actual_check_out) || Boolean(selectedFolio.reservation?.is_no_show));
  // What the money received has settled, charge by charge (display only -
  // see settlementByCharge).
  // What the charge form still needs before it can be posted. The amount may
  // be entered in the normal box or the negative-charge box (which turns it
  // negative itself), never both.
  const chargePositiveEntered = String(itemForm.amount ?? "").trim() !== "" && !Number.isNaN(Number(itemForm.amount));
  const chargeNegativeEntered = String(itemForm.negative_amount ?? "").trim() !== "" && !Number.isNaN(Number(itemForm.negative_amount));
  const chargeBothAmounts = chargePositiveEntered && chargeNegativeEntered;
  const chargeAmountEntered = chargePositiveEntered || chargeNegativeEntered;
  const chargeDescriptionEntered = String(itemForm.description ?? "").trim() !== "";
  // Its tax and discount, unlike the amount, are never negative.
  const chargeAdjustmentProblem = chargeBothAmounts
    ? "Use one amount box, not both — the normal amount or the negative-charge amount."
    : adjustmentProblem("Tax", itemForm.tax, itemForm.tax_mode)
      || adjustmentProblem("Discount", itemForm.discount, itemForm.discount_mode);
  const chargeAccountMissing = chargeNeedsAccount && !itemForm.account;
  const chargeReady = Boolean(itemForm.item_type) && chargeDescriptionEntered && chargeAmountEntered && !chargeAdjustmentProblem && !chargeAccountMissing;
  const chargeBlockReason = chargeAdjustmentProblem ? chargeAdjustmentProblem : chargeAccountMissing ? "Choose which account this adjustment is for." : !chargeDescriptionEntered && !chargeAmountEntered
    ? "Enter a description and an amount to post this charge."
    : !chargeDescriptionEntered
      ? "Enter a description — it appears on the guest's bill, so it can't be blank."
      : "Enter an amount for this charge.";

  // A folio that settles by account (backend phase-103): Room, F&B and
  // Laundry each owe, and are paid, separately - room credit never settles
  // food. `owing` adds up their debts. An old-way folio is one balance.
  const chargeSettlement = settlementByAccount(selectedFolio);
  const owing = byAccount ? Number(selectedFolio.owing || 0) : Number(selectedFolio?.balance || 0);
  const accountCredit = (a) => (byAccount ? Math.max(0, -Number(selectedFolio.accounts[a]?.balance || 0)) : 0);
  const hasOutstandingBalance = selectedFolio && owing > 0;
  const hasCreditBalance = selectedFolio && (byAccount ? ACCOUNTS.some((a) => accountCredit(a) > 0) : Number(selectedFolio.balance) < 0);
  // Guest Status (Guest Ledger / City Ledger) is shown on every tab now,
  // not just Outstanding Balance/Overdue — "All" mixes settled and owing
  // folios together same as a search does, and there's no good reason to
  // hide a City Ledger receivable just because the guest happens to be
  // viewed from that tab. getFolios (every one of these queries goes
  // through it or one of its balance-filtered siblings) now fetches
  // actual_check_out on every path. Since "All" and a search aren't
  // balance-filtered the way Outstanding Balance/Overdue's own queries are,
  // each row's badge below checks its own balance rather than trusting the
  // column's visibility alone — a settled or credit row shows a plain "—".
  // Check-Out Date only makes sense on Overdue itself, where it explains
  // *why* a folio counts as overdue in the first place — not a
  // general-purpose column, left as is.
  const showGuestStatusColumn = true;
  const showCheckOutDateColumn = subTab === "overdue" && !searchTerm;
  const extraColumnCount = (showGuestStatusColumn ? 1 : 0) + (showCheckOutDateColumn ? 1 : 0);
  const folioTableColSpan = 7 + extraColumnCount;

  return (
    <>
      <Toast message={successMessage} onClose={() => setSuccessMessage("")} />

      <div data-component="AdminFolios" className="flex flex-col items-start gap-[3rem]">
        <PageHeader
          icon={IoReceiptOutline}
          tipId="folios.page"
          title="Guest Folios"
          description={
            searchTerm
              ? `Folios matching folio #, guest name, or payment/refund reference "${searchTerm}".`
              : isWaitstaffSession
              ? "Open folios only. Food and drink orders are posted from Guest Sales — this page is for payments, corrections, and other charges."
              : subTab === "all"
              ? "Every folio across all guests, open and closed."
              : subTab === "pending"
              ? "Open folios with a balance still owed — both in-house guests (Guest Ledger) and guests who've already departed still owing (City Ledger)."
              : "Guests who are supposed to have checked out but still have a balance owed — only counted from noon on their checkout date onward. A guest who has genuinely left is a City Ledger receivable; one still in-house past their scheduled date is still a Guest Ledger matter — see the Guest Status column."
          }
        >
          {/* Waitstaff's view is locked to open folios only (they can only
              ever post to one that's still open — see FoliosService.addFolioItem),
              so there's nothing for these tab/status controls to switch between.
              One row of section switches (PageTabs) - owner, 2026-11-06; none is
              selected while a search is showing. */}
          {!isWaitstaffSession && (
            <PageTabs
              tabs={[
                { key: "all", label: "All" },
                { key: "pending", label: "Outstanding Balance" },
                {
                  key: "overdue",
                  label: "Overdue",
                  // The sidebar's Guest Folios badge included credits too; the
                  // Overdue section owns the departed-guest balances, so its
                  // own badge is that count (owner, 2026-12-11).
                  badge: alertCounts?.overdue_balances,
                  badgeLabel: "overdue balances",
                },
                {
                  key: "credits",
                  label: "Credit Due",
                  // Guest credit left after check-out is not a folio balance,
                  // so it has no row in the table below. The tab carries the
                  // badge and opens Alerts' Credit to Guest list, where it can
                  // be refunded or moved (owner, 2026-12-11).
                  badge: alertCounts?.credits,
                  badgeLabel: "guest credits to follow up",
                },
              ]}
              active={searchTerm ? null : subTab}
              onChange={(key) => { setSubTab(key); setSearchInput(""); setSearchTerm(""); }}
            />
          )}

          <FilterBar>
            {!isWaitstaffSession && subTab === "all" && !searchTerm && (
              <FilterField label="Status" tip="folios.statusFilter" htmlFor="folios-status">
                <Select id="folios-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={filter.select}>
                  <option value="all">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="pending">Pending</option>
                  <option value="closed">Closed</option>
                </Select>
              </FilterField>
            )}

            <form
              onSubmit={(e) => { e.preventDefault(); setSearchTerm(searchInput); }}
              // Starts at the left with the other filters, and takes the rest of
              // the row (all of it on a phone) - owner, 2026-11-06.
              className="flex flex-wrap gap-2 items-end flex-1 min-w-[min(100%,32rem)]"
            >
              <FilterField label="Search" htmlFor="folios-search" className="flex-1 min-w-[min(100%,24rem)]">
                <input
                  id="folios-search"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Folio #, guest name, payment reference or receipt number (e.g. FOL-D7931B, PAY-3F9A2B)"
                  className={filter.input}
                />
              </FilterField>
              <button type="submit" className={filter.secondary}>Search</button>
              {searchTerm && (
                <button type="button" onClick={() => { setSearchInput(""); setSearchTerm(""); }} className={filter.secondary}>
                  Clear
                </button>
              )}
            </form>
          </FilterBar>
        </PageHeader>
        <SectionHeading
          title={searchTerm ? "Search Results" : { all: "All Folios", pending: "Outstanding Balance", overdue: "Overdue", credits: "Credit Due" }[subTab]}
          tip={searchTerm ? "folios.search.heading" : `folios.${subTab}.heading`}
        />
        {readOnly && (
          <p className="text-xl text-(--text-color)/68">
            Read-only: the front desk posts charges, takes payments and closes folios. You can refund a guest&apos;s credit.
          </p>
        )}

        {subTab === "credits" && !searchTerm && (
          <div className={table.card}>
            <TableScroll>
              <table className={table.el}>
                <thead>
                  <tr className={table.headRow}>
                    <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="folios.col.guest" /></th>
                    <th className={table.th}>Credit<Tip id="alerts.credits.credit" /></th>
                    <th className={table.th}>Taken<Tip id="alerts.credits.taken" /></th>
                    <th className={`${table.th} hidden md:table-cell`}>Checked Out<Tip id="alerts.credits.checkedOut" /></th>
                    <th className={table.th}>Actions<Tip id="folios.col.actions" /></th>
                  </tr>
                </thead>
                <tbody>
                  {guestCredits === null && !creditDueError ? (
                    <tr><td colSpan={5} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                  ) : creditDueError ? (
                    <tr><td colSpan={5} className="px-8 py-10 text-center text-red-600 text-xl">{creditDueError}</td></tr>
                  ) : guestCredits.length === 0 ? (
                    <tr><td colSpan={5} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No credit is owed to a departed guest.</td></tr>
                  ) : (
                    guestCredits.map((c) => (
                      <tr key={c.id} className={table.row}>
                        <td className={`${table.td} ${table.stickyTd} font-medium text-[color:var(--black)]`}>
                          <GuestName name={c.guest_name || "Guest"} tags={c.guest_tags} />
                        </td>
                        <td className={table.td}>
                          <span className="font-bold text-green-700">{money(c.amount_available)}</span>
                          <div className="mt-1.5"><OwedOnTags account={c.account} credit /></div>
                        </td>
                        <td className={table.td}>{formatDate(c.deposit_date)}</td>
                        <td className={`${table.td} hidden md:table-cell`}>{formatDate(c.actual_check_out)}</td>
                        <td className={table.td}>
                          <div className={table.actions}>
                            <button
                              onClick={() => navigate(`/pms/folios?reservation_id=${c.reservation_id}`)}
                              className={btn.rowPrimary}
                            >
                              View
                            </button>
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

        {subTab !== "credits" && (
        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="folios.col.guest" /></th>
                  <th className={table.th}>Folio #<Tip id="folios.col.number" /></th>
                  {showGuestStatusColumn && <th className={table.th}>Guest Status<Tip id="folios.col.guestStatus" /></th>}
                  {showCheckOutDateColumn && <th className={`${table.th} hidden md:table-cell`}>Check-Out Date<Tip id="folios.col.checkOut" /></th>}
                  <th className={table.th}>Total<Tip id="folios.col.total" /></th>
                  <th className={table.th}>Paid<Tip id="folios.col.paid" /></th>
                  <th className={table.th}>Balance<Tip id="folios.col.balance" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Status<Tip id="folios.col.status" /></th>
                  <th className={table.th}>Actions<Tip id="folios.col.actions" /></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={folioTableColSpan} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                ) : error ? (
                  <tr><td colSpan={folioTableColSpan} className="px-8 py-10 text-center text-red-600 text-xl">{error}</td></tr>
                ) : folios.length === 0 ? (
                  <tr><td colSpan={folioTableColSpan} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">{searchTerm ? "No folios match that folio #, guest name, or payment reference." : "No folios match filter."}</td></tr>
                ) : (
                  folios.map((f) => (
                    <tr key={f.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd} font-medium text-[color:var(--black)]`}>
                        {/* The name THIS booking was made under comes first: a
                            repeat guest's account can carry an older spelling,
                            which used to show here while the reservation showed
                            the new one (owner, 2026-09-16). */}
                        <GuestName
                          name={f.reservation?.guest_name || (f.guest ? `${f.guest.first_name} ${f.guest.last_name}` : "N/A")}
                          tags={f.reservation?.guest_tags || f.guest_tags}
                        />
                      </td>
                      <td className={`${table.td} font-medium`}>{f.folio_number}</td>
                      {showGuestStatusColumn && (
                        <td className={table.td}>
                          {/* Outside a search, this tab's own query is
                              already balance > 0 filtered — but a search
                              runs through the generic, unfiltered getFolios
                              query regardless of subTab, so a matched row
                              here could have a zero or credit balance. City
                              Ledger/Still In-House only mean anything for an
                              actual receivable, so check the row's own
                              balance rather than trusting the tab. */}
                          {rowBalance(f) <= 0 ? (
                            <span className="text-lg text-[color:var(--text-color)]/40">—</span>
                          ) : f.reservation?.actual_check_out ? (
                            <span
                              className="text-sm font-bold uppercase tracking-wide text-[color:var(--text-color)]/60 bg-black/5 px-2.5 py-1 rounded-full whitespace-nowrap"
                              title="Checked out, still owing — a City Ledger receivable"
                            >
                              City Ledger
                            </span>
                          ) : (
                            <span
                              className="text-sm font-bold uppercase tracking-wide text-orange-700 bg-orange-100 px-2.5 py-1 rounded-full whitespace-nowrap"
                              title="Still a registered in-house guest — a Guest Ledger matter"
                            >
                              Still In-House
                            </span>
                          )}
                        </td>
                      )}
                      {showCheckOutDateColumn && (
                        <td className={`${table.td} hidden md:table-cell`}>{formatDate(f.reservation?.check_out)}</td>
                      )}
                      <td className={table.td}>{money(f.total_amount)}</td>
                      <td className={table.td}>{money(f.total_received ?? f.amount_paid)}</td>
                      <td className={`${table.td} font-bold ${rowBalance(f) > 0 ? "text-red-500" : rowBalance(f) < 0 ? "text-green-600" : ""}`}>
                        {rowBalance(f) < 0 ? `Credit: ${money(Math.abs(rowBalance(f)))}` : money(rowBalance(f))}
                        {rowBalance(f) > 0 && <div className="mt-1.5"><OwedOnTags folio={f} /></div>}
                        {/* A ₦0 balance still hides credit the hotel is
                            holding — surface it so the row isn't misread as
                            fully closed out. */}
                        {Number(f.credit_on_file) > 0 && (
                          <span className="block text-base font-medium text-green-700">+{money(f.credit_on_file)} credit</span>
                        )}
                      </td>
                      <td className={`${table.td} hidden md:table-cell`}><StatusBadge status={f.status} /></td>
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
        )}

        {subTab === "all" && <Pagination page={page} totalPages={totalPages} onPage={setPage} />}
      </div>

      {/* ==== Folio Detail Modal ==== */}
      {(selectedFolio || detailLoading) && (
        <Modal
          onClose={closeFolioDetail}
          loading={detailLoading || !selectedFolio}
          title={selectedFolio?.folio_number || ""}
          subtitle={selectedFolio ? `Reservation: ${selectedFolio.reservation?.booking_reference || selectedFolio.reservation_id}` : ""}
          badge={selectedFolio && <StatusBadge status={selectedFolio.status} />}
          size="lg"
          footer={selectedFolio && (
            <>
              <button onClick={closeFolioDetail} className={btn.secondary}>Close</button>
              {canRecordOta && selectedFolio.reservation?.actual_check_in && !selectedFolio.reservation?.actual_check_out && selectedFolio.status !== "closed" && (
                <button type="button" onClick={() => setRateCorrectionFor(selectedFolio.reservation)} className={btn.secondary}>
                  Correct the Rate
                </button>
              )}
              {/* The guest is back (owner, 2026-11-30): a new walk-in on THIS
                  guest's account, picked already - never a second account -
                  and any credit they left moves onto the new stay. */}
              {selectedFolio.reservation?.actual_check_out && selectedFolio.guest && canOpen(staffRole, "check-ins") && (
                <button
                  type="button"
                  onClick={() => {
                    startWalkInFor(selectedFolio.guest);
                    navigate("/pms/check-ins");
                  }}
                  className={btn.secondary}
                >
                  Check In Again
                </button>
              )}
              {selectedFolio.status !== "closed" && !readOnly && (
                <button
                  onClick={handleCloseFolio}
                  disabled={!canCloseFolio || closing}
                  className={btn.primary}
                  title={
                    !canCloseFolio
                      ? owing > 0
                        ? "Settle full balance before closing folio"
                        : "Guest must check out (or be marked no-show) before the folio can be closed"
                      : ""
                  }
                >
                  {closing ? "Closing..." : "Close Folio"}
                </button>
              )}
              {selectedFolio.status === "closed" && (staffRole === "manager" || staffRole === "receptionist" || staffRole === "developer") && (
                <button
                  onClick={() => {
                    setReopenOpen(true);
                    setReopenReason("");
                    setReopenError(null);
                  }}
                  className={btn.secondary}
                  title="Reopen a closed bill for a charge found later, such as a penalty. The reason is recorded in the Audit Trail."
                >
                  Reopen Folio
                </button>
              )}
            </>
          )}
        >
          {detailLoading || !selectedFolio ? (
            <LoadingSpinner size="lg" />
          ) : (
            <>
              {/* Summary */}
              <div className="grid grid-cols-1 gap-4">
                <SummaryStat
                  label="Guest"
                  tip="folios.sum.guest"
                  value={
                    <GuestName
                      name={selectedFolio.reservation?.guest_name || (selectedFolio.guest ? `${selectedFolio.guest.first_name} ${selectedFolio.guest.last_name}` : "N/A")}
                      tags={selectedFolio.reservation?.guest_tags || selectedFolio.guest_tags}
                    />
                  }
                />
                {/* The stay the folio belongs to. Shows what actually happened
                    once it has — an arrival or departure that is still only
                    scheduled says so, rather than passing a plan off as fact. */}
                <SummaryStat
                  label="Check-In"
                  tip="folios.sum.checkIn"
                  // With the time (owner, 2026-10-09): a same-day check-in and
                  // check-out otherwise read as two identical dates.
                  value={selectedFolio.reservation?.actual_check_in
                    ? formatDateTime(selectedFolio.reservation.actual_check_in)
                    : `${formatDate(selectedFolio.reservation?.check_in)} (expected)`}
                />
                <SummaryStat
                  label="Check-Out"
                  tip="folios.sum.checkOut"
                  value={selectedFolio.reservation?.actual_check_out
                    ? formatDateTime(selectedFolio.reservation.actual_check_out)
                    : `${formatDate(selectedFolio.reservation?.check_out)} (expected)`}
                  // A stay cut short says so (owner, 2026-10-08): its credit for
                  // the unused nights otherwise read as unexplained.
                  note={selectedFolio.reservation?.left_early && selectedFolio.reservation?.actual_check_out
                    ? `(early checkout on ${formatDate(selectedFolio.reservation.actual_check_out)})`
                    : null}
                  noteTitle={selectedFolio.reservation?.booked_check_out
                    ? `Booked to leave on ${formatDate(selectedFolio.reservation.booked_check_out)}`
                    : undefined}
                />
                <SummaryStat label="Total Charged" tip="folios.sum.charged" value={money(selectedFolio.total_amount)} />
                <SummaryStat label="Total Paid" tip="folios.sum.paid" value={money(selectedFolio.total_received ?? selectedFolio.amount_paid)} />
                <SummaryStat
                  label="Balance Due"
                  tip="folios.sum.balance"
                  value={hasOutstandingBalance ? money(owing) : "Settled"}
                  tone={hasOutstandingBalance ? "danger" : "success"}
                  tags={hasOutstandingBalance ? <OwedOnTags folio={selectedFolio} /> : null}
                />
              </div>
              {/* Each account apart (backend phase-103): what Room, F&B and
                  Laundry are owed, or hold in credit. Paid only by their own
                  money, so room credit beside an F&B debt is not settled. */}
              {byAccount && (
                // One under another at every width (owner, 2026-12-02): side by
                // side they were too narrow to show the full figures.
                <div className="grid grid-cols-1 gap-4">
                  {ACCOUNTS.map((a) => {
                    const bal = Number(selectedFolio.accounts[a]?.balance || 0);
                    return (
                      <AccountStat
                        key={a}
                        account={a}
                        value={bal > 0 ? `Owes ${money(bal)}` : bal < 0 ? `Credit ${money(-bal)}` : "Settled"}
                        owes={bal > 0}
                      />
                    );
                  })}
                </div>
              )}
              {/* A stay checked in before the accounts were split (25 Nov 2026,
                  backend phase-103) kept one balance for everything until it
                  ended (owner's answer 3a) - said, so the missing boxes aren't
                  taken for a fault (owner, 2026-12-02). */}
              {!byAccount && selectedFolio.reservation && (
                <p className="text-lg text-[color:var(--text-color)]/76 bg-[color:var(--text-color)]/5 border border-gray-200 rounded-lg px-5 py-4">
                  One balance for Room, F&amp;B and Laundry: this stay was checked in before 25 Nov 2026, when each folio got its three accounts.
                  <Tip id="folios.singleBalance" />
                </p>
              )}
              {/* Nights an OTA is paying for, not the guest. They are charged on
                  this folio like any others — so Balance Due above stays owing
                  until the money lands — but the desk must never ask the guest
                  for them, which is what Guest To Pay is. */}
              {Number(selectedFolio.ota_pending) > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-5 py-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <span className="text-amber-800 font-bold text-xl">Awaiting OTA payment:<Tip id="folios.otaAwaiting" /></span>
                    <span className="text-amber-800 font-bold text-2xl">{money(selectedFolio.ota_pending)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <span className="text-xl font-bold text-[color:var(--black)]">Guest to pay:<Tip id="folios.guestToPay" /></span>
                    <span className="text-2xl font-bold text-[color:var(--black)]">
                      {money(Math.max(Number(selectedFolio.guest_due || 0), 0))}
                    </span>
                  </div>
                  <p className="text-lg text-amber-800/80">
                    Do not collect the OTA share from the guest. Mark it paid below once the OTA remits it.
                  </p>
                </div>
              )}
              {(selectedFolio.ota_settlements || []).length > 0 && (
                <div className="border border-(--accent-2) rounded-lg px-5 py-4 flex flex-col gap-3">
                  <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68"><AbbrLabel term="OTA" label="OTA Payments" /></p>
                  {selectedFolio.ota_settlements.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-4 flex-wrap border-b border-(--accent-2) last:border-0 pb-3 last:pb-0">
                      <div className="flex flex-col">
                        <span className="text-xl font-medium text-[color:var(--black)]">
                          {s.start_date} to {s.end_date} &middot; {money(s.amount)}
                        </span>
                        <span className="text-lg text-[color:var(--text-color)]/68">
                          {s.includes_breakfast ? "Room and breakfast" : "Room only"}{s.reference ? ` · ${s.reference}` : ""}
                        </span>
                      </div>
                      {s.status === "pending" ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          {canRecordOta && (
                            <button
                              onClick={() => {
                                setOtaError(null);
                                setOtaForm({
                                  open: true,
                                  id: s.id,
                                  start: String(s.start_date).slice(0, 10),
                                  end: String(s.end_date).slice(0, 10),
                                  breakfast: Boolean(s.includes_breakfast),
                                  amount: String(s.amount ?? ""),
                                  touched: false,
                                });
                              }}
                              className={btn.rowSecondary}
                            >
                              Adjust OTA paid nights
                            </button>
                          )}
                          {!readOnly && (
                            <button onClick={() => handleMarkOtaPaid(s.id, s.amount)} disabled={otaPayingId === s.id} className={btn.rowSuccess}>
                              {otaPayingId === s.id ? "Recording..." : "Mark OTA Paid"}
                            </button>
                          )}
                        </div>
                      ) : (
                        <StatusBadge status="paid" />
                      )}
                    </div>
                  ))}
                </div>
              )}
              {canRecordOta && selectedFolio.status !== "closed" && selectedFolio.reservation && (
                otaForm.open ? (
                  <div className="border border-(--accent-2) rounded-lg px-5 py-4 flex flex-col gap-4">
                    <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">
                      {otaForm.id ? "Adjust OTA paid nights" : "Add an OTA payment"}
                      <Tip id="folios.ota.form" />
                    </p>
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>OTA covers from<Tip id="folios.ota.from" /></label>
                        <DateInput
                          value={otaForm.start}
                          min={otaMin}
                          max={otaMax ? addDaysISO(otaMax, -1) : undefined}
                          onChange={(e) => {
                            // At least one night: "until" moves along when "from" reaches it.
                            const start = e.target.value;
                            const end = start && otaForm.end && otaForm.end <= start ? addDaysISO(start, 1) : otaForm.end;
                            setOtaForm({ ...otaForm, start, end, touched: true });
                          }}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Until<Tip id="folios.ota.until" /></label>
                        <DateInput
                          value={otaForm.end}
                          min={otaForm.start ? addDaysISO(otaForm.start, 1) : otaMin ? addDaysISO(otaMin, 1) : undefined}
                          max={otaMax}
                          onChange={(e) => setOtaForm({ ...otaForm, end: e.target.value, touched: true })}
                          className={field.input}
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xl cursor-pointer">
                      <input
                        type="checkbox"
                        checked={otaForm.breakfast}
                        onChange={(e) => setOtaForm({ ...otaForm, breakfast: e.target.checked, touched: true })}
                        className="w-5 h-5 cursor-pointer"
                      />
                      The OTA rate includes breakfast
                      <Tip id="folios.ota.breakfast" />
                    </label>
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Amount the OTA will pay<Tip id="folios.ota.amount" /></label>
                      <MoneyInput
                        allowDecimal
                        value={otaForm.amount}
                        onChange={(amount) => setOtaForm({ ...otaForm, amount })}
                        className={field.input}
                      />
                      <p className="text-lg text-[color:var(--text-color)]/60">
                        Prefilled from the rate for those nights. Change it to use a custom amount for the OTA payment.
                      </p>
                    </div>
                    {otaForm.start && otaForm.end && otaForm.end <= otaForm.start && (
                      <p className="text-lg text-red-600">&ldquo;Until&rdquo; has to be at least one night after &ldquo;from&rdquo;.</p>
                    )}
                    {otaError && (
                      <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{otaError}</p>
                    )}
                    <div className="flex gap-3 flex-wrap">
                      <button
                        onClick={handleSaveOta}
                        disabled={addingOta || !otaForm.start || !otaForm.end || otaForm.end <= otaForm.start}
                        className={btn.primary}
                      >
                        {addingOta ? "Saving..." : otaForm.id ? "Adjust OTA paid nights" : "Save OTA payment"}
                      </button>
                      <button
                        onClick={() => { setOtaForm(EMPTY_OTA_FORM); setOtaError(null); }}
                        className={btn.secondary}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => { setOtaError(null); setOtaForm({ ...EMPTY_OTA_FORM, open: true, start: otaMin, end: otaMax }); }}
                    className={`${btn.secondary} self-start`}
                  >
                    {(selectedFolio.ota_settlements || []).length > 0
                      ? "Add another OTA range"
                      : "An OTA is paying for some nights"}
                  </button>
                )
              )}
              {/* Money this guest left behind on a DIFFERENT stay — the same
                  panel the reservation modal offers, put where a bill is
                  actually settled (owner, 2026-09-16). */}
              {guestCredit.length > 0 && selectedFolio.status !== "closed" && !readOnly && (
                <div className="border border-(--accent-2) rounded-lg px-5 py-4 flex flex-col gap-3">
                  <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">
                    Credit from other stays
                    <Tip id="folios.previousCredit" />
                  </p>
                  {guestCredit.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-4 flex-wrap border-b border-(--accent-2) last:border-0 pb-3 last:pb-0">
                      <div className="flex flex-col min-w-0">
                        <span className="text-base text-[color:var(--text-color)]/68 font-mono">
                          {c.deposit_reference}{c.receipt_number ? ` · Receipt #${c.receipt_number}` : ""} · {formatDate(c.deposit_date)}
                          {c.booking_reference ? ` · from booking ${c.booking_reference}` : ""}
                        </span>
                        <span className="text-xl font-medium">
                          {money(c.amount)} · {formatPaymentMethod(c.payment_method)}
                        </span>
                      </div>
                      <button
                        onClick={() => handleApplyCredit(c.id)}
                        disabled={creditActionLoading === c.id || !creditReservationId}
                        className={btn.rowSuccess}
                        title={creditReservationId ? "Apply this credit to this folio" : "This folio has no reservation to apply a credit to"}
                      >
                        {creditActionLoading === c.id ? "..." : "Apply"}
                      </button>
                    </div>
                  ))}
                  {creditError && <p className="text-red-600 text-lg">{creditError}</p>}
                </div>
              )}
              {hasCreditBalance && (
                <div className="bg-green-50 border border-green-200 rounded-lg px-5 py-4 flex items-center justify-between">
                  <span className="text-green-700 font-bold text-xl">Credit Due to Guest:<Tip id="folios.creditDue" /></span>
                  <span className="text-green-700 font-bold text-2xl">{money(byAccount ? ACCOUNTS.reduce((sum, a) => sum + accountCredit(a), 0) : Math.abs(Number(selectedFolio.balance)))}</span>
                </div>
              )}
              {/* Money the hotel is holding for this guest that isn't
                  covering a charge yet — an overpayment capped off the folio
                  at payment time, or an advance deposit nobody has drawn on.
                  Without this the folio reads "Settled" with no sign the
                  credit exists at all. */}
              {/* Every reservation credit ever held against this stay —
                  including ones already spent or refunded. A consumed credit
                  used to disappear entirely, which left the folio unable to
                  explain the gap between what was tendered and what the
                  charges came to. */}
              {selectedFolio.credit_on_file?.entries?.length > 0 && (
                <div className="bg-green-50 border border-green-200 rounded-lg px-5 py-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <span className="text-green-700 font-bold text-xl">
                      Reservation (Credit){Number(selectedFolio.credit_on_file.total) > 0 ? " Available:" : ""}
                      <Tip id="folios.reservationCredit" />
                    </span>
                    {Number(selectedFolio.credit_on_file.total) > 0 ? (
                      <span className="text-green-700 font-bold text-2xl">{money(selectedFolio.credit_on_file.total)}</span>
                    ) : (
                      <span className="text-lg text-green-700/70">Nothing left to claim</span>
                    )}
                  </div>
                  {selectedFolio.credit_on_file.entries.map((c) => {
                    const spent = Number(c.amount_applied) > 0;
                    const refunded = c.status === "refunded";
                    return (
                      <div key={c.id} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-4 text-lg text-green-700/90 flex-wrap">
                          <span>
                            <span className="font-mono text-base">{c.deposit_reference}</span>
                            <span className="ml-2">{c.from_overpayment ? "from an overpayment" : "paid in advance"}</span>
                            {refunded ? (
                              <span className="ml-2 text-green-700/70">· refunded to the guest</span>
                            ) : spent ? (
                              <span className="ml-2 text-green-700/70">
                                {/* "Went to charges" only when there were charges to
                                    pay. Before check-in, a deposit applied at
                                    confirmation sits as credit on the bill - saying
                                    "fully used" there read as if the money had paid
                                    for something when it had not (owner, 2026-12-11). */}
                                {Number(selectedFolio.total_amount) > 0
                                  ? `${money(c.amount_applied)} of ${money(c.amount)} went to charges`
                                  : `${money(c.amount_applied)} moved onto the bill`}
                                {Number(selectedFolio.total_amount) > 0 && Number(c.available) <= 0 ? " (fully used)" : ""}
                              </span>
                            ) : null}
                          </span>
                          <span className="flex items-center gap-3 flex-wrap">
                            <span className={`font-bold whitespace-nowrap ${Number(c.available) > 0 ? "" : "text-green-700/50 line-through"}`}>
                              {money(Number(c.available) > 0 ? c.available : c.amount)}
                            </span>
                            {/* An overpayment's leftover is receipted with its payment. */}
                            {!c.from_overpayment && (
                              <button type="button" onClick={() => setTransactionReceipt({ kind: "deposit", ids: [c.id] })} className={btn.rowSecondary}>
                                Print Receipt
                              </button>
                            )}
                            {refunded && (
                              <button type="button" onClick={() => setTransactionReceipt({ kind: "deposit", ids: [c.id], refund: true })} className={btn.rowSecondary}>
                                Print Refund
                              </button>
                            )}
                            {Number(c.available) > 0 && canRefund() && (
                              <>
                                {canTransferCredit() && (
                                  <button
                                    onClick={() => openTransfer(c.id)}
                                    disabled={transferring || refundingCreditId === c.id}
                                    className={btn.rowSecondary}
                                    title="Move this credit to another folio"
                                  >
                                    Transfer
                                  </button>
                                )}
                                <button
                                  onClick={() => setRefundCreditTarget(c)}
                                  disabled={refundingCreditId === c.id}
                                  className={btn.rowDanger}
                                >
                                  {refundingCreditId === c.id ? "Refunding..." : "Refund"}
                                </button>
                              </>
                            )}
                          </span>
                        </div>
                        {transferCreditId === c.id && (
                          <div className="flex flex-col gap-3 border border-(--accent-2) rounded-lg px-5 py-4 bg-(--card)">
                            <p className="text-lg text-[color:var(--text-color)]/68">
                              Move this credit to another folio — for the same guest booked under a different number,
                              whose two stays never matched to one account. It settles whatever that folio owes, and
                              the rest stays claimable there.
                            </p>
                            <Select value={transferTo} onChange={(e) => setTransferTo(e.target.value)} className={field.select}>
                              <option value="">Choose the folio to move it to…</option>
                              {inHouseOptions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {withGuestTags(r.guest_name, r.guest_tags)}
                                  {(r.room_assignments || []).length > 0
                                    ? ` · Room ${(r.room_assignments || []).map((a) => a.room_number).join(", ")}`
                                    : ""}
                                  {r.booking_reference ? ` · ${r.booking_reference}` : ""}
                                </option>
                              ))}
                            </Select>
                            <div className="flex gap-3 flex-wrap">
                              <button
                                onClick={() => handleTransferCredit(c.id)}
                                disabled={!transferTo || transferring}
                                className={btn.rowPrimary}
                              >
                                {transferring ? "Moving..." : "Move the credit"}
                              </button>
                              <button onClick={closeTransfer} className={btn.rowSecondary}>Cancel</button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {refundError && (
                    <p className="text-red-600 text-lg bg-red-50 border border-red-200 rounded-lg px-4 py-2">{refundError}</p>
                  )}
                  {Number(selectedFolio.credit_on_file.total) > 0 && (
                    <p className="text-lg text-green-700/80">
                      Already counted in Total Paid above — this is the part not covering a charge yet.
                      It applies automatically to the next night, or hand it back now with Refund.
                    </p>
                  )}
                </div>
              )}

              {/* The guest's loyalty points and email-offers answer (phase-108):
                  for whoever takes payment at the desk. The developer only for
                  now (owner, 2026-12-02; the backend's LOYALTY_DESK_ROLES). */}
              {selectedFolio.reservation && staffRole === "developer" && (
                <LoyaltyPanel
                  folio={selectedFolio}
                  onChanged={() => {
                    refreshSelectedFolio();
                    loadFolios();
                  }}
                />
              )}

              {/* Charges */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Charges<Tip id="folios.charges" /></h3>
                {trailNote && <p className="text-lg text-orange-700">{trailNote}</p>}
                {/* Surfaced so a missing/short room charge doesn't read as a
                    bug — postStayChargesForDay silently excludes a
                    complementary room's own share when it posts. */}
                {selectedFolio.complementary_rooms && selectedFolio.complementary_rooms.length > 0 && (
                  <div className="bg-purple-50 border border-purple-200 rounded-lg px-5 py-3 flex items-center gap-3 flex-wrap">
                    <RoomStatusTag status="complementary" />
                    <span className="text-lg text-purple-700">
                      Room{selectedFolio.complementary_rooms.length > 1 ? "s" : ""} {selectedFolio.complementary_rooms.join(", ")} {selectedFolio.complementary_rooms.length > 1 ? "are" : "is"} complementary — no room charge posts for {selectedFolio.complementary_rooms.length > 1 ? "them" : "it"}.
                    </span>
                  </div>
                )}
                {selectedFolio.reservation?.actual_check_in && Number(selectedFolio.reservation?.total_rate) > 0 && (
                  <div className="bg-[color:var(--text-color)]/3 border border-(--accent-2) rounded-lg px-5 py-3 text-lg text-[color:var(--text-color)]/76">
                    Original Total Cost of Accommodation: <span className="font-bold text-[color:var(--black)]">{money(selectedFolio.reservation.total_rate)}</span>
                    <span className="block text-base mt-1">
                      Reference only — not part of the balance below. Room charges are billed night by night; use this if you need to compare against a later discount.
                    </span>
                    {(() => {
                      // Below the room's price when booked: by how much, and why (owner, 2026-10-15).
                      const r = selectedFolio.reservation;
                      const nights = Math.max(1, Math.ceil((new Date(r.check_out) - new Date(r.check_in)) / (1000 * 60 * 60 * 24)));
                      const price = Number(r.standard_rate || 0) * Number(r.rooms_booked || 1) * nights;
                      if (!price || price - Number(r.total_rate) < 1) return null;
                      return (
                        <span className="block text-base mt-1 text-amber-800">
                          Below the room&apos;s price of {money(price)} ({money(r.standard_rate)} a night){r.rate_note ? <> because: &ldquo;{r.rate_note}&rdquo;</> : " - no reason was recorded (booked before reasons were asked for)."}
                        </span>
                      );
                    })()}
                  </div>
                )}
                {(!selectedFolio.items || selectedFolio.items.length === 0) ? (
                  <p className="text-xl text-[color:var(--text-color)]/76">No charges yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {selectedFolio.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between items-start gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl"
                      >
                        <span className="min-w-0 break-words">
                          <span className="capitalize">
                            {item.description}
                            <span className="text-[color:var(--text-color)]/68 ml-2">({CHARGE_TYPE_LABELS[item.item_type] || item.item_type}{chargedToRoom(item) ? ", charged to room" : byAccount && (item.item_type === "adjustment" || item.item_type === "correction") ? `, ${ACCOUNT_LABELS[item.account] || "Room"}` : ""})</span>
                            {item.bill_no && <span className="text-[color:var(--text-color)]/68 ml-2">· Bill No {item.bill_no}</span>}
                            {Number(item.service_charge) > 0 && <span className="text-[color:var(--text-color)]/68 ml-2">· Service Charge {money(item.service_charge)}</span>}
                            {(item.is_manager || item.is_complementary) && (
                              <span className="ml-2"><StatusBadge status={item.is_manager ? "manager" : "complementary"} /></span>
                            )}
                          </span>
                          {/* When the line was actually rung up (owner, 2026-12-06):
                              the posting time, not the business day it belongs to. */}
                          <span className="block text-base text-[color:var(--text-color)]/60 mt-1">
                            {item.created_at
                              ? formatDateTime(item.created_at)
                              : item.date
                                ? formatDateTime(item.date)
                                : "Date not recorded"}
                          </span>
                        </span>
                        <span className="flex items-center gap-3 shrink-0">
                          <StatusBadge status={chargeSettlement.get(item.id)} />
                          <span className="font-bold whitespace-nowrap">{money(item.total)}</span>
                          {trailButton("charge", item.id)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedFolio.status !== "closed" && !readOnly && (
                  <div className="flex flex-col gap-4 mt-2">
                    <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">Add a charge<Tip id="folios.addCharge" /></p>
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Charge Type<Tip id="folios.chargeType" /></label>
                        <Select
                          value={itemForm.item_type}
                          onChange={(e) => setItemForm({ ...itemForm, item_type: e.target.value, description: "", amount: "" })}
                          className={field.select}
                        >
                          {allowedChargeTypes.map((t) => <option key={t} value={t}>{CHARGE_TYPE_LABELS[t]}</option>)}
                        </Select>
                      </div>
                      {chargeNeedsAccount && (
                        <div className="flex flex-col gap-2">
                          <label className={field.label}>Account *<Tip id="folios.chargeAccount" /></label>
                          <Select value={itemForm.account} onChange={(e) => setItemForm({ ...itemForm, account: e.target.value })} className={field.select}>
                            <option value="">Choose...</option>
                            {ACCOUNTS.map((a) => <option key={a} value={a}>{ACCOUNT_LABELS[a]}</option>)}
                          </Select>
                        </div>
                      )}
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Amount (₦) *<Tip id="folios.amount" /></label>
                        <MoneyInput
                          allowDecimal
                          value={itemForm.amount}
                          onChange={(amount) => setItemForm({ ...itemForm, amount, negative_amount: amount ? "" : itemForm.negative_amount })}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Amount (negative charge)<Tip id="folios.negativeAmount" /></label>
                        <MoneyInput
                          allowDecimal
                          value={itemForm.negative_amount}
                          onChange={(negative_amount) => setItemForm({ ...itemForm, negative_amount, amount: negative_amount ? "" : itemForm.amount })}
                          className={`${field.input} border-2 border-red-500 focus:border-red-600`}
                        />
                        <p className="text-base text-red-600">
                          Enter the amount to take off the bill, without a minus sign. Leave this empty for a normal charge.
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Tax ({itemForm.tax_mode === "percentage" ? "%" : "₦"})<Tip id="folios.tax" /></label>
                        <div className="flex flex-col gap-2">
                          <Select
                            value={itemForm.tax_mode}
                            onChange={(e) => setItemForm({ ...itemForm, tax_mode: e.target.value })}
                            className={`${field.select} w-auto`}
                          >
                            <option value="fixed">Fixed (₦)</option>
                            <option value="percentage">Percentage (%)</option>
                          </Select>
                          <MoneyInput allowDecimal grouped={itemForm.tax_mode !== "percentage"} value={itemForm.tax} onChange={(tax) => setItemForm({ ...itemForm, tax })} className={field.input} />
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Discount ({itemForm.discount_mode === "percentage" ? "%" : "₦"})<Tip id="folios.discount" /></label>
                        <div className="flex flex-col gap-2">
                          <Select
                            value={itemForm.discount_mode}
                            onChange={(e) => setItemForm({ ...itemForm, discount_mode: e.target.value })}
                            className={`${field.select} w-auto`}
                          >
                            <option value="fixed">Fixed (₦)</option>
                            <option value="percentage">Percentage (%)</option>
                          </Select>
                          <MoneyInput allowDecimal grouped={itemForm.discount_mode !== "percentage"} value={itemForm.discount} onChange={(discount) => setItemForm({ ...itemForm, discount })} className={field.input} />
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Description *<Tip id="folios.description" /></label>
                        <AutoGrowTextarea value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} className={field.textarea} />
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Remarks (optional)<Tip id="folios.chargeRemarks" /></label>
                      <AutoGrowTextarea value={itemForm.notes} onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })} className={field.textarea} />
                    </div>
                    {itemForm.item_type === "adjustment" && (
                      <p className="text-lg text-[color:var(--text-color)]/60 -mt-1">
                        To discount or correct an already-posted charge (e.g. a night-audit room charge), don't edit that
                        line — post a new adjustment here with a <strong>negative amount</strong> instead
                        (e.g. -3000.00). This keeps the original charge visible for audit.
                      </p>
                    )}
                    <button onClick={handleAddItem} disabled={addingItem || !chargeReady} className={`${btn.primary} self-start`}>
                      {addingItem ? "Adding..." : "Add Charge"}
                    </button>
                    {/* Never leave a disabled button unexplained — this one
                        needed a description and never said so, which read as
                        the button being broken (owner, 2026-09-27). */}
                    {!chargeReady && !addingItem && (
                      <p className="text-lg text-[color:var(--text-color)]/68">{chargeBlockReason}</p>
                    )}
                  </div>
                )}
              </section>

              {/* Payments */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Payments<Tip id="folios.payments" /></h3>
                {(!selectedFolio.payments || selectedFolio.payments.length === 0) ? (
                  <p className="text-xl text-[color:var(--text-color)]/76">No payments recorded yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {selectedFolio.payments.map((p) => {
                      const isRefund = p.status === "refunded";
                      const isHighlighted = p.id === highlightPaymentId;
                      return (
                        <div
                          key={p.id}
                          ref={isHighlighted ? highlightedPaymentRef : null}
                          className={`flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 rounded-lg px-5 py-3 text-xl ${
                            isHighlighted
                              ? "bg-[color:var(--emphasis)]/5 ring-1 ring-[color:var(--emphasis)]/50"
                              : "bg-[color:var(--text-color)]/3"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-medium">{isRefund ? "Refund" : "Payment"} · {formatPaymentMethod(p.payment_method)}</span>
                            {p.notes && <span className="text-[color:var(--text-color)]/68 ml-2">· {p.notes}</span>}
                            <span className="flex flex-wrap items-center gap-1 text-base text-[color:var(--text-color)]/60">
                              <span className="font-mono">{p.payment_reference}</span>
                              <CopyIconButton value={p.payment_reference} />
                              {p.receipt_number && <>· Receipt #{p.receipt_number}</>}
                              <span className="whitespace-nowrap">· {formatDateTime(p.payment_date)}</span>
                            </span>
                          </div>
                          <span className="flex items-center gap-3 flex-wrap shrink-0 max-sm:w-full max-sm:justify-between">
                            <span className={`font-bold whitespace-nowrap ${isRefund ? "text-red-600" : "text-green-700"}`}>
                              {isRefund ? "−" : ""}{money(p.amount)}
                            </span>
                            {/* Any payment's receipt, again, any time (owner, 2026-12-04). */}
                            <button type="button" onClick={() => setTransactionReceipt({ kind: "payment", ids: [p.id] })} className={`${btn.rowSecondary} whitespace-nowrap`}>
                              Print Receipt
                            </button>
                            {trailButton("payment", p.id)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedFolio.status !== "closed" && !readOnly && (
                  <div className="flex flex-col gap-4 mt-2">
                    {paymentError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{paymentError}</p>}
                    <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68">
                      Record a payment
                      {" "}— {byAccount
                        ? paymentForm.account
                          ? `${ACCOUNT_LABELS[paymentForm.account]} due: ${money(Math.max(0, Number(selectedFolio.accounts[paymentForm.account]?.guest_due || 0)))}`
                          : `total due: ${money(owing)}`
                        : hasOutstandingBalance ? `balance due: ${money(selectedFolio.balance)}` : hasCreditBalance ? `credit on account: ${money(Math.abs(Number(selectedFolio.balance)))}` : "balance settled"}
                      <Tip id="folios.recordPayment" />
                    </p>
                    {byAccount && (
                      <div className="flex flex-col gap-2 max-w-[32rem]">
                        <label className={field.label}>Paying For *<Tip id="folios.payingFor" /></label>
                        <Select value={paymentForm.account} onChange={(e) => setPaymentForm({ ...paymentForm, account: e.target.value })} className={field.select}>
                          <option value="">Choose...</option>
                          {ACCOUNTS.map((a) => (
                            <option key={a} value={a}>
                              {ACCOUNT_LABELS[a]} - owes {money(Math.max(0, Number(selectedFolio.accounts[a]?.guest_due || 0)))}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                    <PaymentSplitRows splits={paymentForm.splits} setSplits={(splits) => setPaymentForm({ ...paymentForm, splits })} />
                    {hasOutstandingBalance && (
                      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                        <div className="flex flex-col gap-2">
                          <label className={field.label}>Tax ({paymentForm.tax_mode === "percentage" ? "%" : "₦"}) — optional<Tip id="folios.paymentTax" /></label>
                          <div className="flex flex-col gap-2">
                            <Select
                              value={paymentForm.tax_mode}
                              onChange={(e) => setPaymentForm({ ...paymentForm, tax_mode: e.target.value })}
                              className={`${field.select} w-auto`}
                            >
                              <option value="fixed">Fixed (₦)</option>
                              <option value="percentage">Percentage (%)</option>
                            </Select>
                            <MoneyInput
                              allowDecimal
                              grouped={paymentForm.tax_mode !== "percentage"}
                              value={paymentForm.tax}
                              onChange={(tax) => setPaymentForm({ ...paymentForm, tax })}
                              className={field.input}
                            />
                          </div>
                        </div>
                        <div className="flex flex-col gap-2">
                          <label className={field.label}>Discount ({paymentForm.discount_mode === "percentage" ? "%" : "₦"}) — optional<Tip id="folios.paymentDiscount" /></label>
                          <div className="flex flex-col gap-2">
                            <Select
                              value={paymentForm.discount_mode}
                              onChange={(e) => setPaymentForm({ ...paymentForm, discount_mode: e.target.value })}
                              className={`${field.select} w-auto`}
                            >
                              <option value="fixed">Fixed (₦)</option>
                              <option value="percentage">Percentage (%)</option>
                            </Select>
                            <MoneyInput
                              allowDecimal
                              grouped={paymentForm.discount_mode !== "percentage"}
                              value={paymentForm.discount}
                              onChange={(discount) => setPaymentForm({ ...paymentForm, discount })}
                              className={field.input}
                            />
                          </div>
                        </div>
                        {(paymentTaxAmount > 0 || paymentDiscountAmount > 0) && (
                          <p className="text-lg text-[color:var(--text-color)]/68 col-span-2 max-sm:col-span-1">
                            → balance after tax/discount: <strong>{money(Math.max(paymentBase + paymentTaxAmount - paymentDiscountAmount, 0))}</strong>
                          </p>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Receipt Number<Tip id="folios.paymentReceipt" /></label>
                        <input
                          type="text"
                          placeholder="e.g. from the receipt book"
                          value={paymentForm.receipt_number}
                          onChange={(e) => setPaymentForm({ ...paymentForm, receipt_number: e.target.value })}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Remarks<Tip id="folios.paymentRemarks" /></label>
                        <AutoGrowTextarea
                          placeholder="e.g. cash received at front desk"
                          value={paymentForm.notes}
                          onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                          className={field.textarea}
                        />
                      </div>
                    </div>
                    <button onClick={handleRecordPayment} disabled={recordingPayment || !hasValidPaymentSplits || Boolean(paymentAdjustmentProblem)} className={`${btn.success} self-start`}>
                      {recordingPayment ? "Recording..." : "Record Payment"}
                    </button>
                    {paymentAdjustmentProblem && <p className="text-lg text-red-600">{paymentAdjustmentProblem}</p>}
                  </div>
                )}

                {/* Refunding a credit is allowed even on a closed folio — a folio
                    auto-closes the moment a credit appears, so this is the normal
                    case, not an edge case gated behind "still open". */}
                {/* Receptionists and managers only — see canRefund. The API refuses every other
                    role, so the form is hidden rather than left to 403. */}
                {hasCreditBalance && canRefund() && (
                  <div className="flex flex-col gap-4 mt-2 border-t border-(--accent-2) pt-6">
                    {refundError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{refundError}</p>}
                    <p className="text-lg font-semibold uppercase tracking-wide text-red-600">Record a refund to the guest<Tip id="folios.refund" /></p>
                    {byAccount && (
                      <div className="flex flex-col gap-2 max-w-[32rem]">
                        <label className={field.label}>Refund From *<Tip id="folios.refundFrom" /></label>
                        <Select value={refundForm.account} onChange={(e) => setRefundForm({ ...refundForm, account: e.target.value })} className={field.select}>
                          <option value="">Choose...</option>
                          {ACCOUNTS.filter((a) => accountCredit(a) > 0).map((a) => (
                            <option key={a} value={a}>
                              {ACCOUNT_LABELS[a]} - credit {money(accountCredit(a))}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Amount (₦) *<Tip id="folios.refundAmount" /></label>
                        <MoneyInput
                          allowDecimal
                          placeholder={`Credit on account: ${money(byAccount ? accountCredit(refundForm.account) : Math.abs(Number(selectedFolio.balance)))}`}
                          value={refundForm.amount}
                          onChange={(amount) => setRefundForm({ ...refundForm, amount })}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Method *<Tip id="folios.refundMethod" /></label>
                        <Select value={refundForm.payment_method} onChange={(e) => setRefundForm({ ...refundForm, payment_method: e.target.value })} className={field.select}>
                          <option value="">Select how the money left</option>
                          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{formatPaymentMethod(m)}</option>)}
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Receipt Number<Tip id="folios.refundReceipt" /></label>
                        <input
                          type="text"
                          placeholder="e.g. from the receipt book"
                          value={refundForm.receipt_number}
                          onChange={(e) => setRefundForm({ ...refundForm, receipt_number: e.target.value })}
                          className={field.input}
                        />
                      </div>
                      <div className="col-span-2 max-sm:col-span-1 flex flex-col gap-2">
                        <label className={field.label}>Remarks<Tip id="folios.refundRemarks" /></label>
                        <AutoGrowTextarea
                          placeholder="e.g. cash refunded to guest at checkout"
                          value={refundForm.notes}
                          onChange={(e) => setRefundForm({ ...refundForm, notes: e.target.value })}
                          className={field.textarea}
                        />
                      </div>
                    </div>
                    <button onClick={handleRecordRefund} disabled={recordingRefund || !refundForm.amount || !refundForm.payment_method || (byAccount && !refundForm.account)} className={`${btn.dangerSolid} self-start`}>
                      {recordingRefund ? "Recording..." : "Record Refund"}
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </Modal>
      )}

      {/* Reopening a closed bill - a manager only, for a charge found after
          checkout (owner, 2026-12-07: stained sheets). */}
      {reopenOpen && selectedFolio && (
        <Modal
          onClose={() => { if (!reopening) setReopenOpen(false); }}
          title={`Reopen folio ${selectedFolio.folio_number}`}
          size="sm"
        >
          <div className="flex flex-col gap-4">
            <p className="text-xl">
              Reopening lets you post a charge that was missed at checkout, such as a penalty for damage. The bill will
              show a balance again and stays open until it is settled.
            </p>
            <p className="text-lg text-[color:var(--text-color)]/68">
              The reason below is recorded in the Audit Trail with your name.
            </p>
            <div className="flex flex-col gap-2">
              <label className={field.label}>Why is it being reopened? *</label>
              <AutoGrowTextarea
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="e.g. Guest stained the sheets; penalty agreed after checkout"
                className={field.textarea}
              />
            </div>
            {reopenError && (
              <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{reopenError}</p>
            )}
            <button
              type="button"
              onClick={handleReopenFolio}
              disabled={reopening || !reopenReason.trim()}
              className={`${btn.primary} self-start`}
            >
              {reopening ? "Reopening..." : "Reopen the folio"}
            </button>
          </div>
        </Modal>
      )}

      {/* ==== Refund Credit Confirmation ==== */}
      {refundCreditTarget && (
        <RefundCreditModal
          credit={refundCreditTarget}
          reference={refundCreditTarget.deposit_reference}
          guestName={selectedFolio?.reservation?.guest_name}
          busy={refundingCreditId === refundCreditTarget.id}
          onConfirm={handleRefundCredit}
          onClose={() => setRefundCreditTarget(null)}
        />
      )}

      {transactionReceipt && (
        <ReceiptModal
          kind={transactionReceipt.kind}
          ids={transactionReceipt.ids}
          refund={transactionReceipt.refund}
          onClose={() => setTransactionReceipt(null)}
        />
      )}
      {rateCorrectionFor && (
        <CorrectRateDialog
          reservation={rateCorrectionFor}
          onClose={() => setRateCorrectionFor(null)}
          onDone={handleRateCorrected}
        />
      )}
      {confirmDialog}
    </>
  );
}

// `note`: a red line under the value (an early checkout).
// Each account in its own colour, so Room, F&B and Laundry stand apart at a
// glance (owner, 2026-11-26): a tint, a coloured edge and label. The amount
// stays red when the account owes and green when it is settled or in credit.
const ACCOUNT_COLOURS = {
  room: { box: "bg-indigo-50 border-indigo-200 border-l-indigo-500", label: "text-indigo-800" },
  fnb: { box: "bg-amber-50 border-amber-200 border-l-amber-500", label: "text-amber-800" },
  laundry: { box: "bg-teal-50 border-teal-200 border-l-teal-500", label: "text-teal-800" },
};

function AccountStat({ account, value, owes }) {
  const c = ACCOUNT_COLOURS[account];
  return (
    <div className={`border border-l-4 rounded-lg px-5 py-4 ${c.box}`}>
      <p className={`text-lg font-semibold uppercase tracking-wide mb-1 ${c.label}`}>
        {ACCOUNT_LABELS[account]} Account<Tip id={`folios.account.${account}`} />
      </p>
      <p className={`text-2xl font-bold break-words ${owes ? "text-red-600" : "text-green-700"}`}>{value}</p>
    </div>
  );
}

function SummaryStat({ label, value, tone, tip, note, noteTitle, tags }) {
  const valueColor =
    tone === "danger" ? "text-red-600" : tone === "success" ? "text-green-700" : "text-[color:var(--black)]";
  return (
    <div className="bg-[color:var(--text-color)]/5 border-1 border-gray-200 rounded-lg px-5 py-4">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">{label}{tip && <Tip id={tip} />}</p>
      <p className={`text-2xl font-bold ${valueColor} truncate`}>{value}</p>
      {tags && <div className="mt-1.5">{tags}</div>}
      {note && <p className="text-xl font-semibold text-red-600 mt-1" title={noteTitle}>{note}</p>}
    </div>
  );
}
