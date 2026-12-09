"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminReservations.jsx (2026-09-28).
import { useDraft } from "@/lib/pms/drafts";
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import Toast from "@/components/pms/Toast";
import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams, useNavigate } from "@/lib/pms/router";
import { IoClose, IoFilter, IoCalendarOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import AwaitingDatesPanel from "@/components/pms/reservations/AwaitingDatesPanel";
import { fetchAwaitingDates } from "@/lib/pms/api/awaiting-dates-api";
import StatusBadge from "@/components/pms/StatusBadge";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import RoomAssignmentPicker from "@/components/pms/RoomAssignmentPicker";
import { NotCleanWarning, roomOptionText } from "@/components/pms/CleaningTag";
import ContactRow from "@/components/pms/ContactRow";
import ReceiptModal from "@/components/pms/ReceiptModal";
import RefundCreditModal from "@/components/pms/RefundCreditModal";
import PaymentSplitRows, { splitsComplete } from "@/components/pms/PaymentSplitRows";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import { btn, field, sectionTitle, table } from "@/components/pms/ui";
import MoneyInput from "@/components/pms/MoneyInput";
import { useWebSocketContext } from "@/components/pms/live/PmsLive";
import {
  fetchReservations,
  fetchReservationById,
  updateReservation,
  cancelReservationById,
  markNoShow,
  undoNoShow,
  undoExpiredHold,
  confirmReservationById,
  emergencyCheckout,
  exportReservations,
  checkInReservation,
  assignRoom,
  checkOutReservation,
  extendStay,
  changeRoomType,
  changeReservationDates,
  fetchAvailableRoomNumbers,
} from "@/lib/pms/api/reservations-pms-api";
import { fetchFolios, fetchDeposits, recordDeposit, applyDeposit, refundDeposit, fetchGuestCredit, transferDepositCredit } from "@/lib/pms/api/folios-api";
import { fetchInHouse } from "@/lib/pms/api/front-office-api";
import { canRefund } from "@/lib/pms/auth";
import { fetchRoomDetails } from "@/lib/pms/api/room-data";
import { hasPassedNoonCutoff, currentBusinessDateISO, addDaysISO } from "@/lib/pms/dates";
import { formatPaymentMethod, money, formatDate, formatTime } from "@/lib/pms/format";

import DateInput from "@/components/pms/DateInput";
import { adjustmentProblem, adjustmentMax } from "@/lib/pms/validation";
import { currentBranchId } from "@/lib/pms/session";
import GuestName from "@/components/pms/GuestName";
import { withGuestTags } from "@/lib/pms/guest-tags";
import Pagination from "@/components/pms/Pagination";
import EmailStatusTag from "@/components/pms/EmailStatusTag";
import AttendanceTick, { reservationStatus, useAttendanceTicks } from "@/components/pms/AttendanceTick";
import { Tip } from "@/components/pms/Tip";
import { ReferralCodeDialog, canUseReferralCodes } from "@/components/pms/ReferralCodeField";
import HoldCountdown from "@/components/pms/HoldCountdown";
import SectionHeading from "@/components/pms/SectionHeading";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";
const STATUSES = ["hold", "confirmed", "active", "completed", "cancelled"];
// A reservation's check_in/check_out are UTC-midnight markers for a date.
const isoDateOf = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const nightsBetween = (fromISO, toISO) =>
  fromISO && toISO ? Math.round((Date.parse(toISO) - Date.parse(fromISO)) / (24 * 60 * 60 * 1000)) : 0;

export default function AdminReservationsPage() {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  // Bookings, or the bookings awaiting dates (phase-100); the tab opens on
  // ?tab=awaiting, as Alerts links to it.
  const [tab, setTab] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "awaiting" ? "awaiting" : "bookings"));
  const [awaitingCount, setAwaitingCount] = useState(0);
  useEffect(() => {
    fetchAwaitingDates().then((d) => setAwaitingCount((d || []).length), () => {});
  }, []);
  const navigate = useNavigate();
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");
  // A branch not yet on the PMS: website bookings get a Attended tick (phase-98).
  const ticksOn = useAttendanceTicks(true);
  const columnCount = ticksOn ? 8 : 7;

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 10;

  const [statusFilter, setStatusFilter] = useDraft("filters:reservations:status", "all");
  const [sourceFilter, setSourceFilter] = useDraft("filters:reservations:source", "");
  const [channelFilter, setChannelFilter] = useDraft("filters:reservations:channel", "");
  const [startDate, setStartDate] = useDraft("filters:reservations:from", "");
  const [endDate, setEndDate] = useDraft("filters:reservations:to", "");
  const [noShowOnly, setNoShowOnly] = useDraft("filters:reservations:no-show", false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterDropdownRef = useRef(null);

  const [selectedReservation, setSelectedReservation] = useState(null);
  // Which one is open is kept like a draft, so leaving the page and coming
  // back lands on it again (owner, 2026-12-02).
  const [keptStayId, setKeptStayId] = useDraft("dialog:reservation", null);
  // The Referral Code dialog over Edit Booking (backend phase-110).
  const [referralDialog, setReferralDialog] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reservationFolio, setReservationFolio] = useState(null);
  const [editFields, setEditFields] = useState({ special_requests: "", total_rate: "", discount_mode: "percentage", discount: "", rate_note: "" });
  // Tracks which reservation the Discount field's value currently applies
  // to, so a not-yet-saved discount survives closing and reopening the SAME
  // reservation (e.g. flicking over to Folios and back) without leaking
  // into a DIFFERENT reservation opened afterward.
  const lastEditedReservationIdRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportStartDate, setExportStartDate] = useState("");
  const [exportEndDate, setExportEndDate] = useState("");
  const [exportStatuses, setExportStatuses] = useState({ active: true, confirmed: true });

  const [assigningRoom, setAssigningRoom] = useState(false);
  const [newCheckOutDate, setNewCheckOutDate] = useState("");
  const [extending, setExtending] = useState(false);
  // Live-tracks the Room Assignments picker's current (possibly-unsaved)
  // slots — reported up via onSlotsChange so Confirm can tell whether
  // "Save Room Assignments" still needs to be clicked first.
  const [pendingRoomSlots, setPendingRoomSlots] = useState([]);

  // === Change Room Type ===
  const [roomTypeChoices, setRoomTypeChoices] = useState([]);
  const [loadingRoomTypeChoices, setLoadingRoomTypeChoices] = useState(false);
  const [selectedNewRoomTypeId, setSelectedNewRoomTypeId] = useState("");
  const [newTypeRoomOptions, setNewTypeRoomOptions] = useState(null);
  const [loadingNewTypeRoomOptions, setLoadingNewTypeRoomOptions] = useState(false);
  const [newTypeRoomSlots, setNewTypeRoomSlots] = useState([""]);
  const [changingRoomType, setChangingRoomType] = useState(false);
  const [roomTypeChangeError, setRoomTypeChangeError] = useState(null);

  const EMPTY_DEPOSIT_FORM = { splits: [{ amount: "", payment_method: "" }], receipt_number: "", notes: "" };
  const [deposits, setDeposits] = useState([]);
  const [depositForm, setDepositForm] = useState(EMPTY_DEPOSIT_FORM);
  const [recordingDeposit, setRecordingDeposit] = useState(false);
  const [depositError, setDepositError] = useState("");
  const [depositActionLoading, setDepositActionLoading] = useState(null);

  // Pending deposits left over from this guest's *other* reservations —
  // credit they can reclaim on this one. Loaded alongside the deposits list;
  // "other" excludes anything already shown in the Deposits section above.
  const [guestCredit, setGuestCredit] = useState([]);
  const [creditActionLoading, setCreditActionLoading] = useState(null);

  // Shown right after recording a deposit so the reference number is on
  // screen long enough to write down or copy — not an auto-fading toast.
  const [transactionReceipt, setTransactionReceipt] = useState(null);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelError, setCancelError] = useState("");
  const [confirmingId, setConfirmingId] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmError, setConfirmError] = useState("");
  const [modalError, setModalError] = useState("");
  // Stay Dates (2026-09-27): its own state and its own error, separate from
  // the Details form, because a date change is saved on its own through
  // change-dates — it re-prices the stay, so it must never ride along
  // silently with Save Changes or Confirm.
  const [stayDates, setStayDates] = useState({ check_in: "", check_out: "" });
  const [datesError, setDatesError] = useState("");
  const [changingDates, setChangingDates] = useState(false);
  const [showEarlyCheckoutConfirm, setShowEarlyCheckoutConfirm] = useState(false);
  const [earlyCheckoutError, setEarlyCheckoutError] = useState("");

  // quiet: a socket-driven refresh repaints the table in place. A status
  // changing elsewhere shouldn't blank the list someone is reading.
  const loadReservations = useCallback(async ({ quiet = false } = {}) => {
    try {
      if (!quiet) setLoading(true);
      const params = { page, limit };
      if (statusFilter !== "all") params.status = statusFilter;
      if (sourceFilter.trim()) params.source = sourceFilter.trim();
      if (channelFilter.trim()) params.booking_channel = channelFilter.trim();
      if (startDate && endDate) {
        params.start_date = startDate;
        params.end_date = endDate;
      }
      if (noShowOnly) params.is_no_show = true;

      const result = await fetchReservations(params);
      setReservations(result.data || []);
      setTotalPages(result.totalPages || 1);
      setError(null);
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load reservations.") + " Please refresh the page.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [page, statusFilter, sourceFilter, channelFilter, startDate, endDate, noShowOnly]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  useEffect(() => setPage(1), [statusFilter, sourceFilter, channelFilter, startDate, endDate, noShowOnly]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target)) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { subscribe, isConnected } = useWebSocketContext();
  // Fires on every reservation state change now (created, room assigned,
  // confirmed, checked in/out, cancelled, no-show, hold expired), so a row
  // never sits showing the status it had when the page loaded.
  useEffect(() => subscribe(() => loadReservations({ quiet: true }), "reservations"), [subscribe, loadReservations]);

  // Re-fetch whenever the socket (re)connects (e.g. after a backend
  // restart) so a page left open recovers instead of sitting on a load
  // failure or stale data. Same pattern as AdminOverview.jsx/AdminRooms.jsx.
  useEffect(() => {
    if (!isConnected) return;
    loadReservations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  const openDetail = async (reservation) => {
    setKeptStayId(reservation.id);
    setDetailLoading(true);
    setReservationFolio(null);
    setDeposits([]);
    setGuestCredit([]);
    setDepositForm(EMPTY_DEPOSIT_FORM);
    setDepositError("");
    setModalError("");
    try {
      const [full, folioResult, depositsResult] = await Promise.all([
        fetchReservationById(reservation.id),
        fetchFolios({ reservation_id: reservation.id }),
        fetchDeposits({ reservation_id: reservation.id }),
      ]);
      setSelectedReservation(full);

      if (full.guest_id) {
        fetchGuestCredit(full.guest_id)
          .then((credit) => setGuestCredit((credit || []).filter((c) => c.reservation_id !== full.id)))
          .catch(() => setGuestCredit([]));
      }

      const folio = (folioResult.data && folioResult.data[0]) || null;
      // Discount is a one-shot calculator, not a persisted field — normally
      // starts blank/0% so it doesn't imply a discount is already applied.
      // Exception: reopening the SAME reservation (without a folio yet)
      // keeps whatever was there, re-derived against the freshly-loaded
      // base rate rather than the stale total_rate, so the two fields never
      // show something inconsistent with each other.
      setEditFields((prev) => {
        const keepDiscount =
          lastEditedReservationIdRef.current === full.id && !folio && Number(prev.discount || 0) > 0;

        if (!keepDiscount) {
          return {
            special_requests: full.special_requests || "",
            total_rate: full.total_rate ?? "",
            check_in: full.check_in ? new Date(full.check_in).toISOString().split("T")[0] : "",
            discount_mode: "percentage",
            discount: "",
            rate_note: full.rate_note || "",
          };
        }

        const nights = Math.max(1, Math.ceil((new Date(full.check_out) - new Date(full.check_in)) / (1000 * 60 * 60 * 24)));
        const baseTotal = Number(full.room_type?.base_rate || 0) * Number(full.rooms_booked || 1) * nights;
        const discountValue = Number(prev.discount || 0);
        const discountAmount = prev.discount_mode === "percentage" ? baseTotal * (discountValue / 100) : discountValue;

        return {
          special_requests: full.special_requests || "",
          total_rate: Math.max(baseTotal - discountAmount, 0),
          check_in: full.check_in ? new Date(full.check_in).toISOString().split("T")[0] : "",
          discount_mode: prev.discount_mode,
          discount: prev.discount,
          rate_note: prev.rate_note || full.rate_note || "",
        };
      });
      lastEditedReservationIdRef.current = full.id;
      setStayDates({ check_in: isoDateOf(full.check_in), check_out: isoDateOf(full.check_out) });
      setDatesError("");

      setReservationFolio(folio);
      setDeposits(Array.isArray(depositsResult) ? depositsResult : []);
      setPendingRoomSlots((full.room_assignments || []).map((ra) => ra.room_number));
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load reservation.") + " Please refresh the page.");
    } finally {
      setDetailLoading(false);
    }
  };

  // Lets other pages (Room Chart) deep-link straight to one reservation's
  // detail view, e.g. /admin/reservations?reservation_id=123 — clicking a
  // "hold" bar there routes here since Confirm is what a receptionist
  // usually needs to do next, and it's right there in this modal's footer.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get("reservation_id");
    if (id) {
      openDetail({ id: Number(id) });
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeDetail = () => {
    setSelectedReservation(null);
    setKeptStayId(null);
    setReservationFolio(null);
    setDeposits([]);
    setGuestCredit([]);
    setDepositForm(EMPTY_DEPOSIT_FORM);
    setDepositError("");
    setModalError("");
    setShowEarlyCheckoutConfirm(false);
    setEarlyCheckoutError("");
    setPendingRoomSlots([]);
    setSelectedNewRoomTypeId("");
    setNewTypeRoomOptions(null);
    setNewTypeRoomSlots([""]);
    setRoomTypeChangeError(null);
  };

  // A stay left open on the last visit opens again.
  useEffect(() => {
    if (keptStayId) queueMicrotask(() => openDetail({ id: keptStayId }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCancelModal = (reservation) => {
    setCancelTarget(reservation);
    setCancelReason("");
    setCancelError("");
    setIsCancelOpen(true);
  };

  const closeCancelModal = () => {
    setIsCancelOpen(false);
    setCancelTarget(null);
    setCancelReason("");
    setCancelError("");
  };

  const openConfirmModal = (reservation) => {
    setConfirmTarget(reservation);
    setConfirmError("");
  };

  const closeConfirmModal = () => {
    setConfirmTarget(null);
    setConfirmError("");
  };

  // Shared by handleSaveEdit and handleQuickConfirm — Confirm used to only
  // ever send the reservation ID, never these in-progress field values, so
  // editing Total Rate and then clicking Confirm (instead of Save Changes
  // first) silently discarded the edit. Both actions now build the same
  // payload so Confirm can persist a pending edit before it disappears.
  const buildReservationUpdatePayload = () => {
    const updatePayload = {
      special_requests: editFields.special_requests,
    };
    // Total Rate is read-only once a folio exists (see the field below) —
    // don't send it in that case, since it no longer reflects anything
    // that's actually still editable from here.
    if (!reservationFolio) {
      updatePayload.total_rate = editFields.total_rate === "" ? null : Number(editFields.total_rate);
      // Why it is below the price - the server refuses a lower rate without it.
      if (editBelowPrice) updatePayload.rate_note = editFields.rate_note.trim();
    }
    // No check_in here any more: dates are changed from Stay Dates, which
    // goes through change-dates (availability, rooms, hold and price). The
    // server still routes a check_in sent this way through the same guard,
    // for an older build, but this page no longer relies on it.
    return updatePayload;
  };

  const handleSaveEdit = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: "Save the changes to this booking?", confirmLabel: "Yes, save" }))) return;
    const problem = adjustmentProblem("The total rate", editFields.total_rate)
      || adjustmentProblem("The discount", editFields.discount, editFields.discount_mode)
      || (editRateNoteMissing ? "This rate is below the room's price. Say why in Reason for the Lower Rate." : "");
    if (problem) {
      setModalError(problem);
      return;
    }
    try {
      setSaving(true);
      await updateReservation(selectedReservation.id, buildReservationUpdatePayload());
      setSuccessMessage("Reservation updated.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadReservations();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to update reservation.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      setActionLoading(true);
      await cancelReservationById(cancelTarget.id, cancelReason);
      setSuccessMessage("Reservation cancelled.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeCancelModal();
      if (selectedReservation?.id === cancelTarget.id) closeDetail();
      loadReservations();
    } catch (err) {
      setCancelError(err.response?.data?.message || "Failed to cancel reservation.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleQuickConfirm = async () => {
    if (!confirmTarget) return;
    try {
      setConfirmingId(confirmTarget.id);
      // If Confirm was opened from the currently-open detail modal, there
      // may be an unsaved Total Rate / Special Requests edit sitting in
      // editFields — persist it first so it's never silently lost.
      if (selectedReservation?.id === confirmTarget.id) {
        if (editRateNoteMissing) {
          setConfirmError("This booking's rate is below the room's price. Say why in Reason for the Lower Rate, then confirm.");
          return;
        }
        await updateReservation(confirmTarget.id, buildReservationUpdatePayload());
      }
      await confirmReservationById(confirmTarget.id);
      setSuccessMessage("Reservation confirmed.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeConfirmModal();
      if (selectedReservation?.id === confirmTarget.id) closeDetail();
      loadReservations();
    } catch (err) {
      setConfirmError(err.response?.data?.message || "Failed to confirm reservation.");
    } finally {
      setConfirmingId(null);
    }
  };

  const handleToggleNoShow = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: selectedReservation?.is_no_show ? "Undo the no-show?" : "Mark this booking as a no-show?", details: selectedReservation?.is_no_show ? [] : ["The room is released for others to book."], confirmLabel: selectedReservation?.is_no_show ? "Yes, undo it" : "Yes, mark no-show", danger: !selectedReservation?.is_no_show }))) return;
    try {
      setActionLoading(true);
      if (selectedReservation.is_no_show) {
        await undoNoShow(selectedReservation.id);
      } else {
        await markNoShow(selectedReservation.id);
      }
      setSuccessMessage("Reservation updated.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadReservations();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to update no-show status.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReclaimExpiredHold = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: "Restore this expired hold?", details: ["The room is held for this guest again."], confirmLabel: "Yes, restore it" }))) return;
    try {
      setActionLoading(true);
      await undoExpiredHold(selectedReservation.id);
      setSuccessMessage("Hold reclaimed — room re-reserved for this guest.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadReservations();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to reclaim hold.");
    } finally {
      setActionLoading(false);
    }
  };

  const hasValidDepositSplits = splitsComplete(depositForm.splits);

  const handleRecordDeposit = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: "Record this reservation credit?", confirmLabel: "Yes, record it" }))) return;
    setDepositError("");
    if (!hasValidDepositSplits) { setDepositError("Enter a valid amount for each method."); return; }
    try {
      setRecordingDeposit(true);
      const result = await recordDeposit({
        reservation_id: selectedReservation.id,
        payments: depositForm.splits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
        receipt_number: depositForm.receipt_number || null,
        notes: depositForm.notes || null,
      });
      const [deps, folioResult] = await Promise.all([
        fetchDeposits({ reservation_id: selectedReservation.id }),
        fetchFolios({ reservation_id: selectedReservation.id }),
      ]);
      setDeposits(Array.isArray(deps) ? deps : []);
      setReservationFolio((folioResult.data && folioResult.data[0]) || null);
      setDepositForm(EMPTY_DEPOSIT_FORM);
      setTransactionReceipt({ kind: "deposit", ids: result.deposits.map((d) => d.id) });
    } catch (err) {
      setDepositError(err.response?.data?.message || "Failed to record deposit.");
    } finally {
      setRecordingDeposit(false);
    }
  };

  const handleApplyDeposit = async (depositId) => {
    if (!(await confirm({ question: "Apply this credit to the bill?", confirmLabel: "Yes, apply it" }))) return;
    try {
      setDepositActionLoading(depositId);
      await applyDeposit(depositId);
      const [deps, folioResult] = await Promise.all([
        fetchDeposits({ reservation_id: selectedReservation.id }),
        fetchFolios({ reservation_id: selectedReservation.id }),
      ]);
      setDeposits(Array.isArray(deps) ? deps : []);
      setReservationFolio((folioResult.data && folioResult.data[0]) || null);
    } catch (err) {
      setDepositError(err.response?.data?.message || "Failed to apply deposit.");
    } finally {
      setDepositActionLoading(null);
    }
  };

  // Moving a credit to a different booking. The same guest can end up with
  // two accounts (they gave a different phone number last time), and the
  // automatic match can't see that — a person does (owner, 2026-09-16).
  // Restricted to the roles that can refund: money is moving either way.
  const [transferCreditId, setTransferCreditId] = useState(null);
  const [transferTo, setTransferTo] = useState("");
  const [inHouseOptions, setInHouseOptions] = useState([]);

  const openTransfer = async (depositId) => {
    setTransferCreditId(depositId);
    setTransferTo("");
    setDepositError(null);
    try {
      const list = await fetchInHouse();
      // Whoever is in the house right now, minus this stay itself — Apply
      // already covers putting a credit on its own booking.
      setInHouseOptions((Array.isArray(list) ? list : []).filter((r) => r.id !== selectedReservation?.id));
    } catch {
      setInHouseOptions([]);
    }
  };

  const closeTransfer = () => {
    setTransferCreditId(null);
    setTransferTo("");
  };

  const handleTransferCredit = async (depositId) => {
    if (!(await confirm({ question: "Move this credit to the other booking?", confirmLabel: "Yes, move it" }))) return;
    try {
      setDepositActionLoading(depositId);
      setDepositError(null);
      await transferDepositCredit(depositId, Number(transferTo));
      closeTransfer();
      const deps = await fetchDeposits({ reservation_id: selectedReservation.id });
      setDeposits(Array.isArray(deps) ? deps : []);
    } catch (err) {
      setDepositError(err.response?.data?.message || "Failed to move the credit.");
    } finally {
      setDepositActionLoading(null);
    }
  };

  const handleApplyCredit = async (depositId) => {
    if (!(await confirm({ question: "Apply this credit to the bill?", confirmLabel: "Yes, apply it" }))) return;
    try {
      setCreditActionLoading(depositId);
      await applyDeposit(depositId, selectedReservation.id);
      const [credit, folioResult] = await Promise.all([
        fetchGuestCredit(selectedReservation.guest_id),
        fetchFolios({ reservation_id: selectedReservation.id }),
      ]);
      setGuestCredit((credit || []).filter((c) => c.reservation_id !== selectedReservation.id));
      setReservationFolio((folioResult.data && folioResult.data[0]) || null);
    } catch (err) {
      setDepositError(err.response?.data?.message || "Failed to apply credit.");
    } finally {
      setCreditActionLoading(null);
    }
  };

  // Confirmed and given a payout method first (see RefundCreditModal) - this
  // used to pay the credit out on a single click.
  const [refundDepositTarget, setRefundDepositTarget] = useState(null);
  const handleRefundDeposit = async (refundMethod) => {
    const depositId = refundDepositTarget?.id;
    if (!depositId) return;
    try {
      setDepositActionLoading(depositId);
      await refundDeposit(depositId, refundMethod);
      setRefundDepositTarget(null);
      const deps = await fetchDeposits({ reservation_id: selectedReservation.id });
      setDeposits(Array.isArray(deps) ? deps : []);
      setTransactionReceipt({ kind: "deposit", ids: [depositId], refund: true });
    } catch (err) {
      setDepositError(err.response?.data?.message || "Failed to refund deposit.");
      setRefundDepositTarget(null);
    } finally {
      setDepositActionLoading(null);
    }
  };

  const handleEarlyCheckout = async () => {
    if (!selectedReservation) return;
    try {
      setActionLoading(true);
      setEarlyCheckoutError("");
      const reservationId = selectedReservation.id;
      await emergencyCheckout(reservationId);
      setShowEarlyCheckoutConfirm(false);
      closeDetail();
      // Straight to the folio rather than back to the list: the stay was just
      // re-priced to the nights actually slept and its final night billed, so
      // this is the moment the balance is correct and the guest is still
      // standing there to settle it.
      navigate(`/pms/folios?reservation_id=${reservationId}`);
    } catch (err) {
      setEarlyCheckoutError(err.response?.data?.message || "Failed to process early checkout.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckIn = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: `Check in ${selectedReservation?.guest_name || "this guest"}?`, confirmLabel: "Yes, check in" }))) return;
    try {
      setActionLoading(true);
      const checkedInId = selectedReservation.id;
      const checkedIn = await checkInReservation(checkedInId);
      // A credit from an earlier stay that could not move is said, not lost
      // behind the jump to the folio.
      if (checkedIn?.credit_carry_error) {
        setModalError(`Checked in, but ${checkedIn.credit_carry_error}`);
        loadReservations();
        return;
      }
      closeDetail();
      loadReservations();
      // Straight to the folio so staff can record payment right away —
      // covers a hold that was paid but never recorded, or a guest paying
      // now at the front desk.
      navigate(`/pms/folios?reservation_id=${checkedInId}`);
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to check in.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: `Check out ${selectedReservation?.guest_name || "this guest"}?`, details: ["The room is freed and goes to housekeeping."], confirmLabel: "Yes, check out" }))) return;
    try {
      setActionLoading(true);
      await checkOutReservation(selectedReservation.id);
      setSuccessMessage("Guest checked out.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadReservations();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to check out.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleAssignRoom = async (roomNumbers) => {
    if (!selectedReservation) return;
    try {
      setAssigningRoom(true);
      await assignRoom(selectedReservation.id, roomNumbers);
      const full = await fetchReservationById(selectedReservation.id);
      setSelectedReservation(full);
      loadReservations();
      setSuccessMessage("Room assignments saved.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to assign room.");
    } finally {
      setAssigningRoom(false);
    }
  };

  const handleExtendStay = async () => {
    if (!selectedReservation || !newCheckOutDate || extendProblem) return;
    if (!(await confirm({ question: "Extend this stay?", details: ["The new nights are billed at the stay's own rate."], confirmLabel: "Yes, extend the stay" }))) return;
    try {
      setExtending(true);
      await extendStay(selectedReservation.id, newCheckOutDate);
      setSuccessMessage("Stay extended.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadReservations();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to extend stay.");
    } finally {
      setExtending(false);
    }
  };

  // Past nights are already consumed and don't need the new type to have
  // been available then — for an already-checked-in stay, only today
  // onward through check_out actually matters (mirrors the same window the
  // backend itself re-validates against in changeRoomType).
  const roomTypeChangeWindowStart = (reservation) => {
    if (!reservation) return null;
    const checkIn = new Date(reservation.check_in);
    if (reservation.actual_check_in && !reservation.actual_check_out) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return today > checkIn ? today : checkIn;
    }
    return checkIn;
  };

  // Refetches whenever a different reservation's detail is opened.
  useEffect(() => {
    if (!selectedReservation) {
      setRoomTypeChoices([]);
      return;
    }
    const windowStart = roomTypeChangeWindowStart(selectedReservation);
    setLoadingRoomTypeChoices(true);
    fetchRoomDetails(windowStart.toISOString().split("T")[0], selectedReservation.check_out)
      .then((data) => setRoomTypeChoices(data.room_types || []))
      .catch(() => setRoomTypeChoices([]))
      .finally(() => setLoadingRoomTypeChoices(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedReservation?.id]);

  // Refetches whenever staff picks a different new room type to switch to.
  useEffect(() => {
    if (!selectedReservation || !selectedNewRoomTypeId) {
      setNewTypeRoomOptions(null);
      return;
    }
    const windowStart = roomTypeChangeWindowStart(selectedReservation);
    setLoadingNewTypeRoomOptions(true);
    setNewTypeRoomSlots([""]);
    fetchAvailableRoomNumbers({
      roomTypeId: selectedNewRoomTypeId,
      checkIn: windowStart.toISOString().split("T")[0],
      checkOut: selectedReservation.check_out,
    })
      .then((data) => setNewTypeRoomOptions(data))
      .catch(() => setNewTypeRoomOptions({ available: [], unlabeled_rooms: 0, labeled_rooms: 0 }))
      .finally(() => setLoadingNewTypeRoomOptions(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNewRoomTypeId]);

  const handleChangeDates = async () => {
    if (!selectedReservation) return;
    if (!(await confirm({ question: "Change the stay's dates?", details: ["Availability, the held rooms and the price follow the new dates."], confirmLabel: "Yes, change the dates" }))) return;
    const saved = { check_in: isoDateOf(selectedReservation.check_in), check_out: isoDateOf(selectedReservation.check_out) };
    const payload = {};
    if (stayDates.check_in !== saved.check_in) payload.check_in = stayDates.check_in;
    if (stayDates.check_out !== saved.check_out) payload.check_out = stayDates.check_out;
    if (!payload.check_in && !payload.check_out) return;
    try {
      setChangingDates(true);
      setDatesError("");
      await changeReservationDates(selectedReservation.id, payload);
      const full = await fetchReservationById(selectedReservation.id);
      setSelectedReservation(full);
      // The rate on screen and the discount calculator's night count both
      // read editFields; without this they'd describe the old dates (the
      // same stale-price problem the room-type change had).
      setEditFields((prev) => ({ ...prev, total_rate: full.total_rate ?? "", check_in: isoDateOf(full.check_in) }));
      setStayDates({ check_in: isoDateOf(full.check_in), check_out: isoDateOf(full.check_out) });
      loadReservations();
      setSuccessMessage("Stay dates updated.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setDatesError(err.response?.data?.message || "Failed to change the dates.");
    } finally {
      setChangingDates(false);
    }
  };

  const handleChangeRoomType = async () => {
    if (!selectedReservation || !selectedNewRoomTypeId) return;
    if (!(await confirm({ question: "Change the room type?", details: ["The stay is priced at the new room type."], confirmLabel: "Yes, change it" }))) return;
    try {
      setChangingRoomType(true);
      setRoomTypeChangeError(null);
      const roomNumbers = newTypeRoomSlots.map((s) => s.trim()).filter(Boolean);
      await changeRoomType(selectedReservation.id, {
        new_room_type_id: Number(selectedNewRoomTypeId),
        room_numbers: roomNumbers,
      });
      const full = await fetchReservationById(selectedReservation.id);
      setSelectedReservation(full);
      // The price on screen is rendered from editFields, seeded once when
      // the modal opened — so without this it kept showing the OLD room
      // type's total while the reservation underneath had been re-rated
      // (owner, 2026-09-27). Only the rate is re-seeded: special_requests
      // and the discount calculator are whatever the user has been typing,
      // and a room-type change is no reason to discard that.
      setEditFields((prev) => ({ ...prev, total_rate: full.total_rate ?? "" }));
      setPendingRoomSlots((full.room_assignments || []).map((ra) => ra.room_number));
      setSelectedNewRoomTypeId("");
      setNewTypeRoomOptions(null);
      setNewTypeRoomSlots([""]);
      loadReservations();
      setSuccessMessage("Room type changed.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setRoomTypeChangeError(err.response?.data?.message || "Failed to change room type.");
    } finally {
      setChangingRoomType(false);
    }
  };

  const handleExport = async () => {
    const statuses = Object.keys(exportStatuses).filter((s) => exportStatuses[s]);
    if (exportStartDate && exportEndDate && exportEndDate < exportStartDate) {
      setExportError("The end date can't be before the start date.");
      return;
    }
    try {
      setExporting(true);
      setExportError("");
      await exportReservations({ branchId: currentBranchId(), statuses, startDate: exportStartDate, endDate: exportEndDate });
      setIsExportOpen(false);
    } catch (err) {
      setExportError(err.response?.data?.message || "Failed to export reservations.");
    } finally {
      setExporting(false);
    }
  };

  const res = selectedReservation;
  const canModify = res && res.status !== "cancelled" && res.status !== "completed";
  // Whether rooms show if they are clean (Housekeeping, Step 3): only for a
  // guest in the house (a move) or arriving today - not a booking ahead.
  const cleaningVerb = !res
    ? null
    : res.status === "active"
      ? "move the guest"
      : String(res.check_in || "").slice(0, 10) <= currentBusinessDateISO()
        ? "check the guest in"
        : null;

  // Check In waits for the booked arrival (owner, 2026-09-27) — the server
  // refuses it too. "Today" is the business day, as it is for the server: at
  // 2am the guest would be occupying the previous night, which the booking
  // doesn't cover.
  const businessToday = currentBusinessDateISO();
  const arrivalAhead = Boolean(res) && isoDateOf(res.check_in) > businessToday;
  const canChangeDates = Boolean(res) && canModify && !res.actual_check_in && !res.is_no_show;
  const savedDates = res ? { check_in: isoDateOf(res.check_in), check_out: isoDateOf(res.check_out) } : null;
  const datesChanged = Boolean(savedDates) &&
    (stayDates.check_in !== savedDates.check_in || stayDates.check_out !== savedDates.check_out);
  const oldNights = savedDates ? Math.max(1, nightsBetween(savedDates.check_in, savedDates.check_out)) : 0;
  const newNights = nightsBetween(stayDates.check_in, stayDates.check_out);
  const checkInMoved = Boolean(savedDates) && stayDates.check_in !== savedDates.check_in;
  const datesBlockReason = !stayDates.check_in || !stayDates.check_out
    ? "Pick both dates."
    : newNights < 1
      ? "Check-out has to be at least one night after check-in."
      : checkInMoved && stayDates.check_in < businessToday
        ? `Check-in can't be earlier than today, ${formatDate(businessToday)}.`
        : "";
  // Extending moves check-out later; the server refuses anything else.
  const extendMin = res ? addDaysISO(isoDateOf(res.check_out), 1) : "";
  const extendProblem = res && newCheckOutDate && newCheckOutDate < extendMin
    ? `The new check-out has to be after the current one, ${formatDate(res.check_out)}.`
    : "";
  // Same arithmetic the server uses: the booking's own per-night rate,
  // carried to the new night count, so a negotiated rate stays negotiated.
  const newTotal = res && newNights >= 1
    ? Math.round((Number(res.total_rate || 0) / oldNights) * newNights * 100) / 100
    : 0;
  // Informational only — extending is allowed with an outstanding balance
  // (standard hotel practice; the balance simply grows with the added
  // nights), this just surfaces that fact next to the Extend button.
  const hasOutstandingBalance = Boolean(reservationFolio) && Number(reservationFolio.balance) > 0;
  // Read-only display for the Details section — sourced from the Deposits
  // ledger below rather than the free-editable field it used to be, since
  // that let staff overwrite the running total the ledger maintains
  // (recordDeposit adds to reservation.deposit_amount server-side; a manual
  // edit here would silently corrupt that running total instead of
  // replacing it). Refunded deposits no longer count as held.
  const depositsTotal = deposits
    .filter((d) => d.status !== "refunded")
    .reduce((sum, d) => sum + Number(d.amount || 0), 0);

  // Base total the Discount field below is calculated against — the same
  // (base_rate + breakfast) × rooms × nights formula the backend falls back
  // to when no override is set (reservations.service.ts's
  // createReservationHold). This used to be base_rate alone, silently
  // dropping breakfast from the base a discount gets applied to — so
  // discounting a breakfast-inclusive reservation left its total_rate
  // permanently room-only, the same corruption postStayChargesForDay was
  // just fixed to stop double-billing (reservation 1337/CDB251 hit this:
  // total_rate=213,000, six nights room-only, when five of those nights had
  // already been billed at the true 40,500/night). Only relevant pre-folio,
  // same as Total Rate itself.
  const discountNights = res
    ? Math.max(1, Math.ceil((new Date(res.check_out) - new Date(editFields.check_in || res.check_in)) / (1000 * 60 * 60 * 24)))
    : 1;
  const discountBreakfastRate = res && !res.without_breakfast ? Number(res.room_type?.breakfast_rate || 0) : 0;
  const discountBaseTotal = res
    ? (Number(res.room_type?.base_rate || 0) + discountBreakfastRate) * Number(res.rooms_booked || 1) * discountNights
    : 0;
  // The room's price for this booking - the one it was made against
  // (standard_rate), else today's - as the server checks it. A rate below it
  // needs a reason (owner, 2026-10-15); under a naira is rounding.
  const editPriceTotal = res
    ? (Number(res.standard_rate) || Number(res.room_type?.base_rate || 0) + discountBreakfastRate)
      * Number(res.rooms_booked || 1)
      * Math.max(1, Math.ceil((new Date(res.check_out) - new Date(res.check_in)) / (1000 * 60 * 60 * 24)))
    : 0;
  const editBelowPrice = Boolean(res) && !reservationFolio && editFields.total_rate !== "" && editFields.total_rate !== null
    && editPriceTotal - Number(editFields.total_rate) >= 1;
  const editRateNoteMissing = editBelowPrice && !String(editFields.rate_note || "").trim();

  // Discount is a one-shot calculator, not a persisted field — touching it
  // recomputes Total Rate from the base total every time, so it always
  // reflects "base minus this discount" rather than compounding on top of
  // whatever was already typed there.
  const handleDiscountChange = (patch) => {
    const nextFields = { ...editFields, ...patch };
    const value = Number(nextFields.discount || 0);
    const discountAmount = nextFields.discount_mode === "percentage" ? discountBaseTotal * (value / 100) : value;
    nextFields.total_rate = Math.max(discountBaseTotal - discountAmount, 0);
    setEditFields(nextFields);
  };

  // Confirm used to only ever send the reservation ID — an amount typed
  // into the credit form without clicking "Record Reservation Credit", or a room
  // number typed into the picker without clicking "Save Room Assignments",
  // would just be silently lost the moment Confirm ran. Both are now
  // required to be resolved (recorded/saved, or cleared) before Confirm is
  // clickable at all. Rooms must also actually be assigned (not just have
  // no dangling unsaved edit) — now that room numbers are the real source
  // of truth for occupancy, a confirmed reservation with no room assigned
  // is exactly the gap that used to let a reservation slip through to
  // check-in with no room number at all.
  const hasUnsavedDeposit = depositForm.splits.some((s) => s.amount);
  const savedRoomNumbers = (res?.room_assignments || []).map((ra) => ra.room_number);
  const roomsBookedCount = Number(res?.rooms_booked || 1);
  const hasUnsavedRoomAssignment =
    pendingRoomSlots.length !== savedRoomNumbers.length ||
    pendingRoomSlots.some((v, i) => v !== savedRoomNumbers[i]);
  const roomAssignmentIncomplete = savedRoomNumbers.length < roomsBookedCount;
  const confirmBlockedReason = res?.is_no_show
    ? "This reservation is marked as no-show — undo the no-show first if the guest still needs this booking honored."
    : res?.is_expired_hold
    ? "This hold expired and its room was released — reclaim the hold first if the guest still wants this booking."
    : hasUnsavedDeposit
      ? "Record the reservation credit (or clear the amount field) before confirming."
      : hasUnsavedRoomAssignment
        ? "Save the room assignment changes (or revert them) before confirming."
        : roomAssignmentIncomplete
          ? `Assign a room number to all ${roomsBookedCount} room(s) before confirming.`
          : null;

  return (
    <>
      <Toast message={successMessage} onClose={() => setSuccessMessage("")} />

      <div data-component="AdminReservations" className="flex flex-col items-start gap-[3rem]">
        <PageHeader
          icon={IoCalendarOutline}
          tipId="reservations.page"
          title="Bookings"
          actions={
            tab === "awaiting" ? null : (
            <>
              <div className="relative" ref={filterDropdownRef}>
                <button
                  onClick={() => setIsFilterOpen(!isFilterOpen)}
                  className={`bg-(--card) border-1 border-gray-300 rounded-3xl py-2.5 px-6 flex items-center gap-2 text-lg font-semibold cursor-pointer`}
                  title="Filter"
                >
                  <IoFilter size={22} /> Filters
                </button>
                {isFilterOpen && (
                  // Opens from the button's left edge on a phone, where the
                  // button sits at the left of the screen: from its right edge
                  // it started off the screen and the filters were cut off
                  // (2026-10-02).
                  <div className="absolute right-0 max-sm:right-auto max-sm:left-0 mt-2 w-[28rem] max-w-[calc(100vw-2rem)] bg-(--card) border border-(--accent-2) rounded-xl shadow-xl z-20 text-xl overflow-hidden font-primary p-6 flex flex-col gap-5">
                    <div>
                      <p className="text-lg font-bold text-[color:var(--text-color)]/84 uppercase tracking-widest mb-3">Status<Tip id="reservations.filter.status" /></p>
                      <div className="grid grid-cols-3 gap-2">
                        {["all", ...STATUSES].map((s) => (
                          <button
                            key={s}
                            onClick={() => setStatusFilter(s)}
                            className={`py-2 rounded-lg text-lg capitalize cursor-pointer transition-all ${statusFilter === s ? "bg-[color:var(--emphasis)] text-white font-bold" : "bg-black/4 text-[color:var(--text-color)] hover:bg-black/8"}`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex items-center min-w-0">
                        <input type="text" placeholder="Source" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className={`${field.input} min-w-0`} />
                        <Tip id="reservations.filter.source" />
                      </div>
                      <div className="flex items-center min-w-0">
                        <input type="text" placeholder="Booking Channel" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className={`${field.input} min-w-0`} />
                        <Tip id="reservations.filter.channel" />
                      </div>
                    </div>
                    {/* One under the other, each named: side by side in this
                        narrow panel, neither date had room to show itself. */}
                    <div>
                      <p className="text-lg font-bold text-[color:var(--text-color)]/84 uppercase tracking-widest mb-3">Dates<Tip id="reservations.filter.dates" /></p>
                      <div className="flex flex-col gap-3">
                        <label className="grid grid-cols-[4rem_1fr] items-center gap-3 text-lg">
                          <span className="text-[color:var(--text-color)]/68">From</span>
                          <DateInput
                            value={startDate}
                            onChange={(e) => {
                              const from = e.target.value;
                              setStartDate(from);
                              if (from && endDate && from > endDate) setEndDate(from);
                            }}
                            className={field.input}
                          />
                        </label>
                        <label className="grid grid-cols-[4rem_1fr] items-center gap-3 text-lg">
                          <span className="text-[color:var(--text-color)]/68">To</span>
                          <DateInput value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={field.input} />
                        </label>
                      </div>
                    </div>
                    <label className="flex items-center gap-3 cursor-pointer text-lg">
                      <input type="checkbox" checked={noShowOnly} onChange={(e) => setNoShowOnly(e.target.checked)} className="w-5 h-5 accent-[var(--emphasis)] cursor-pointer" />
                      No-shows only
                      <Tip id="reservations.filter.noShows" />
                    </label>
                  </div>
                )}
              </div>
              <button onClick={() => setIsExportOpen(true)} className={btn.primary}>Export</button>
            </>
            )
          }
        >
          {/* Bookings awaiting dates (owner, 2026-11-18; backend phase-100). */}
          <PageTabs
            tabs={[
              { key: "bookings", label: "Bookings" },
              { key: "awaiting", label: "Awaiting Dates", badge: awaitingCount, badgeLabel: "bookings awaiting dates" },
            ]}
            active={tab}
            onChange={setTab}
          />
        </PageHeader>

        {tab === "awaiting" ? (
          <AwaitingDatesPanel onCount={setAwaitingCount} onMessage={setSuccessMessage} />
        ) : (
        <>
        <SectionHeading title="Bookings" tip="reservations.bookings.heading" />

        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="reservations.col.guest" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Check-In<Tip id="reservations.col.checkIn" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Check-Out<Tip id="reservations.col.checkOut" /></th>
                  <th className={table.th}>Status<Tip id="reservations.col.status" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Source<Tip id="reservations.col.source" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Booked<Tip id="reservations.col.booked" /></th>
                  {ticksOn && <th className={table.th}>Attended<Tip id="reservations.col.attended" /></th>}
                  <th className={table.th}>Actions<Tip id="reservations.col.actions" /></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={columnCount} className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                ) : error ? (
                  <tr><td colSpan={columnCount} className="px-8 py-10 text-center text-red-600 text-xl">{error}</td></tr>
                ) : reservations.length === 0 ? (
                  <tr><td colSpan={columnCount} className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No reservations match filter.</td></tr>
                ) : (
                  reservations.map((r) => (
                    <tr key={r.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd} font-medium`}>
                        <div className="flex items-center gap-3 flex-wrap">
                          <GuestName name={r.guest_name} tags={r.guest_tags} />
                          {r.is_no_show && (
                            <span className="text-sm font-bold uppercase tracking-wide text-red-700 bg-red-100 px-2 py-1 rounded-full whitespace-nowrap">No-Show</span>
                          )}
                          {r.is_expired_hold && (
                            <span className="text-sm font-bold uppercase tracking-wide text-orange-700 bg-orange-100 px-2 py-1 rounded-full whitespace-nowrap">Hold Expired</span>
                          )}
                          <EmailStatusTag status={r.email_status} />
                        </div>
                        <div className="text-base text-[color:var(--text-color)]/68">{r.booking_reference}</div>
                      </td>
                      <td className={`${table.td} hidden md:table-cell`}>{formatDate(r.check_in)}</td>
                      <td className={`${table.td} hidden md:table-cell`}>{formatDate(r.check_out)}</td>
                      <td className={table.td}><StatusBadge status={reservationStatus(r)} /></td>
                      {/* "OTA, Walk-in" when an OTA pays for part of the stay
                          and the guest for the rest. Already in the right case,
                          so no capitalize here — it would keep OTA readable but
                          turn "Walk-in" into "Walk-In". */}
                      <td className={`${table.td} hidden md:table-cell`}>{r.source_label || r.source || "N/A"}</td>
                      {/* When the booking was made (Lagos time) - owner, 2026-11-19: to see when a website booking came in. */}
                      <td className={`${table.td} hidden md:table-cell whitespace-nowrap`}>
                        <div>{formatDate(r.created_at)}</div>
                        <div className="text-base text-(--text-color)/68 flex items-center gap-2">
                          {formatTime(r.created_at)}
                          <HoldCountdown reservation={r} />
                        </div>
                      </td>
                      {ticksOn && (
                        <td className={table.td}>
                          <AttendanceTick
                            reservation={r}
                            onTicked={(message) => {
                              setSuccessMessage(message);
                              loadReservations({ quiet: true });
                            }}
                          />
                        </td>
                      )}
                      <td className={table.td}>
                        <div className={table.actions}>
                          {/* No row-level quick-confirm anymore — confirming
                              now requires rooms to already be assigned (see
                              confirmReservation's mandate), and this list has
                              no room picker to fix that from. "View" opens
                              the detail modal, which has both the Room
                              Assignments picker and its own gated Confirm. */}
                          <button onClick={() => openDetail(r)} className={btn.rowPrimary}>View</button>
                          {(r.status === "hold" || r.status === "confirmed") && (
                            <button onClick={() => openCancelModal(r)} className={btn.rowDanger}>Cancel</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>

        <Pagination page={page} totalPages={totalPages} onPage={setPage} />
        </>
        )}
      </div>

      {/* ==== Reservation Detail Modal ==== */}
      {(res || detailLoading) && (
        <Modal
          onClose={closeDetail}
          loading={detailLoading || !res}
          title={res ? <GuestName name={res.guest_name} tags={res.guest_tags} /> : ""}
          subtitle={res ? `Booking Ref: ${res.booking_reference || res.id}` : ""}
          badge={res && (
            <span className="flex items-center gap-2">
              <StatusBadge status={reservationStatus(res)} />
              {res.is_no_show && (
                <span className="inline-block px-3 py-1 rounded-full text-lg font-bold leading-tight whitespace-nowrap bg-red-100 text-red-700">No-Show</span>
              )}
              {res.is_expired_hold && (
                <span className="inline-block px-3 py-1 rounded-full text-lg font-bold leading-tight whitespace-nowrap bg-orange-100 text-orange-700">Hold Expired</span>
              )}
            </span>
          )}
          size="lg"
          footer={res && (
            <>
              <button onClick={closeDetail} className={btn.secondary}>Close</button>
              <button
                onClick={() => navigate(`/pms/folios?reservation_id=${res.id}`)}
                disabled={!reservationFolio}
                className={btn.secondary}
                title={!reservationFolio ? "No folio linked to this reservation yet" : undefined}
              >
                Go to Folio
              </button>
              {res.status === "hold" && (
                <button
                  onClick={() => openConfirmModal(res)}
                  disabled={confirmingId === res.id || Boolean(confirmBlockedReason)}
                  title={confirmBlockedReason || undefined}
                  className={btn.success}
                >
                  {confirmingId === res.id ? "Confirming..." : "Confirm"}
                </button>
              )}
              {(res.status === "hold" || res.status === "confirmed") && (
                <button onClick={() => openCancelModal(res)} className={btn.danger}>Cancel</button>
              )}
              {canModify && (
                <button onClick={handleToggleNoShow} disabled={actionLoading} className={btn.secondary}>
                  {res.is_no_show ? "Undo No-Show" : "Mark No-Show"}
                </button>
              )}
              {canModify && res.is_expired_hold && (
                <button onClick={handleReclaimExpiredHold} disabled={actionLoading} className={btn.secondary}>
                  Reclaim Hold
                </button>
              )}
              {!res.actual_check_in && canModify && (
                res.status === "confirmed" && !res.is_no_show && !arrivalAhead ? (
                  <button onClick={handleCheckIn} disabled={actionLoading} className={btn.success}>Check In</button>
                ) : (
                  <button
                    disabled
                    title={
                      res.is_no_show
                        ? "Marked as no-show — undo the no-show first if the guest is actually here"
                        : res.status !== "confirmed"
                          ? "Awaiting payment — confirm reservation first"
                          : `Booked to arrive ${formatDate(res.check_in)} — to check in early, move the check-in date to today under Stay Dates first`
                    }
                    className={btn.success}
                  >
                    Check In
                  </button>
                )
              )}
              {/* Whichever of these is actually appropriate depends on whether
                  the scheduled check-out has become due yet (noon Lagos on
                  res.check_out — see hasPassedNoonCutoff) — never both at
                  once, since using the wrong one has a real consequence: a
                  normal Check Out posts a safety-net charge for the
                  ORIGINALLY SCHEDULED last night regardless of when checkout
                  actually happens, which would overbill a guest leaving
                  before reaching that night. Early Checkout corrects
                  check_out to the night actually being left on first, then
                  bills that night (see emergencyCheckout on the backend). */}
              {res.actual_check_in && !res.actual_check_out && (
                hasPassedNoonCutoff(res.check_out) ? (
                  <button onClick={handleCheckOut} disabled={actionLoading} className={btn.success}>Check Out</button>
                ) : (
                  <button onClick={() => setShowEarlyCheckoutConfirm(true)} disabled={actionLoading} className={btn.danger}>Early Checkout</button>
                )
              )}
              <button onClick={handleSaveEdit} disabled={saving} className={btn.primary}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </>
          )}
        >
          {detailLoading || !res ? (
            <LoadingSpinner size="lg" />
          ) : (
            <>
              {modalError && (
                <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{modalError}</p>
              )}

              {/* Stay summary */}
              <div className="grid grid-cols-1 gap-4">
                <InfoCard label="Check-In" tip="reservations.info.checkIn" value={formatDate(res.check_in)} />
                <InfoCard label="Check-Out" tip="reservations.info.checkOut" value={formatDate(res.check_out)} />
                <InfoCard label="Rooms" tip="reservations.info.rooms" value={res.rooms_booked} />
                {/* The room type booked - at the desk, or the guest's own pick
                    on the website (owner, 2026-12-04). */}
                <InfoCard label="Room Type" tip="reservations.info.roomType" value={res.room_type?.name || "Not set"} />
                <InfoCard label="Source" tip="reservations.info.source" value={res.source_label || res.source || "N/A"} />
                {/* The guest's breakfast choice - ticked on the website, or set
                    at the desk (owner, 2026-11-19). Only where the room type
                    has a breakfast price. */}
                {Number(res.room_type?.breakfast_rate || 0) > 0 && (
                  <InfoCard
                    label="Breakfast"
                    tip="reservations.info.breakfast"
                    value={res.without_breakfast ? "Not included" : `Included (${money(res.room_type.breakfast_rate)} per room, per night)`}
                  />
                )}
              </div>

              {/* Contact */}
              <div className="grid grid-cols-1 gap-4">
                <ContactRow type="email" value={res.guest_email} tag={<EmailStatusTag status={res.email_status} />} />
                <ContactRow type="phone" value={res.phone_number} />
              </div>

              {/* Stay dates — before arrival only; a stay in progress is
                  changed from In-House (Extend Stay / Early Checkout). */}
              {canChangeDates && (
                <section className="flex flex-col gap-4">
                  <h3 className={sectionTitle}>Stay Dates<Tip id="reservations.stayDates" /></h3>
                  {arrivalAhead && res.status === "confirmed" && (
                    <div className="text-xl text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-4 py-3 flex flex-col gap-3 items-start">
                      <p>
                        Booked to arrive <strong>{formatDate(res.check_in)}</strong>, so Check In unlocks on that day.
                        If the guest is here early, move the check-in date to today — the extra nights are added to the
                        stay, held for them, and priced at this booking&apos;s own rate.
                      </p>
                      {stayDates.check_in !== businessToday && (
                        <button type="button" className={btn.secondary} onClick={() => setStayDates((p) => ({ ...p, check_in: businessToday }))}>
                          Use today as check-in
                        </button>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Check-In Date<Tip id="reservations.checkInDate" /></label>
                      <DateInput
                        value={stayDates.check_in}
                        min={businessToday}
                        onChange={(e) => {
                          const checkIn = e.target.value;
                          // As on the guest booking sites, check-out moves along rather than
                          // ever sitting on or before check-in (2026-10-02).
                          setStayDates((p) => ({
                            ...p,
                            check_in: checkIn,
                            check_out: checkIn && p.check_out && p.check_out <= checkIn ? addDaysISO(checkIn, 1) : p.check_out,
                          }));
                        }}
                        className={field.input}
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Check-Out Date<Tip id="reservations.checkOutDate" /></label>
                      <DateInput
                        value={stayDates.check_out}
                        min={addDaysISO(stayDates.check_in || businessToday, 1)}
                        onChange={(e) => setStayDates({ ...stayDates, check_out: e.target.value })}
                        className={field.input}
                      />
                    </div>
                  </div>
                  {datesChanged && !datesBlockReason && (
                    <p className="text-xl text-[color:var(--text-color)]/76">
                      {oldNights} night{oldNights === 1 ? "" : "s"} → <strong>{newNights} night{newNights === 1 ? "" : "s"}</strong>
                      {" · "}{money(res.total_rate)} → <strong>{money(newTotal)}</strong>
                    </p>
                  )}
                  {datesChanged && datesBlockReason && (
                    <p className="text-lg text-[color:var(--text-color)]/68">{datesBlockReason}</p>
                  )}
                  {datesError && (
                    <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full">{datesError}</p>
                  )}
                  {datesChanged && (
                    <div className="flex gap-3 flex-wrap">
                      <button onClick={handleChangeDates} disabled={changingDates || Boolean(datesBlockReason)} className={btn.primary}>
                        {changingDates ? "Updating..." : "Update Dates"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setStayDates(savedDates); setDatesError(""); }}
                        disabled={changingDates}
                        className={btn.secondary}
                      >
                        Undo
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* Editable fields */}
              <section className="flex flex-col gap-4">
                <h3 className={sectionTitle}>Details<Tip id="reservations.details" /></h3>
                <div className="flex flex-col gap-2">
                  <label className={field.label}>Special Requests<Tip id="reservations.specialRequests" /></label>
                  <AutoGrowTextarea
                    value={editFields.special_requests}
                    onChange={(e) => setEditFields({ ...editFields, special_requests: e.target.value })}
                    className={field.textarea}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Total Rate (₦)<Tip id="reservations.totalRate" /></label>
                    {reservationFolio ? (
                      // Once a folio exists, the accommodation charge it was
                      // seeded with at confirmation time is already posted —
                      // editing this field wouldn't retroactively adjust that
                      // charge, so showing it as editable here would be
                      // misleading. Use Folios (add a charge/adjustment) to
                      // correct an already-posted amount instead.
                      <div className={`${field.input} bg-[color:var(--text-color)]/3 flex items-center`} title="A folio already exists — this no longer changes the posted accommodation charge. Adjust it from Folios instead.">
                        {money(editFields.total_rate)}
                      </div>
                    ) : (
                      <>
                        <MoneyInput allowDecimal value={editFields.total_rate} onChange={(total_rate) => setEditFields({ ...editFields, total_rate })} className={field.input} />
                        {Number(editFields.discount || 0) > 0 && (
                          <p className="text-base text-[color:var(--text-color)]/60">
                            Base {money(discountBaseTotal)} − {editFields.discount_mode === "percentage" ? `${editFields.discount}%` : money(editFields.discount)} discount
                          </p>
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Total Reservation Credit (₦)<Tip id="reservations.totalCredit" /></label>
                    <div className={`${field.input} bg-[color:var(--text-color)]/3 flex items-center`} title="Set automatically from the Reservation (Credit) ledger below — record it there, not here.">
                      {money(depositsTotal)}
                    </div>
                  </div>
                  {editBelowPrice && (
                    <div className="col-span-2 max-sm:col-span-1 flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
                      <p className="text-xl text-amber-900">
                        This rate is below the room&apos;s price of {money(editPriceTotal)} for the stay - {money(editPriceTotal - Number(editFields.total_rate))} less.
                        Say why before saving or confirming; the reason is kept with the booking and shown to the accountant.
                      </p>
                      <div className="flex flex-col gap-2">
                        <label htmlFor="reservation-rate-note" className={field.label}>Reason for the Lower Rate *<Tip id="reservations.rateNote" /></label>
                        <AutoGrowTextarea
                          id="reservation-rate-note"
                          maxLength={500}
                          placeholder="e.g. corporate rate agreed by the manager"
                          value={editFields.rate_note}
                          onChange={(e) => setEditFields({ ...editFields, rate_note: e.target.value })}
                          className={field.textarea}
                        />
                      </div>
                    </div>
                  )}
                  {reservationFolio && res?.rate_note && (
                    <p className="col-span-2 max-sm:col-span-1 text-lg text-[color:var(--text-color)]/76">
                      Rate below the room&apos;s price because: &ldquo;{res.rate_note}&rdquo;
                    </p>
                  )}
                  {/* An affiliate's referral code (backend phase-110): the developer's only, for now. */}
                  {canUseReferralCodes() && res && (
                    <div className="col-span-2 max-sm:col-span-1 flex flex-wrap items-center gap-4">
                      <span className="text-xl">
                        <span className="font-semibold">Referral code:</span> {res.affiliate_code || "None"}
                        <Tip id="reservations.referralCode" />
                      </span>
                      {res.status !== "cancelled" && !res.is_no_show && !res.actual_check_out && (
                        <button type="button" className={btn.rowSecondary} onClick={() => setReferralDialog(true)}>
                          {res.affiliate_code ? "Change" : "Add"}
                        </button>
                      )}
                    </div>
                  )}
                  {!reservationFolio && (
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Discount ({editFields.discount_mode === "percentage" ? "%" : "₦"})<Tip id="reservations.discount" /></label>
                      <div className="flex flex-col gap-2">
                        <Select
                          value={editFields.discount_mode}
                          onChange={(e) => handleDiscountChange({ discount_mode: e.target.value })}
                          className={`${field.select} w-auto`}
                        >
                          <option value="fixed">Fixed (₦)</option>
                          <option value="percentage">Percentage (%)</option>
                        </Select>
                        <MoneyInput
                          allowDecimal
                          grouped={editFields.discount_mode !== "percentage"}
                          value={editFields.discount}
                          onChange={(discount) => handleDiscountChange({ discount })}
                          className={field.input}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Folio */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Folio<Tip id="reservations.folio" /></h3>
                {reservationFolio ? (
                  <div className="flex justify-between items-center bg-[color:var(--text-color)]/3 border-1 border-gray-200 rounded-lg px-5 py-4 text-xl">
                    <span className="font-medium">
                      {reservationFolio.folio_number}
                      <span className="text-[color:var(--text-color)]/68 ml-3">Balance: {money(reservationFolio.balance)}</span>
                      {Number(reservationFolio.owing ?? reservationFolio.balance) > 0 && <OwedOnTags folio={reservationFolio} className="ml-3" />}
                    </span>
                    <StatusBadge status={reservationFolio.status} />
                  </div>
                ) : (
                  // Confirming the booking opens its folio; there is no
                  // making one by hand (owner, 2026-10-02).
                  <p className="text-xl text-[color:var(--text-color)]/76">
                    {selectedReservation.status === "hold"
                      ? "No folio yet. One opens automatically when the booking is confirmed."
                      : "No folio linked to this reservation."}
                  </p>
                )}
              </section>

              {/* Credit from another stay — pending deposits left over on
                  a *different* reservation for this same guest, newer or
                  older, reclaimable here instead of only on the stay that
                  originally paid it. */}
              {guestCredit.length > 0 && (
                <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                  <h3 className={sectionTitle}>Credit from Another Stay<Tip id="reservations.previousCredit" /></h3>
                  <div className="flex flex-col gap-2">
                    {guestCredit.map((c) => (
                      <div key={c.id} className="flex items-center justify-between bg-[color:var(--text-color)]/3 rounded-lg px-5 py-4 gap-4">
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="text-base text-[color:var(--text-color)]/68 font-mono">
                            {c.deposit_reference}{c.receipt_number && <> · Receipt #{c.receipt_number}</>} · {formatDate(c.deposit_date)}
                            {c.booking_reference && <> · from booking {c.booking_reference}</>}
                          </span>
                          <span className="text-xl font-medium">
                            {money(c.amount)} · <span>{formatPaymentMethod(c.payment_method)}</span>
                          </span>
                        </div>
                        <button
                          onClick={() => handleApplyCredit(c.id)}
                          disabled={creditActionLoading === c.id || !reservationFolio}
                          className={btn.rowSuccess}
                          title={!reservationFolio ? "No folio linked — confirm reservation first" : "Apply this credit to this reservation's folio"}
                        >
                          {creditActionLoading === c.id ? "..." : "Apply"}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Deposits */}
              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={sectionTitle}>Reservation (Credit)<Tip id="reservations.credit" /></h3>
                {deposits.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {deposits.map((dep) => (
                      <div key={dep.id} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between bg-[color:var(--text-color)]/3 rounded-lg px-5 py-4 gap-4">
                          <div className="flex flex-col gap-1 min-w-0">
                            <span className="text-base text-[color:var(--text-color)]/68 font-mono">
                              {dep.deposit_reference}{dep.receipt_number && <> · Receipt #{dep.receipt_number}</>} · {formatDate(dep.deposit_date)}
                            </span>
                            <span className="text-xl font-medium">
                              {money(dep.amount)} · <span>{formatPaymentMethod(dep.payment_method)}</span>
                              {dep.notes && <span className="text-[color:var(--text-color)]/68 ml-2">— {dep.notes}</span>}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                            <StatusBadge status={dep.status} />
                            {/* Its receipt again, any time (owner, 2026-12-04). An
                                overpayment's leftover is receipted with its payment. */}
                            {!dep.source_folio_id && (
                              <button type="button" onClick={() => setTransactionReceipt({ kind: "deposit", ids: [dep.id] })} className={btn.rowSecondary}>
                                Print Receipt
                              </button>
                            )}
                            {dep.status === "refunded" && (
                              <button type="button" onClick={() => setTransactionReceipt({ kind: "deposit", ids: [dep.id], refund: true })} className={btn.rowSecondary}>
                                Print Refund
                              </button>
                            )}
                            {dep.status === "pending" && (
                              <>
                                <button
                                  onClick={() => handleApplyDeposit(dep.id)}
                                  disabled={depositActionLoading === dep.id || !reservationFolio}
                                  className={btn.rowSuccess}
                                  title={!reservationFolio ? "No folio linked — confirm reservation first" : "Settle what this stay owes from this credit"}
                                >
                                  {depositActionLoading === dep.id ? "..." : "Apply"}
                                </button>
                                {/* Receptionists and managers only — see canRefund. Apply stays open
                                    to everyone; moving money to another booking, or paying it back
                                    out, is not. */}
                                {canRefund() && (
                                  <>
                                    <button
                                      onClick={() => openTransfer(dep.id)}
                                      disabled={depositActionLoading === dep.id}
                                      className={btn.rowSecondary}
                                      title="Move this credit to another booking"
                                    >
                                      Transfer
                                    </button>
                                    <button
                                      onClick={() => setRefundDepositTarget(dep)}
                                      disabled={depositActionLoading === dep.id}
                                      className={btn.rowDanger}
                                    >
                                      {depositActionLoading === dep.id ? "..." : "Refund"}
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        {transferCreditId === dep.id && (
                          <div className="flex flex-col gap-3 border border-(--accent-2) rounded-lg px-5 py-4">
                            <p className="text-lg text-[color:var(--text-color)]/68">
                              Move this credit to another booking — for the same guest booked under a different
                              number, whose two stays never matched to one account. It settles whatever that
                              booking owes, and the rest stays claimable there.
                            </p>
                            <Select value={transferTo} onChange={(e) => setTransferTo(e.target.value)} className={field.select}>
                              <option value="">Choose the booking to move it to…</option>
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
                                onClick={() => handleTransferCredit(dep.id)}
                                disabled={!transferTo || depositActionLoading === dep.id}
                                className={btn.rowPrimary}
                              >
                                {depositActionLoading === dep.id ? "Moving..." : "Move the credit"}
                              </button>
                              <button onClick={closeTransfer} className={btn.rowSecondary}>Cancel</button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {depositError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{depositError}</p>}
                {canModify && (
                  <div className="flex flex-col gap-4">
                    <p className={field.label}>New Deposit<Tip id="reservations.newDeposit" /></p>
                    <PaymentSplitRows splits={depositForm.splits} setSplits={(splits) => setDepositForm({ ...depositForm, splits })} />
                    <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Receipt Number<Tip id="reservations.receiptNumber" /></label>
                        <input type="text" placeholder="e.g. from the receipt book" value={depositForm.receipt_number} onChange={(e) => setDepositForm({ ...depositForm, receipt_number: e.target.value })} className={field.input} />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className={field.label}>Remarks (optional)<Tip id="reservations.remarks" /></label>
                        <AutoGrowTextarea value={depositForm.notes} onChange={(e) => setDepositForm({ ...depositForm, notes: e.target.value })} className={field.textarea} />
                      </div>
                    </div>
                    <button onClick={handleRecordDeposit} disabled={recordingDeposit || !hasValidDepositSplits} className={`${btn.primary} self-start`}>
                      {recordingDeposit ? "Recording..." : "Record Reservation Credit"}
                    </button>
                  </div>
                )}
              </section>

              {/* Room Assignments */}
              {canModify && (
                <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                  <h3 className={sectionTitle}>Room Assignments<Tip id="reservations.roomAssignments" /></h3>
                  <RoomAssignmentPicker
                    reservationId={res.id}
                    roomTypeId={res.room_type_id}
                    roomsBooked={res.rooms_booked}
                    initialRoomNumbers={(res.room_assignments || []).map((ra) => ra.room_number)}
                    onSave={handleAssignRoom}
                    saving={assigningRoom}
                    onSlotsChange={setPendingRoomSlots}
                    cleaningVerb={cleaningVerb}
                    warnOnlyNew={res.status === "active"}
                  />
                </section>
              )}

              {/* Change Room Type */}
              {canModify && (
                <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                  <h3 className={sectionTitle}>Change Room Type<Tip id="reservations.changeRoomType" /></h3>
                  <p className="text-lg text-[color:var(--text-color)]/68">
                    Currently {res.room_type?.name || "—"}. Switching moves the guest to a different room type — any
                    nights already billed keep their original rate; every night from here on bills at the new type's rate.
                  </p>
                  {roomTypeChangeError && <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{roomTypeChangeError}</p>}
                  {loadingRoomTypeChoices ? (
                    <LoadingSpinner />
                  ) : (
                    <Select
                      value={selectedNewRoomTypeId}
                      onChange={(e) => setSelectedNewRoomTypeId(e.target.value)}
                      className={field.select}
                    >
                      <option value="">-- Select a new room type --</option>
                      {roomTypeChoices
                        .filter((rt) => rt.room_type_id !== res.room_type_id)
                        .map((rt) => (
                          <option key={rt.room_type_id} value={rt.room_type_id}>
                            {rt.room_type_name} — {rt.available_rooms} available
                          </option>
                        ))}
                    </Select>
                  )}
                  {selectedNewRoomTypeId && (
                    <>
                      {loadingNewTypeRoomOptions ? (
                        <LoadingSpinner />
                      ) : newTypeRoomOptions && newTypeRoomOptions.labeled_rooms > 0 && newTypeRoomOptions.available.length === 0 ? (
                        <p className="text-lg text-red-600">No rooms of this type are currently free.</p>
                      ) : newTypeRoomOptions && newTypeRoomOptions.labeled_rooms > 0 ? (
                        <div className="flex flex-col gap-3">
                          {newTypeRoomSlots.map((value, index) => {
                            const options = newTypeRoomOptions.available.filter(
                              (r) => r.room_number === value || !newTypeRoomSlots.includes(r.room_number),
                            );
                            return (
                              <div key={index} className="flex gap-3 flex-nowrap items-center">
                                <Select
                                  value={value}
                                  onChange={(e) => setNewTypeRoomSlots((prev) => prev.map((v, i) => (i === index ? e.target.value : v)))}
                                  className={field.select}
                                >
                                  <option value="">-- Select a room --</option>
                                  {options.map((r) => (
                                    <option key={r.id} value={r.room_number}>
                                      {cleaningVerb ? roomOptionText(r) : `${r.room_number}${r.status === "complementary" ? " (Complementary)" : ""}`}
                                    </option>
                                  ))}
                                </Select>
                                {newTypeRoomSlots.length > 1 && (
                                  <button type="button" onClick={() => setNewTypeRoomSlots((prev) => prev.filter((_, i) => i !== index))} className={btn.rowSecondary}>
                                    Remove
                                  </button>
                                )}
                              </div>
                            );
                          })}
                          {cleaningVerb && (
                            <NotCleanWarning
                              verb={cleaningVerb}
                              rooms={newTypeRoomSlots.map((n) => newTypeRoomOptions.available.find((r) => r.room_number === n.trim()))}
                            />
                          )}
                          {(!res.rooms_booked || newTypeRoomSlots.length < res.rooms_booked) && (
                            <button type="button" onClick={() => setNewTypeRoomSlots((prev) => [...prev, ""])} className={`${btn.rowSecondary} self-start`}>
                              + Add Room
                            </button>
                          )}
                        </div>
                      ) : null}
                      <button
                        onClick={handleChangeRoomType}
                        disabled={
                          changingRoomType ||
                          loadingNewTypeRoomOptions ||
                          (newTypeRoomOptions?.labeled_rooms > 0 && newTypeRoomSlots.every((s) => !s.trim()))
                        }
                        className={`${btn.primary} self-start`}
                      >
                        {changingRoomType ? "Changing..." : "Change Room Type"}
                      </button>
                    </>
                  )}
                </section>
              )}

              {/* Extend Stay */}
              {res.actual_check_in && !res.actual_check_out && (
                <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                  <h3 className={sectionTitle}>Extend Stay<Tip id="reservations.extendStay" /></h3>
                  <div className="flex gap-3 flex-nowrap items-center">
                    <DateInput value={newCheckOutDate} min={extendMin} aria-label="New check-out date" onChange={(e) => setNewCheckOutDate(e.target.value)} className={field.input} />
                    <button
                      onClick={handleExtendStay}
                      disabled={extending || !newCheckOutDate || Boolean(extendProblem)}
                      className={`${btn.primary} whitespace-nowrap`}
                    >
                      {extending ? "Extending..." : "Extend"}
                    </button>
                  </div>
                  {extendProblem && <p className="text-lg text-red-600">{extendProblem}</p>}
                  {hasOutstandingBalance && (
                    <p className="text-lg text-[color:var(--text-color)]/68">
                      This folio has an outstanding balance — extending is still allowed, and the balance will grow with the added nights.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </Modal>
      )}

      {referralDialog && selectedReservation && (
        <ReferralCodeDialog
          reservation={selectedReservation}
          zIndex={1100}
          onClose={() => setReferralDialog(false)}
          onSaved={(message) => {
            setReferralDialog(false);
            setSuccessMessage(message);
            setTimeout(() => setSuccessMessage(""), 5000);
            closeDetail();
            loadReservations();
          }}
        />
      )}

      {/* ==== Cancel Confirmation Modal ==== */}
      {isCancelOpen && (
        <Modal
          onClose={closeCancelModal}
          title={`Cancel ${cancelTarget?.guest_name || "Reservation"}?`}
          subtitle="This releases the held room back to availability."
          size="sm"
          zIndex={1100}
          footer={
            <>
              <button onClick={closeCancelModal} disabled={actionLoading} className={btn.secondary}>Back</button>
              <button onClick={handleCancel} disabled={actionLoading} className={btn.dangerSolid}>
                {actionLoading ? "Cancelling..." : "Confirm Cancel"}
              </button>
            </>
          }
        >
          {cancelError && (
            <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{cancelError}</p>
          )}
          <p className="text-xl text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-4 py-3">
            Are you sure you want to cancel this guest's reservation? Make sure to alert them about the cancellation if you think they might proceed to make payment.
          </p>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Reason (optional)<Tip id="reservations.cancelReason" /></label>
            <AutoGrowTextarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className={field.textarea} />
          </div>
        </Modal>
      )}

      {/* ==== Confirm Reservation Warning Modal ==== */}
      {confirmTarget && (
        <Modal
          onClose={closeConfirmModal}
          title={`Confirm ${confirmTarget.guest_name || "Reservation"}?`}
          subtitle="This creates the guest's folio and moves the reservation into Confirmed status."
          size="sm"
          zIndex={1100}
          footer={
            <>
              <button onClick={closeConfirmModal} disabled={confirmingId === confirmTarget.id} className={btn.secondary}>Back</button>
              <button onClick={handleQuickConfirm} disabled={confirmingId === confirmTarget.id} className={btn.success}>
                {confirmingId === confirmTarget.id ? "Confirming..." : "Yes, Confirm"}
              </button>
            </>
          }
        >
          {confirmError && (
            <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{confirmError}</p>
          )}
          <p className="text-xl text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-4 py-3">
            Confirm once the guest has paid, or has agreed to pay on arrival.
          </p>
        </Modal>
      )}

      {/* ==== Early Checkout Warning Modal ==== */}
      {showEarlyCheckoutConfirm && res && (
        <Modal
          onClose={() => setShowEarlyCheckoutConfirm(false)}
          title={`Early Checkout — ${res.guest_name || "Reservation"}?`}
          subtitle="Ends the stay tonight and re-prices it to the nights actually slept."
          size="sm"
          zIndex={1200}
          footer={
            <>
              <button onClick={() => setShowEarlyCheckoutConfirm(false)} disabled={actionLoading} className={btn.secondary}>Back</button>
              <button onClick={handleEarlyCheckout} disabled={actionLoading} className={btn.dangerSolid}>
                {actionLoading ? "Processing..." : "Yes, Check Out Early"}
              </button>
            </>
          }
        >
          {earlyCheckoutError && (
            <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{earlyCheckoutError}</p>
          )}
          <p className="text-xl text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-4 py-3">
            Their scheduled check-out date hasn&apos;t arrived yet. This ends the stay now: the booked check-out is pulled back to
            the night they are actually leaving on, the stay is re-priced to only those nights, and the room is released
            back to availability. Use this only for guests who are actually leaving now.
          </p>
        </Modal>
      )}

      {/* ==== Export Modal ==== */}
      {isExportOpen && (
        <Modal
          onClose={() => setIsExportOpen(false)}
          title="Export Bookings"
          subtitle="Download a CSV of reservations in the selected window."
          size="sm"
          zIndex={1100}
          footer={
            <>
              <button onClick={() => setIsExportOpen(false)} className={btn.secondary}>Cancel</button>
              <button onClick={handleExport} disabled={exporting} className={btn.primary}>{exporting ? "Exporting..." : "Export CSV"}</button>
            </>
          }
        >
          {exportError && (
            <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3 w-full mb-4">{exportError}</p>
          )}
          <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
            <div className="flex flex-col gap-2">
              <label className={field.label}>Start Date<Tip id="reservations.export.start" /></label>
              <DateInput
                value={exportStartDate}
                onChange={(e) => {
                  const from = e.target.value;
                  setExportStartDate(from);
                  if (from && exportEndDate && from > exportEndDate) setExportEndDate(from);
                }}
                className={field.input}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className={field.label}>End Date<Tip id="reservations.export.end" /></label>
              <DateInput value={exportEndDate} min={exportStartDate || undefined} onChange={(e) => setExportEndDate(e.target.value)} className={field.input} />
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <label className={field.label}>Reservation Status<Tip id="reservations.export.status" /></label>
            <div className="flex gap-8">
              {["active", "confirmed"].map((s) => (
                <label key={s} className="flex items-center gap-3 cursor-pointer text-xl capitalize">
                  <input
                    type="checkbox"
                    checked={exportStatuses[s]}
                    onChange={(e) => setExportStatuses({ ...exportStatuses, [s]: e.target.checked })}
                    className="w-6 h-6 accent-[var(--emphasis)] cursor-pointer"
                  />
                  {s}
                </label>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {refundDepositTarget && (
        <RefundCreditModal
          credit={refundDepositTarget}
          reference={refundDepositTarget.deposit_reference}
          guestName={selectedReservation?.guest_name}
          busy={depositActionLoading === refundDepositTarget.id}
          onConfirm={handleRefundDeposit}
          onClose={() => setRefundDepositTarget(null)}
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
      {confirmDialog}
    </>
  );
}

function InfoCard({ label, value, capitalize, tip }) {
  return (
    <div className="bg-[color:var(--text-color)]/5 border-1 border-gray-200 rounded-lg px-5 py-4">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">{label}{tip && <Tip id={tip} />}</p>
      <p className={`text-2xl font-bold text-[color:var(--black)] ${capitalize ? "capitalize" : ""}`}>{value}</p>
    </div>
  );
}

