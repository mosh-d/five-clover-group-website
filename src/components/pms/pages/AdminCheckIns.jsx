"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminCheckIns.jsx (2026-09-28).
import useConfirm from "@/components/pms/useConfirm";
import Toast from "@/components/pms/Toast";
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "@/lib/pms/router";
import { IoClose, IoLogInOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import StayFeeDialog from "@/components/pms/StayFeeDialog";
import PageHeader from "@/components/pms/PageHeader";
import PageTabs from "@/components/pms/PageTabs";
import StatusBadge from "@/components/pms/StatusBadge";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import { btn, field, page, table } from "@/components/pms/ui";
import MoneyInput from "@/components/pms/MoneyInput";
import { fetchCheckInList } from "@/lib/pms/api/front-office-api";
import { checkGuestBlacklist, fetchGuests } from "@/lib/pms/api/guests-api";
import { addDaysISO, adminTodayISO, currentBusinessDateISO, minWalkInCheckOutISO } from "@/lib/pms/dates";
import { useWebSocketContext } from "@/components/pms/live/PmsLive";
import RoomAssignmentPicker from "@/components/pms/RoomAssignmentPicker";
import { NotCleanWarning, roomOptionText } from "@/components/pms/CleaningTag";
import RoomStatusTag from "@/components/pms/RoomStatusTag";
import PaymentSplitRows from "@/components/pms/PaymentSplitRows";
import ReceiptModal from "@/components/pms/ReceiptModal";
import AutoGrowTextarea from "@/components/pms/AutoGrowTextarea";
import PhoneInput from "@/components/pms/PhoneInput";
import ExistingGuestWarning, { useExistingGuestMatch } from "@/components/pms/ExistingGuestMatch";
import { formatPhone, parsePhone } from "@/lib/pms/phone-format";
import {
  checkInReservation,
  assignRoom,
  checkAvailability,
  createAdminReservation,
  confirmReservationById,
  fetchAvailableRoomNumbers,
  updateRoomStatus,
} from "@/lib/pms/api/reservations-pms-api";
import { createOtaSettlement, previewOtaAmount } from "@/lib/pms/api/ota-api";
import { fetchFolios, fetchGuestCredit, recordPayment, addFolioItem, recordDeposit } from "@/lib/pms/api/folios-api";

import DateInput from "@/components/pms/DateInput";
import FilterBar, { DateField } from "@/components/pms/FilterBar";
import { adjustmentProblem, adjustmentMax } from "@/lib/pms/validation";
import { AbbrLabel } from "@/components/pms/InfoTip";
import { MotionDiv, tabEnter } from "@/components/pms/motion";
import { currentBranchId } from "@/lib/pms/session";
import { formatDate } from "@/lib/pms/format";
import GuestName from "@/components/pms/GuestName";
import { GuestTagPills } from "@/components/pms/GuestName";
import EmailStatusTag from "@/components/pms/EmailStatusTag";
import { Tip } from "@/components/pms/Tip";
import ReferralCodeField, { canUseReferralCodes, codeDiscountPerNight } from "@/components/pms/ReferralCodeField";
import { saveDraft, useDraft } from "@/lib/pms/drafts";
import { arrivalSummary, walkInSummary } from "@/lib/pms/checkInSummary";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";
// A Walk-In's check-in is always "right now" — but the reservation it
// creates must be dated by the hotel's business day (6am Lagos cutover, see
// date-utils.js), not the raw calendar date, so an arrival before 6am can
// validly have a same-calendar-day checkout instead of being forced into
// "the next day." The backend recomputes this authoritatively itself
// (ReservationsService.createReservationHold) — this is only used to keep
// the availability check, room-number picker, and displayed night count
// consistent with what will actually be booked.
const walkInCheckInISO = () => currentBusinessDateISO();
// The date picker above can be browsed ahead, so a listed arrival isn't
// necessarily due. Check-in waits for the booked arrival's business day,
// same rule the server enforces (ReservationsService.checkIn).
const arrivesLater = (r) => String(r.check_in || "").slice(0, 10) > currentBusinessDateISO();
const fmtCurrency = (amount, symbol = "₦") => `${symbol}${Number(amount || 0).toLocaleString()}`;
// A rooms count the server can book: a whole number, at least one.
const isWholeCount = (v) => Number.isInteger(Number(v)) && Number(v) >= 1;
// What stops an OTA-nights range being saved ("" when nothing does). With
// the box ticked and no usable range, the OTA used to be skipped without a
// word, leaving its nights on the guest's own bill (2026-10-02).
const otaRangeProblem = (ota) => {
  const on = ota.on === undefined ? Boolean(ota.start || ota.end) : ota.on;
  if (!on) return "";
  if (!ota.start || !ota.end) return "Pick the nights the OTA is paying for, or untick the OTA box.";
  if (ota.end <= ota.start) return "The OTA's \u201cuntil\u201d date has to be at least one night after its \u201cfrom\u201d date.";
  return "";
};

const EMPTY_WALK_IN = {
  // Who the guest is (owner, 2026-11-30): "existing" - an account picked
  // from a search, its details locked to it - or "new". Nothing until the
  // desk says which, so no one types a returning guest in as a stranger.
  guestMode: "", guestId: null,
  checkOut: "", roomsBooked: 1, roomTypeId: "", guestFirstName: "", guestLastName: "", phone: "", email: "",
  roomNumbers: [], roomRate: "", discountMode: "percentage", discount: "", withoutBreakfast: false, complementary: false, rateNote: "",
  // An affiliate's referral code (backend phase-110), for an agent's booking.
  affiliateCode: "",
  paymentSplits: [{ amount: "", payment_method: "" }], paymentReceiptNumber: "", paymentNotes: "",
  paymentTaxMode: "fixed", paymentTax: "", paymentDiscountMode: "percentage", paymentDiscount: "",
  // Nights an OTA is paying for instead of the guest (see OtaNightsFields).
  ota: { start: "", end: "", breakfast: false, amount: "" },
};

// "Check In Again" on a checked-out guest's folio (AdminFolios, owner
// 2026-11-30): Check-Ins opens on Walk-In with that guest's account already
// picked, through the same drafts the page keeps (lib/pms/drafts.js).
export function startWalkInFor(guest) {
  saveDraft("check-ins:tab", "walkin");
  saveDraft("walk-in", {
    ...EMPTY_WALK_IN,
    guestMode: "existing",
    guestId: guest.id,
    guestFirstName: guest.first_name || "",
    guestLastName: guest.last_name || "",
    phone: guest.phone || "",
    email: guest.email || "",
  });
}

// Find the Guest shows every match, in a list that scrolls (owner,
// 2026-12-05: "don't just show the first 8. Show all matches so we can scroll
// the dropdown"), best match first (the backend's searchRank). The cap only
// guards against a two-letter search returning a whole guest book at once.
const FINDER_LIMIT = 500;

export default function AdminCheckInsPage() {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  const navigate = useNavigate();
  // The tab and the walk-in form are kept as drafts (lib/pms/drafts.js,
  // owner 2026-11-27): leave mid walk-in and come back to it as it was.
  const [tab, setTab] = useDraft("check-ins:tab", "arrivals");

  // --- Arrivals tab ---
  // The business day: before 6am, last night's late arrivals are the ones
  // that can still check in (today's can't until 6am).
  const [date, setDate] = useDraft("filters:check-ins:date", currentBusinessDateISO);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");
  // An early check-in fee for an arriving guest (owner, 2026-11-26).
  const [earlyFeeFor, setEarlyFeeFor] = useState(null);
  const [selected, setSelected] = useState(null);
  const [roomNumbers, setRoomNumbers] = useState([]);
  const [processing, setProcessing] = useState(false);
  // Why a check-in didn't finish, shown in its own popup (owner,
  // 2026-12-09: no scrolling back up to find the line that explains it).
  const [checkInProblem, setCheckInProblem] = useState(null);

  // --- Walk-in tab ---
  const [walkIn, setWalkIn] = useDraft("walk-in", EMPTY_WALK_IN);
  // The server's check of the walk-in's referral code (ReferralCodeField).
  const [walkInCode, setWalkInCode] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [availLoading, setAvailLoading] = useState(false);
  const [walkInProcessing, setWalkInProcessing] = useState(false);
  const [walkInSuccess, setWalkInSuccess] = useState(null);
  const [walkInError, setWalkInError] = useState(null);
  const [walkInAvailableRooms, setWalkInAvailableRooms] = useState(null);
  const [walkInRoomsLoading, setWalkInRoomsLoading] = useState(false);
  // Every tag of the guest behind the typed phone - a VIP as much as a
  // blacklist (2026-09-28).
  const [walkInTags, setWalkInTags] = useState([]);
  const [walkInKnownNames, setWalkInKnownNames] = useState([]);
  // Guest-profile lookup as name, phone, OR email is typed — distinct from
  // walkInKnownNames above (that one's the SAME guest's own alternate
  // aliases, keyed off the phone they just typed; this is ACROSS every
  // guest profile, for "is this person already in our system" — since two
  // different guests can share a first name, matches show phone alongside
  // the name so staff can tell them apart. walkInActiveGuestField tracks
  // which of the three fields is currently focused, since that's what
  // decides both the search term (see the effect below) and which row's
  // dropdown to render the results under.
  const [walkInGuestMatches, setWalkInGuestMatches] = useState([]);
  const [walkInActiveGuestField, setWalkInActiveGuestField] = useState(null); // 'name' | 'phone' | 'email' | null
  const [walkInReceipt, setWalkInReceipt] = useState(null);
  const [walkInPaymentWarning, setWalkInPaymentWarning] = useState(null);

  // quiet: a socket-driven refresh repaints the list in place — another
  // receptionist checking a guest in shouldn't blank the list being read.
  const loadList = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      const result = await fetchCheckInList(date);
      setReservations(Array.isArray(result) ? result : []);
      setError(null);
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load check-in list.") + " Please refresh the page.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [date]);

  useEffect(() => { loadList(); }, [loadList]);

  // Re-fetch whenever the socket (re)connects (e.g. after a backend
  // restart), same pattern as AdminOverview.jsx/AdminRooms.jsx.
  const { isConnected, subscribe } = useWebSocketContext();
  useEffect(() => {
    if (!isConnected) return;
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  // ...and whenever any reservation changes state, so an arrival checked in
  // at another desk drops off this list straight away.
  useEffect(() => subscribe(() => loadList(true), "reservations"), [subscribe, loadList]);

  const openCheckIn = (reservation) => {
    setSelected(reservation);
    setRoomNumbers((reservation.room_assignments || []).map((ra) => ra.room_number));
  };

  // Same lookup for the walk-in flow, before a reservation exists — needs a
  // room type and check-out date chosen first.
  useEffect(() => {
    if (!walkIn.roomTypeId || !walkIn.checkOut) {
      setWalkInAvailableRooms(null);
      return;
    }
    let cancelled = false;
    setWalkInRoomsLoading(true);
    fetchAvailableRoomNumbers({
      roomTypeId: Number(walkIn.roomTypeId),
      checkIn: walkInCheckInISO(),
      checkOut: walkIn.checkOut,
    })
      .then((data) => { if (!cancelled) setWalkInAvailableRooms(data); })
      .catch(() => { if (!cancelled) setWalkInAvailableRooms({ available: [], unlabeled_rooms: 0 }); })
      .finally(() => { if (!cancelled) setWalkInRoomsLoading(false); });
    return () => { cancelled = true; };
  }, [walkIn.roomTypeId, walkIn.checkOut]);

  // Live blacklist check as the receptionist types the phone number —
  // there's no reservation (or guest_id link) yet at this point, so this has
  // to match by phone directly rather than relying on the usual guest
  // association. Phone (not email) since that's the identity key guests are
  // actually matched on at confirmation — see confirmReservation. Debounced
  // so it's not firing on every keystroke, and gated on a minimum length
  // rather than a "looks like a phone number" check since formats vary.
  // Also surfaces the account's known names (if any), for the "someone
  // booking on someone else's behalf using their own phone" case — same
  // response payload AdminGuests.jsx's edit-modal dropdown reads.
  useEffect(() => {
    const phone = walkIn.phone.trim();
    // Gate on the national digits, not the whole string: the field now
    // always carries a "+234" prefix, so a raw length check would fire the
    // lookup after three typed digits.
    if (parsePhone(phone).national.length < 7) {
      setWalkInTags([]);
      setWalkInKnownNames([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      checkGuestBlacklist({ phone })
        .then((data) => {
          if (cancelled) return;
          setWalkInTags(data?.guest_tags || []);
          setWalkInKnownNames(
            (data?.alternate_names || "").split(",").map((n) => n.trim()).filter(Boolean),
          );
        })
        .catch(() => { if (!cancelled) { setWalkInTags([]); setWalkInKnownNames([]); } });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [walkIn.phone]);

  // Live guest-profile search as name, phone, OR email is typed, so an
  // existing guest (repeat visitor, or someone already in the system from
  // an online booking) can be picked and have their details prefilled
  // instead of re-typed. The search term comes from whichever field is
  // actually focused, not all four combined — email/phone are encrypted at
  // rest and matched via an exact-value hash (see GuestsService.getGuests),
  // so mixing them with the name into one string would never hash-match
  // anything; each field's own value is what has to reach the backend
  // untouched. Name search stays partial (ILIKE), so it can suggest before
  // the full name is typed; phone/email can only ever match once the
  // complete value is typed, for the same encryption reason — still worth
  // searching on every keystroke since a paste or autofill lands the full
  // value in one change.
  useEffect(() => {
    let term = "";
    if (walkInActiveGuestField === "name") term = `${walkIn.guestFirstName} ${walkIn.guestLastName}`.trim();
    else if (walkInActiveGuestField === "phone") term = walkIn.phone.trim();
    else if (walkInActiveGuestField === "email") term = walkIn.email.trim();

    if (term.length < 2) {
      setWalkInGuestMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: term, limit: 6 })
        .then((data) => { if (!cancelled) setWalkInGuestMatches(data?.data || []); })
        .catch(() => { if (!cancelled) setWalkInGuestMatches([]); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [walkInActiveGuestField, walkIn.guestFirstName, walkIn.guestLastName, walkIn.phone, walkIn.email]);

  // Picking a guest from any list makes this an existing guest's check-in:
  // their account, their details, locked. The booking finds the account by
  // its phone (confirmReservation), so the phone is the account's own.
  const selectWalkInGuestMatch = (guest) => {
    setWalkIn((p) => ({
      ...p,
      guestMode: "existing",
      guestId: guest.id,
      guestFirstName: guest.first_name || "",
      guestLastName: guest.last_name || "",
      phone: guest.phone || "",
      email: guest.email || "",
    }));
    setWalkInGuestMatches([]);
    setWalkInActiveGuestField(null);
    setGuestSearch("");
    setGuestSearchResults(null);
  };
  const chooseGuestMode = (mode) =>
    setWalkIn((p) => ({
      ...p,
      guestMode: mode,
      guestId: null,
      guestFirstName: "",
      guestLastName: "",
      phone: "",
      email: "",
    }));

  // Existing Guest: a search by name, phone or email (phone and email match
  // only in full - they are stored encrypted).
  const [guestSearch, setGuestSearch] = useState("");
  const [guestSearchResults, setGuestSearchResults] = useState(null);
  useEffect(() => {
    const term = guestSearch.trim();
    if (term.length < 2) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: term, limit: FINDER_LIMIT })
        .then((data) => { if (!cancelled) setGuestSearchResults(data?.data || []); })
        .catch(() => { if (!cancelled) setGuestSearchResults([]); });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [guestSearch]);

  // The credit the picked guest left on an earlier stay: it moves onto this
  // stay when they are checked in (the backend's carryOverGuestCredit).
  const [walkInCredit, setWalkInCredit] = useState(null);
  useEffect(() => {
    if (!walkIn.guestId) return undefined;
    let cancelled = false;
    fetchGuestCredit(walkIn.guestId)
      .then((rows) => {
        if (cancelled) return;
        const total = (rows || []).filter((r) => r.stay_ended).reduce((s, r) => s + Number(r.amount_available || 0), 0);
        setWalkInCredit({ guestId: walkIn.guestId, total });
      })
      .catch(() => { if (!cancelled) setWalkInCredit(null); });
    return () => { cancelled = true; };
  }, [walkIn.guestId]);
  const pickedGuestCredit = walkInCredit && walkInCredit.guestId === walkIn.guestId ? walkInCredit.total : 0;

  // New Guest: a phone or whole name that is already an existing guest's
  // (see ExistingGuestMatch) - one click picks that account instead.
  const walkInExisting = useExistingGuestMatch({
    active: walkIn.guestMode === "new",
    firstName: walkIn.guestFirstName,
    lastName: walkIn.guestLastName,
    phone: walkIn.phone,
  });


  // Shared by the name row and the phone/email row below — same dropdown,
  // just rendered under whichever row is currently active.
  const renderWalkInGuestMatches = () => (
    <div className="absolute top-full left-0 right-0 mt-1 z-20 bg-(--card) border border-(--accent-2) rounded-lg shadow-lg max-h-64 overflow-y-auto">
      {walkInGuestMatches.map((g) => (
        <button
          key={g.id}
          type="button"
          onMouseDown={(e) => { e.preventDefault(); selectWalkInGuestMatch(g); }}
          className="w-full text-left px-4 py-3 hover:bg-black/5 flex items-center justify-between gap-4 text-lg border-b border-[color:var(--text-color)]/8 last:border-b-0 cursor-pointer"
        >
          <span className="font-medium text-[color:var(--black)]">{g.first_name} {g.last_name}</span>
          <span className="text-[color:var(--text-color)]/60 whitespace-nowrap">{formatPhone(g.phone)}</span>
        </button>
      ))}
    </div>
  );

  // Nights an OTA is paying for instead of the guest, recorded as part of
  // checking in — this is when the desk has the booking in front of them.
  // Defaults to the whole stay, which is the usual case; the amount is
  // prefilled from the rate for those nights and stays editable, since an OTA
  // normally remits net of its commission.
  const [ota, setOta] = useState({ start: "", end: "", breakfast: false, amount: "" });
  const otaMin = selected?.check_in ? String(selected.check_in).slice(0, 10) : "";
  const otaMax = selected?.check_out ? String(selected.check_out).slice(0, 10) : "";

  useEffect(() => {
    // Off until ticked (2026-10-01). It used to start filled with the whole
    // stay, so checking in ANY arrival recorded an OTA payment for every
    // night unless the dates were cleared - and they couldn't be. Ticking
    // it still fills in the whole stay, the usual case; narrowing the range
    // leaves the nights outside it on the guest's bill.
    setOta({ start: "", end: "", breakfast: false, amount: "", on: false });
  }, [selected?.id]);

  useEffect(() => {
    if (!selected || !ota.start || !ota.end || ota.end <= ota.start) return undefined;
    let cancelled = false;
    previewOtaAmount({
      reservationId: selected.id,
      startDate: ota.start,
      endDate: ota.end,
      includesBreakfast: ota.breakfast,
    })
      .then((result) => { if (!cancelled) setOta((prev) => ({ ...prev, amount: String(result.amount) })); })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, ota.start, ota.end, ota.breakfast]);

  const handleCheckIn = async () => {
    if (!selected || otaRangeProblem(ota)) return;
    if (!(await confirm({
      title: "Check this guest in?",
      question: "Check these details before the guest is checked in.",
      summary: arrivalSummary(selected, roomNumbers, ota),
      details: ["The rooms are assigned and the guest checked in. The rate above is billed for every night of the stay."],
      confirmLabel: "Yes, check them in",
    }))) return;
    try {
      setProcessing(true);
      // The Confirm Check In button is disabled until every booked room has
      // a number assigned (see roomNumbers.length check on the footer
      // button above), so this is always non-empty by the time we get here.
      await assignRoom(selected.id, roomNumbers);
      const checkedInId = selected.id;
      const checkedIn = await checkInReservation(checkedInId);
      // Recorded after the check-in, since the folio has to exist to hang it
      // on. A failure here must never read as a failed check-in — the guest
      // is in — so it is reported on its own terms instead.
      let otaError = null;
      if (ota.start && ota.end && ota.end > ota.start) {
        try {
          await createOtaSettlement({
            reservationId: checkedInId,
            startDate: ota.start,
            endDate: ota.end,
            includesBreakfast: ota.breakfast,
            amount: ota.amount || undefined,
          });
        } catch (err) {
          otaError = err.response?.data?.message || "the OTA payment could not be saved";
        }
      }
      setSelected(null);
      setRoomNumbers([]);
      // A credit from an earlier stay that could not move onto this one is
      // said here too, or it would sit on the old booking unnoticed.
      const problems = [
        otaError && `${otaError}. Add it from the guest folio.`,
        checkedIn?.credit_carry_error,
      ].filter(Boolean);
      if (problems.length) {
        setCheckInProblem({ title: "Checked in, but a problem", message: `Checked in, but ${problems.join(" Also: ")}` });
        return;
      }
      // Straight to the folio so staff can record payment right away —
      // covers a hold that was paid but never recorded, or a guest paying
      // now at the front desk.
      navigate(`/pms/folios?reservation_id=${checkedInId}`);
    } catch (err) {
      setCheckInProblem({ title: "Check-in failed", message: err.response?.data?.message || "Failed to check in." });
    } finally {
      setProcessing(false);
    }
  };

  // The picker's own minimum isn't enough: an iPhone offers every date, and
  // a computer lets one be typed. A check-out on or before today's business
  // date is a stay that can't happen - rooms showed as free for one (owner,
  // 2026-10-02); the server now answers it with none.
  const walkInMinCheckOut = minWalkInCheckOutISO();
  const walkInDateProblem = walkIn.checkOut && walkIn.checkOut < walkInMinCheckOut
    ? `Check-out has to be ${formatDate(walkInMinCheckOut)} or later.`
    : "";
  // Before 6am the hotel day hasn't turned over: the stay counts from the
  // night before, so today itself is a valid check-out (the 1am arrival
  // leaving by noon - owner, 2026-10-02).
  const walkInBeforeSixAm = walkInCheckInISO() < adminTodayISO();
  const walkInRoomsProblem = isWholeCount(walkIn.roomsBooked) ? "" : "Rooms has to be a whole number, 1 or more.";

  const handleCheckAvailability = async () => {
    if (!walkIn.checkOut || walkInDateProblem || walkInRoomsProblem) return;
    setAvailLoading(true);
    setAvailability(null);
    setWalkInError(null);
    try {
      const result = await checkAvailability(currentBranchId(), walkInCheckInISO(), walkIn.checkOut);
      setAvailability(result);
    } catch (err) {
      setWalkInError(err.response?.data?.message || "Could not load availability.");
    } finally {
      setAvailLoading(false);
    }
  };

  const handleWalkIn = async (e) => {
    e.preventDefault();
    if (!walkIn.guestMode || (walkIn.guestMode === "existing" && !walkIn.guestId)) {
      setWalkInError(walkIn.guestMode ? "Find the guest and pick them from the list." : "Say whether this is an existing guest or a new one.");
      return;
    }
    if (!walkIn.roomTypeId || !walkIn.guestFirstName.trim() || !walkIn.phone.trim() || !walkIn.checkOut) {
      setWalkInError(
        walkIn.guestMode === "existing" && !walkIn.phone.trim()
          ? "This guest's account has no phone number. Add it on the Guests page first, so the stay lands on their account."
          : "Guest name, phone, room type, and check-out date are required.",
      );
      return;
    }
    const formProblem = walkInDateProblem || walkInRoomsProblem || otaRangeProblem(walkIn.ota)
      || (walkIn.paymentSplits.some((s) => Number(s.amount) > 0 && !s.payment_method) ? "Pick how each payment was paid: Cash, POS or Transfer." : null)
      || adjustmentProblem("The room rate", walkIn.roomRate)
      || adjustmentProblem("The discount", walkIn.discount, walkIn.discountMode)
      || adjustmentProblem("The payment's tax", walkIn.paymentTax, walkIn.paymentTaxMode)
      || adjustmentProblem("The payment's discount", walkIn.paymentDiscount, walkIn.paymentDiscountMode);
    if (formProblem) {
      setWalkInError(formProblem);
      return;
    }
    if (walkInRateNoteMissing) {
      setWalkInError("This rate is below the room's price. Say why in Reason for the Lower Rate before checking the guest in.");
      return;
    }
    const validRoomNumbers = walkIn.roomNumbers.map((r) => r.trim()).filter(Boolean);
    if (validRoomNumbers.length < Number(walkIn.roomsBooked || 1)) {
      setWalkInError("Assign a room number to every room before checking in.");
      return;
    }
    // Everything about to be saved, once more (owner, 2026-12-06): a wrong
    // rate keyed here is billed every night of the stay.
    if (!(await confirm({
      title: "Check this guest in?",
      question: "Check these details before the guest is checked in.",
      summary: walkInSummary({
        guestName: `${walkIn.guestFirstName} ${walkIn.guestLastName}`.trim(),
        existing: walkIn.guestMode === "existing",
        roomTypeName: selectedWalkInRoomType?.room_type_name,
        roomNumbers: validRoomNumbers,
        checkIn: walkInCheckInISO(),
        checkOut: walkIn.checkOut,
        nights: walkInNights,
        rooms: Number(walkIn.roomsBooked || 1),
        complementary: walkInEffectivelyComplementary,
        roomRate: walkInRoomRate,
        codeDiscount: walkInCodeDiscount,
        breakfastRate: walkInBreakfastIncluded ? walkInBreakfastRate : 0,
        perNight: walkInPerNightRate,
        total: walkInTotal,
        priceTotal: walkInPriceTotal,
        rateNote: walkInBelowPrice ? walkIn.rateNote.trim() : "",
        referralCode: (walkIn.affiliateCode || "").trim() && canUseReferralCodes() ? walkIn.affiliateCode.trim() : "",
        ota: walkIn.ota,
        otaAmount: walkInOtaAmount,
        guestDue: walkInGuestDue,
        credit: pickedGuestCredit,
        payments: walkIn.paymentSplits,
        paymentTax: walkInPaymentTaxAmount,
        paymentDiscount: walkInPaymentDiscountAmount,
        receiptNumber: walkIn.paymentReceiptNumber,
      }),
      details: ["The booking is made, the room assigned and the guest checked in, with any payment entered. The rate above is billed for every night of the stay."],
      confirmLabel: "Yes, check them in",
    }))) return;
    setWalkInProcessing(true);
    setWalkInError(null);
    // Concatenated into one string only at submit time, same as the public
    // booking site's own form (separate fields, joined for the backend's
    // single guest_name column) — see BookingConfirmation.jsx.
    const guestFullName = `${walkIn.guestFirstName} ${walkIn.guestLastName}`.trim();
    try {
      const hold = await createAdminReservation({
        branch_id: currentBranchId(),
        room_type_id: Number(walkIn.roomTypeId),
        guest_name: guestFullName,
        phone_number: walkIn.phone.trim(),
        guest_email: walkIn.email.trim(),
        check_in: walkInCheckInISO(),
        check_out: walkIn.checkOut,
        rooms_booked: Number(walkIn.roomsBooked),
        source: "walk_in",
        booking_channel: "direct",
        // A walk-in goes straight from creation to Confirmed (see below) with
        // no separate Hold-stage review step to adjust the rate afterward
        // (unlike an online booking) — so the rate has to be sent here.
        // walkInTotal already folds in the (possibly overridden) per-night
        // rate × rooms booked × nights, matching how the backend would
        // otherwise compute it from the room type's own base_rate.
        // With a referral code's discount the full price is sent and the
        // server takes the discount off (and writes the reason itself).
        total_rate: walkInCodeDiscount > 0 ? walkInPriceTotal : walkInTotal,
        without_breakfast: walkIn.withoutBreakfast,
        // Why the rate is below the price - the server refuses one without it.
        ...(walkInBelowPrice ? { rate_note: walkIn.rateNote.trim() } : {}),
        ...((walkIn.affiliateCode || "").trim() && canUseReferralCodes() ? { affiliate_code: walkIn.affiliateCode.trim() } : {}),
      });

      const internalId = hold.internal_id;
      const bookingRef = hold.reservation_id;

      // Rooms must be assigned BEFORE confirming — confirmReservation and
      // checkIn both now require every booked room to already have a room
      // number (see reservations.service.ts), so this has to run first.
      await assignRoom(internalId, validRoomNumbers);

      // Must happen before checkInReservation below — postStayChargesForDay
      // reads each assigned room's CURRENT status when posting the first
      // night's charge, so a room only gets excluded from it if this runs
      // first. Resolved against the room list fetched for the picker
      // (still valid: assigning a room doesn't change its own inventory id,
      // only its status/assignment) rather than needing a re-fetch.
      if (walkIn.complementary) {
        const roomIds = validRoomNumbers
          .map((num) => walkInAvailableRooms?.available?.find((r) => r.room_number === num)?.id)
          .filter(Boolean);
        await Promise.all(roomIds.map((id) => updateRoomStatus(id, "complementary")));
      }

      await confirmReservationById(internalId);
      const checkedIn = await checkInReservation(internalId);
      const creditCarried = (checkedIn?.credit_carried || []).reduce((s, c) => s + Number(c.amount || 0), 0);
      if (checkedIn?.credit_carry_error) setWalkInPaymentWarning(checkedIn.credit_carry_error);

      // The folio exists by now (confirmReservationById above), which is what
      // an OTA settlement hangs on. Reported as a warning rather than thrown:
      // the guest is checked in either way.
      if (walkIn.ota.start && walkIn.ota.end && walkIn.ota.end > walkIn.ota.start) {
        try {
          await createOtaSettlement({
            reservationId: internalId,
            startDate: walkIn.ota.start,
            endDate: walkIn.ota.end,
            includesBreakfast: walkIn.ota.breakfast,
            amount: walkIn.ota.amount || undefined,
          });
        } catch (err) {
          setWalkInPaymentWarning(
            `The OTA payment was not saved: ${err.response?.data?.message || "add it from the guest folio"}.`,
          );
        }
      }

      // Payment is optional — only attempted if the receptionist actually
      // entered an amount. Failing this must never undo or hide the
      // check-in that already succeeded; it's reported as a separate
      // warning, directing staff to record it from the folio instead.
      const validPaymentSplits = walkIn.paymentSplits.filter((s) => Number(s.amount) > 0);
      let overpaymentDeposit = null;
      if (validPaymentSplits.length > 0) {
        try {
          const folios = await fetchFolios({ reservation_id: internalId });
          const folioId = folios?.data?.[0]?.id;
          if (!folioId) throw new Error("Folio not found");
          if (walkInPaymentTaxAmount > 0 || walkInPaymentDiscountAmount > 0) {
            await addFolioItem(folioId, {
              description: "Tax/discount adjustment applied at check-in payment",
              amount: 0,
              tax: walkInPaymentTaxAmount,
              discount: walkInPaymentDiscountAmount,
              item_type: "adjustment",
              account: "room",
            });
          }
          // Paid for the room (folio accounts, backend phase-103).
          const result = await recordPayment({
            folio_id: folioId,
            account: "room",
            payments: validPaymentSplits.map((s) => ({ amount: Number(s.amount), payment_method: s.payment_method })),
            receipt_number: walkIn.paymentReceiptNumber || undefined,
            notes: walkIn.paymentNotes || undefined,
          });
          setWalkInReceipt({ ids: result.payments.map((p) => p.id) });
          overpaymentDeposit = result.overpayment_deposit;
        } catch (payErr) {
          setWalkInPaymentWarning(
            (payErr.response?.data?.message || "Failed to record the payment") +
              " — the guest is checked in; record the payment from their folio instead.",
          );
        }
      }

      setWalkInSuccess({ bookingRef, guestName: guestFullName, overpaymentDeposit, creditCarried });
      setWalkIn(EMPTY_WALK_IN);
      setWalkInCode(null);
      setAvailability(null);
      setWalkInGuestMatches([]);
      setWalkInActiveGuestField(null);
    } catch (err) {
      setWalkInError(err.response?.data?.message || "Walk-in check-in failed. Please try again.");
    } finally {
      setWalkInProcessing(false);
    }
  };

  const resetWalkIn = () => {
    setWalkInSuccess(null);
    setWalkInError(null);
    setWalkIn(EMPTY_WALK_IN);
    setWalkInCode(null);
    setAvailability(null);
    setWalkInReceipt(null);
    setWalkInPaymentWarning(null);
  };

  const availableTypes = availability
    ? availability.room_types.filter((rt) => rt.available_rooms >= Number(walkIn.roomsBooked))
    : [];

  const selectedWalkInRoomType = availableTypes.find((rt) => String(rt.room_type_id) === walkIn.roomTypeId);
  const walkInNights = walkIn.checkOut
    ? Math.max(1, Math.ceil((new Date(walkIn.checkOut) - new Date(walkInCheckInISO())) / (1000 * 60 * 60 * 24)))
    : 1;
  // The field holds a per-night rate, pre-filled with the room type's own
  // base rate (not the total) — staff think in "rate per night", and the
  // label alongside shows the resulting total live as they override it.
  const walkInRoomRate = walkIn.roomRate !== "" ? Number(walkIn.roomRate) : Number(selectedWalkInRoomType?.base_rate || 0);
  // Breakfast is priced/discounted separately from the room rate (the
  // Discount % below only ever applies to roomRate) — folded in here so the
  // live total actually matches what postStayChargesForDay bills each
  // night, and updates immediately when Without Breakfast is toggled.
  const walkInBreakfastRate = Number(selectedWalkInRoomType?.breakfast_rate || 0);
  const walkInBreakfastIncluded = !walkIn.withoutBreakfast && walkInBreakfastRate > 0;
  const walkInBaseRate = Number(selectedWalkInRoomType?.base_rate || 0);
  // A referral code's discount (backend phase-110): off the room price, never
  // breakfast, and only while the Room Rate is the room's own - a rate typed
  // here wins, and the code then earns commission only (the server's rule).
  const walkInRateUntouched = walkIn.roomRate === "" || Number(walkIn.roomRate) === walkInBaseRate;
  const walkInCodeDiscount = walkInRateUntouched && (walkIn.affiliateCode || "").trim() ? codeDiscountPerNight(walkInCode, walkInBaseRate) : 0;
  const walkInPerNightRate = walkInRoomRate - walkInCodeDiscount + (walkInBreakfastIncluded ? walkInBreakfastRate : 0);
  const walkInTotal = walkInPerNightRate * Number(walkIn.roomsBooked || 1) * walkInNights;
  const walkInValidRoomNumbers = walkIn.roomNumbers.map((r) => r.trim()).filter(Boolean);
  // The room's price for this stay, as the server prices it. A rate below it
  // - typed in Room Rate or made by Discount - is warned about and needs a
  // reason before the guest can be checked in (owner, 2026-10-15). Under a
  // naira is rounding, not a lower rate.
  const walkInPricePerNight = walkInBaseRate + (walkInBreakfastIncluded ? walkInBreakfastRate : 0);
  const walkInPriceTotal = walkInPricePerNight * Number(walkIn.roomsBooked || 1) * walkInNights;
  // A code's own discount needs no reason typed: the server writes one.
  const walkInBelowPrice = Boolean(walkIn.roomTypeId && selectedWalkInRoomType) && walkInCodeDiscount === 0 && walkInPriceTotal - walkInTotal >= 1;
  const walkInRateNoteMissing = walkInBelowPrice && !walkIn.rateNote.trim();

  // What the OTA is expected to cover, so the desk can see what to actually
  // take from the guest rather than working it out in their head. A typed
  // amount wins (an OTA usually remits net of its commission); otherwise it is
  // the rate for the nights in the range, which is exactly what the server
  // fills in when the field is left blank.
  const walkInOtaNights = walkIn.ota.start && walkIn.ota.end && walkIn.ota.end > walkIn.ota.start
    ? Math.max(0, Math.round((new Date(walkIn.ota.end) - new Date(walkIn.ota.start)) / (1000 * 60 * 60 * 24)))
    : 0;
  const walkInOtaPerNight = walkInRoomRate + (walkIn.ota.breakfast && walkInBreakfastIncluded ? walkInBreakfastRate : 0);
  const walkInOtaAmount = walkInOtaNights === 0
    ? 0
    : (String(walkIn.ota.amount).trim() !== ""
      ? Number(walkIn.ota.amount) || 0
      : walkInOtaPerNight * Number(walkIn.roomsBooked || 1) * walkInOtaNights);
  // Everything the OTA is not covering is the guest's own. Floored at zero:
  // an OTA remitting more than the stay costs is the folio's problem to hold
  // as credit, not a negative sum to ask someone for.
  const walkInGuestDue = Math.max(walkInTotal - walkInOtaAmount, 0);

  // Tax/Discount applied at payment time — distinct from the Discount above
  // (which adjusts the Room Rate the stay bills at going forward). These
  // post as one 'adjustment' folio item right before the payment is
  // recorded (same mechanism AdminFolios.jsx's Record Payment uses), so
  // they only ever apply alongside an actual payment. No real folio balance
  // exists yet to compute a percentage against until after check-in
  // succeeds, so it's computed against the stay total shown above instead.
  const walkInPaymentTaxAmount = walkIn.paymentTaxMode === "percentage"
    ? walkInTotal * (Number(walkIn.paymentTax || 0) / 100)
    : Number(walkIn.paymentTax || 0);
  const walkInPaymentDiscountAmount = walkIn.paymentDiscountMode === "percentage"
    ? walkInTotal * (Number(walkIn.paymentDiscount || 0) / 100)
    : Number(walkIn.paymentDiscount || 0);

  // A complementary room's own charge is already excluded at check-in time
  // (see postStayChargesForDay's billableRooms) — this just makes that fact
  // visible *before* check-in, so staff don't assign one without realizing.
  const walkInComplementaryRoomNumbers = walkInValidRoomNumbers.filter(
    (num) => walkInAvailableRooms?.available?.find((r) => r.room_number === num)?.status === "complementary",
  );
  // Combines rooms already flagged complementary (from a prior visit) with
  // the Complementary checkbox above (this stay, not yet submitted) — either
  // way the total should show waived right away, not just after check-in.
  const walkInAllSelectedComplementary =
    walkInValidRoomNumbers.length > 0 && walkInComplementaryRoomNumbers.length === walkInValidRoomNumbers.length;
  const walkInEffectivelyComplementary = walkInAllSelectedComplementary || walkIn.complementary;

  // Discount is a one-shot calculator, not a persisted field — touching it
  // recomputes the per-night Room Rate from the room type's own base rate
  // every time, same pattern as the Hold reservation modal's discount field.
  const handleWalkInDiscountChange = (patch) => {
    setWalkIn((p) => {
      const next = { ...p, ...patch };
      const value = Number(next.discount || 0);
      const discountAmount = next.discountMode === "percentage" ? walkInBaseRate * (value / 100) : value;
      next.roomRate = String(Math.max(walkInBaseRate - discountAmount, 0));
      return next;
    });
  };

  // Free-text fallback only when this room type has no numbered inventory at
  // all — same convention as RoomAssignmentPicker elsewhere in the app.
  const hasNumberedWalkInInventory = !(walkInAvailableRooms && walkInAvailableRooms.unlabeled_rooms > 0);
  const noWalkInRoomsFree = hasNumberedWalkInInventory && walkInAvailableRooms && walkInAvailableRooms.available.length === 0;

  const updateWalkInRoomNumber = (index, value) => {
    setWalkIn((p) => {
      const next = [...p.roomNumbers];
      next[index] = value;
      return { ...p, roomNumbers: next };
    });
  };

  return (
    <>
      <Toast message={successMessage} onClose={() => setSuccessMessage("")} />
      {earlyFeeFor && (
        <StayFeeDialog
          kind="early_checkin"
          reservation={earlyFeeFor}
          onClose={() => setEarlyFeeFor(null)}
          onDone={(message) => {
            setEarlyFeeFor(null);
            setSuccessMessage(message);
          }}
        />
      )}

      <div data-component="AdminCheckIns" className="flex flex-col items-start gap-[3rem]">
        <PageHeader
          icon={IoLogInOutline}
          tipId="checkIns.page"
          title="Check-Ins"
          description={
            tab === "arrivals"
              ? "Confirmed (paid) reservations expected to check in on the selected date. Check-in opens on each guest's arrival day — to let someone in early, change their check-in date to today in Bookings first."
              : tab === "walkin"
              ? "Register a guest who arrives without an existing reservation."
              : "Book a later stay for a guest at the desk."
          }
        >
          {/* One row of section switches (PageTabs) - owner, 2026-11-06. */}
          <PageTabs
            tabs={[
              { key: "arrivals", label: "Expected Arrivals" },
              { key: "walkin", label: "Walk-In" },
              // A guest who arrives LATER - later today or another day - not
              // one taking a room now (owner, 2026-12-04: "Change "future
              // booking" to "reservation" and allow reservations for the
              // current day"). See FutureBookingForm for why this can't reuse
              // the Walk-In form.
              { key: "future", label: "Reservation" },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === "arrivals" && (
            <FilterBar>
              <DateField id="arrivals-date" label="Arrival Date" tip="checkIns.arrivals.date" value={date} onChange={setDate} />
            </FilterBar>
          )}
        </PageHeader>

        <MotionDiv key={tab} className="w-full flex flex-col items-start gap-[3rem]" {...tabEnter}>
        {/* EXPECTED ARRIVALS */}
        {tab === "arrivals" && (
          <>
            <div>
              <h2 className={page.sectionTitle}>Expected Arrivals<Tip id="checkIns.arrivals.heading" /></h2>
              <p className={`${page.sectionIntro} mt-1`}>
                Bookings due to arrive on the date picked above. Check each guest in from here when they reach the desk.
              </p>
            </div>
            <div className={table.card}>
              <TableScroll>
                <table className={table.el}>
                  <thead>
                    <tr className={table.headRow}>
                      <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="checkIns.arrivals.guest" /></th>
                      <th className={`${table.th} hidden md:table-cell`}>Room Type<Tip id="checkIns.arrivals.roomType" /></th>
                      <th className={`${table.th} hidden md:table-cell`}>Check-Out<Tip id="checkIns.arrivals.checkOut" /></th>
                      <th className={table.th}>Status<Tip id="checkIns.arrivals.status" /></th>
                      <th className={table.th}>Actions<Tip id="checkIns.arrivals.actions" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan="5" className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                    ) : error ? (
                      <tr><td colSpan="5" className="px-8 py-10 text-center text-red-600 text-xl">{error}</td></tr>
                    ) : reservations.length === 0 ? (
                      <tr><td colSpan="5" className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">No expected arrivals for this date.</td></tr>
                    ) : (
                      reservations.map((r) => (
                        <tr key={r.id} className={table.row}>
                          <td className={`${table.td} ${table.stickyTd} font-medium`}>
                            <GuestName name={r.guest_name} tags={r.guest_tags} />
                            <EmailStatusTag status={r.email_status} className="ml-2" />
                          </td>
                          <td className={`${table.td} hidden md:table-cell`}>{r.room_type?.name || "N/A"}</td>
                          <td className={`${table.td} hidden md:table-cell`}>{formatDate(r.check_out)}</td>
                          <td className={table.td}><StatusBadge status={r.status} /></td>
                          <td className={table.td}>
                            <div className={table.actions}>
                              <button
                                onClick={() => r.status === "confirmed" && !arrivesLater(r) && openCheckIn(r)}
                                disabled={r.status !== "confirmed" || arrivesLater(r)}
                                title={
                                  r.status === "hold"
                                    ? "Awaiting payment — confirm reservation first"
                                    : arrivesLater(r)
                                      ? `Booked to arrive ${formatDate(r.check_in)} — to check in early, change the check-in date to today in Bookings first`
                                      : ""
                                }
                                className={btn.rowPrimary}
                              >
                                Check In
                              </button>
                              {/* A confirmed booking has its folio, so a fee can go on it. */}
                              {r.status === "confirmed" && (
                                <button type="button" onClick={() => setEarlyFeeFor(r)} className={btn.rowSecondary}>
                                  Early Check-In Fee
                                </button>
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
          </>
        )}

        {/* WALK-IN */}
        {tab === "walkin" && (
          <div className="w-full">
            {walkInSuccess ? (
              <div className="flex flex-col items-center gap-6 py-16 text-center bg-(--card) rounded-xl border border-(--accent-2) w-full">
                <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center text-green-600 text-5xl font-bold">✓</div>
                <h2 className="text-4xl font-secondary font-bold text-[color:var(--black)]">{walkInSuccess.guestName}</h2>
                <p className="text-2xl text-[color:var(--text-color)]/84">
                  Checked in · Booking Ref: <strong className="text-[color:var(--black)]">{walkInSuccess.bookingRef}</strong>
                </p>
                <p className="text-xl text-[color:var(--text-color)]/68">Guest profile and folio have been created.</p>
                {walkInSuccess.creditCarried > 0 && (
                  <p className="text-green-800 text-xl bg-green-50 border border-green-200 rounded-lg px-4 py-3 max-w-lg">
                    {fmtCurrency(walkInSuccess.creditCarried)} credit from the guest&apos;s earlier stay moved onto this stay.
                  </p>
                )}
                {walkInSuccess.overpaymentDeposit && (
                  <p className="text-blue-700 text-xl bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 max-w-lg">
                    {fmtCurrency(walkInSuccess.overpaymentDeposit.amount)} over the balance was kept on file as a deposit.
                  </p>
                )}
                {walkInPaymentWarning && (
                  <p className="text-orange-700 text-xl bg-orange-50 border border-orange-200 rounded-lg px-4 py-3 max-w-lg">{walkInPaymentWarning}</p>
                )}
                <button onClick={resetWalkIn} className={`${btn.primary} mt-4`}>New Walk-In</button>
              </div>
            ) : (
              <form onSubmit={handleWalkIn} className="w-full flex flex-col gap-8 bg-(--card) rounded-xl border border-(--accent-2) p-8">
                <div>
                  <h2 className={page.sectionTitle}>Walk-In<Tip id="checkIns.walkIn.heading" /></h2>
                  <p className={`${page.sectionIntro} mt-1`}>
                    For a guest who arrives without a booking and stays from tonight. The booking is made and the guest
                    checked in together.
                  </p>
                </div>

                {/* Date + rooms row. The date field's box has a width of
                    its own: sized by the field alone, iPhone Safari drew it
                    wider than it said and it ran over Rooms (2026-10-02). */}
                <div className="flex gap-4 flex-wrap items-end">
                  <div className="flex flex-col gap-2 w-[22rem] max-w-full">
                    <label className={field.label}>
                      Check-Out Date <span className="text-red-500">*</span>
                    <Tip id="checkIns.walkIn.checkOut" /></label>
                    <DateInput
                      min={walkInMinCheckOut}
                      value={walkIn.checkOut}
                      onChange={(e) => {
                        setWalkIn((p) => ({ ...p, checkOut: e.target.value, roomTypeId: "", roomNumbers: [] }));
                        setAvailability(null);
                      }}
                      className={field.input}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Rooms<Tip id="checkIns.walkIn.rooms" /></label>
                    <input
                      type="number"
                      min="1"
                      value={walkIn.roomsBooked}
                      onChange={(e) => {
                        setWalkIn((p) => ({ ...p, roomsBooked: e.target.value, roomTypeId: "", roomNumbers: [] }));
                        setAvailability(null);
                      }}
                      className={`${field.input} w-28`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCheckAvailability}
                    disabled={!walkIn.checkOut || availLoading || Boolean(walkInDateProblem || walkInRoomsProblem)}
                    className={btn.primary}
                  >
                    {availLoading ? "Checking..." : "Check Availability"}
                  </button>
                </div>
                {(walkInDateProblem || walkInRoomsProblem) && (
                  <p className="text-lg text-red-600 -mt-4">{walkInDateProblem || walkInRoomsProblem}</p>
                )}
                {walkInBeforeSixAm && !walkInDateProblem && (
                  <p className="text-lg text-[color:var(--text-color)]/68 -mt-4">
                    Before 6am a stay counts from the night before, so today ({formatDate(walkInMinCheckOut)}) is a valid check-out.
                  </p>
                )}

                {/* Room type selection */}
                {availability && (
                  <div className="flex flex-col gap-3">
                    <label className={field.label}>
                      Room Type <span className="text-red-500">*</span>
                    <Tip id="checkIns.walkIn.roomType" /></label>
                    <p className="text-lg text-[color:var(--text-color)]/60">
                      One room type per booking. If the guest wants more than one room type, make a separate booking for each.
                    </p>
                    {availableTypes.length === 0 ? (
                      <p className="text-red-600 text-xl">
                        No rooms available for {walkIn.roomsBooked} room(s) on those dates.
                      </p>
                    ) : (
                      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(33rem,1fr))]">
                        {availableTypes.map((rt) => (
                          <label
                            key={rt.room_type_id}
                            className={`w-full max-w-[48rem] flex items-center justify-between gap-4 border rounded-xl px-6 py-4 cursor-pointer transition-colors ${
                              walkIn.roomTypeId === String(rt.room_type_id)
                                ? "border-[color:var(--emphasis)] bg-[color:var(--emphasis)]/5 ring-1 ring-[color:var(--emphasis)]"
                                : "border-[color:var(--text-color)]/20 hover:border-[color:var(--emphasis)]/40"
                            }`}
                          >
                            <div className="flex items-center gap-4">
                              <input
                                type="radio"
                                name="roomType"
                                value={rt.room_type_id}
                                checked={walkIn.roomTypeId === String(rt.room_type_id)}
                                onChange={(e) => setWalkIn((p) => ({ ...p, roomTypeId: e.target.value, roomNumbers: [], roomRate: "", discount: "" }))}
                                className="accent-[color:var(--emphasis)] w-5 h-5"
                              />
                              <span className="text-xl font-medium">{rt.room_type_name}</span>
                            </div>
                            <div className="text-right">
                              <span className="text-xl font-bold text-[color:var(--emphasis)]">
                                {fmtCurrency(rt.base_rate, rt.currency_symbol)} / night
                              </span>
                              <span className="block text-lg text-[color:var(--text-color)]/68">
                                {rt.available_rooms} available
                              </span>
                            </div>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Room rate override — a walk-in goes straight to Confirmed
                    with no separate Hold-stage review step, so this is the
                    only chance to adjust it before the folio is created.
                    Pre-filled with the room type's own rate (editable from
                    there); the label alongside always shows the resulting
                    total for the whole stay, updating live as it's overridden. */}
                {walkIn.roomTypeId && (
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Room Rate (₦/night)<Tip id="checkIns.walkIn.roomRate" /></label>
                    <div className="flex items-center gap-4 flex-wrap">
                      <MoneyInput
                        allowDecimal
                        value={walkIn.roomRate !== "" ? walkIn.roomRate : String(selectedWalkInRoomType?.base_rate ?? "")}
                        onChange={(value) => setWalkIn((p) => ({ ...p, roomRate: value }))}
                        className={`${field.input} max-w-xs`}
                      />
                      <span className="text-xl text-[color:var(--text-color)]/76 whitespace-nowrap flex items-center gap-2 flex-wrap">
                        {walkInNights} night{walkInNights > 1 ? "s" : ""}
                        {Number(walkIn.roomsBooked) > 1 ? ` × ${walkIn.roomsBooked} rooms` : ""}
                        {" × "}{fmtCurrency(walkInPerNightRate)}
                        {walkInBreakfastIncluded && (
                          <span className="text-lg text-[color:var(--text-color)]/60">(incl. {fmtCurrency(walkInBreakfastRate)} breakfast)</span>
                        )}
                        {" = "}
                        {walkInEffectivelyComplementary ? (
                          <s className="text-[color:var(--text-color)]/50">{fmtCurrency(walkInTotal)}</s>
                        ) : (
                          <strong className="text-[color:var(--black)]">{fmtCurrency(walkInTotal)}</strong>
                        )}
                        {walkInEffectivelyComplementary && (
                          <span className="flex items-center gap-2">
                            <RoomStatusTag status="complementary" />
                            <span className="text-lg text-[color:var(--text-color)]/68">no charge at check-in</span>
                          </span>
                        )}
                      </span>
                    </div>
                    {/* Mixed multi-room case: some but not all selected rooms
                        are complementary — no single strike-through total
                        would read correctly, so name them instead. */}
                    {walkInComplementaryRoomNumbers.length > 0 && !walkInAllSelectedComplementary && (
                      <p className="text-lg text-purple-700">
                        Room{walkInComplementaryRoomNumbers.length > 1 ? "s" : ""} {walkInComplementaryRoomNumbers.join(", ")} {walkInComplementaryRoomNumbers.length > 1 ? "are" : "is"} complementary — no room charge will post for {walkInComplementaryRoomNumbers.length > 1 ? "them" : "it"} at check-in.
                      </p>
                    )}
                  </div>
                )}

                {/* Discount — applies against the room type's own base rate
                    (not whatever's currently typed in Room Rate above), and
                    writes the result straight into Room Rate so the total
                    updates live the same way overriding it directly would. */}
                {walkIn.roomTypeId && (
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>Discount ({walkIn.discountMode === "percentage" ? "%" : "₦/night"})<Tip id="checkIns.walkIn.discount" /></label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <Select
                        value={walkIn.discountMode}
                        onChange={(e) => handleWalkInDiscountChange({ discountMode: e.target.value })}
                        className={`${field.select} w-auto`}
                      >
                        <option value="fixed">Fixed (₦/night)</option>
                        <option value="percentage">Percentage (%)</option>
                      </Select>
                      <MoneyInput
                        allowDecimal
                        grouped={walkIn.discountMode !== "percentage"}
                        value={walkIn.discount}
                        onChange={(discount) => handleWalkInDiscountChange({ discount })}
                        className={`${field.input} max-w-xs`}
                      />
                    </div>
                  </div>
                )}

                {/* An agent's referral code (backend phase-110): the developer's only, for now. */}
                {walkIn.roomTypeId && canUseReferralCodes() && (
                  <div className="flex flex-col gap-2 max-w-xl">
                    <ReferralCodeField
                      id="walkin-referral-code"
                      value={walkIn.affiliateCode || ""}
                      onChange={(v) => setWalkIn((p) => ({ ...p, affiliateCode: v }))}
                      onResult={setWalkInCode}
                    />
                    {walkInCodeDiscount > 0 && (
                      <p className="text-lg text-green-700">{fmtCurrency(walkInCodeDiscount)} a night off the room is in the total above.</p>
                    )}
                    {!walkInRateUntouched && codeDiscountPerNight(walkInCode, walkInBaseRate) > 0 && (
                      <p className="text-lg text-amber-800">The Room Rate typed above wins, so the code gives no discount; it still earns the affiliate their commission.</p>
                    )}
                  </div>
                )}

                {/* A rate below the room's price: said plainly, with a
                    reason required before check-in (owner, 2026-10-15). */}
                {walkInBelowPrice && (
                  <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
                    <p className="text-xl text-amber-900">
                      This rate is below the room&apos;s price: {fmtCurrency(walkInPerNightRate)} a night against {fmtCurrency(walkInPricePerNight)}
                      {" "}- {fmtCurrency(walkInPriceTotal - walkInTotal)} less for the stay. Say why before checking the guest in; the reason is kept
                      with the booking and shown to the accountant.
                    </p>
                    <div className="flex flex-col gap-2">
                      <label htmlFor="walkin-rate-note" className={field.label}>Reason for the Lower Rate *<Tip id="checkIns.walkIn.rateNote" /></label>
                      <AutoGrowTextarea
                        id="walkin-rate-note"
                        maxLength={500}
                        placeholder="e.g. returning guest, rate agreed by the manager"
                        value={walkIn.rateNote}
                        onChange={(e) => setWalkIn((p) => ({ ...p, rateNote: e.target.value }))}
                        className={field.textarea}
                      />
                    </div>
                  </div>
                )}

                {/* Without Breakfast — a manual opt-out from the room type's
                    breakfast_rate, applied to every night of the stay. */}
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="walkin-without-breakfast"
                    checked={walkIn.withoutBreakfast}
                    onChange={(e) => setWalkIn((p) => ({ ...p, withoutBreakfast: e.target.checked }))}
                    className="w-5 h-5 cursor-pointer"
                  />
                  <label htmlFor="walkin-without-breakfast" className={`${field.label} cursor-pointer`}>
                    Without Breakfast
                  <Tip id="checkIns.walkIn.withoutBreakfast" /></label>
                </div>

                {/* Complementary — flags the assigned room(s) complementary the
                    moment check-in runs, so no room charge posts for them at
                    all (see postStayChargesForDay's billableRooms) — a
                    discount only shrinks the amount charged, this removes the
                    room charge outright and marks the room itself comped
                    (visible on Rooms/Room Chart too). Independent of Discount
                    above; combining them is harmless (a comped room posts
                    nothing regardless of what total_rate says). */}
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="walkin-complementary"
                    checked={walkIn.complementary}
                    onChange={(e) => setWalkIn((p) => ({ ...p, complementary: e.target.checked }))}
                    className="w-5 h-5 cursor-pointer"
                  />
                  <label htmlFor="walkin-complementary" className={`${field.label} cursor-pointer`}>
                    Complementary (no room charge, sets room status)
                  <Tip id="checkIns.walkIn.complementary" /></label>
                </div>

                {/* Guest details: an existing guest's account, picked, or a
                    new one (owner, 2026-11-30). */}
                <div className="flex flex-col gap-6">
                  <div className="flex flex-col gap-3">
                    <span className={field.label}>Guest <span className="text-red-500">*</span><Tip id="checkIns.walkIn.guestKind" /></span>
                    <div role="radiogroup" aria-label="Guest" className="flex gap-3 flex-wrap">
                      {[
                        { mode: "existing", label: "Existing Guest" },
                        { mode: "new", label: "New Guest" },
                      ].map((o) => (
                        <button
                          key={o.mode}
                          type="button"
                          role="radio"
                          aria-checked={walkIn.guestMode === o.mode}
                          onClick={() => walkIn.guestMode !== o.mode && chooseGuestMode(o.mode)}
                          className={`px-6 py-3 rounded-lg border text-xl font-bold cursor-pointer transition-all ${
                            walkIn.guestMode === o.mode ? "bg-(--emphasis) text-white border-transparent" : "bg-(--card) border-(--accent-2) text-(--text-color) hover:bg-black/5"
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {walkIn.guestMode === "existing" && !walkIn.guestId && (
                    <div className="flex flex-col gap-2">
                      <label htmlFor="walkin-guest-search" className={field.label}>Find the Guest<Tip id="checkIns.walkIn.findGuest" /></label>
                      <input
                        id="walkin-guest-search"
                        type="text"
                        autoComplete="off"
                        placeholder="Name, or their full phone number or email"
                        value={guestSearch}
                        onChange={(e) => {
                          setGuestSearch(e.target.value);
                          if (e.target.value.trim().length < 2) setGuestSearchResults(null);
                        }}
                        className={field.input}
                      />
                      {guestSearchResults && (
                        guestSearchResults.length === 0 ? (
                          <p className={field.hint}>No guest found. Check the spelling, type their full phone number, or choose New Guest.</p>
                        ) : (
                          <>
                          <p className={field.hint}>{guestSearchResults.length === 1 ? "1 guest found." : `${guestSearchResults.length} guests found${guestSearchResults.length > 6 ? " - scroll the list to see them all" : ""}.`}</p>
                          <ul className="flex flex-col border border-(--accent-2) rounded-lg overflow-y-auto overscroll-contain max-h-[32rem] bg-(--card)">
                            {guestSearchResults.map((g) => (
                              <li key={g.id} className="border-b border-(--accent-2) last:border-b-0">
                                <button
                                  type="button"
                                  onClick={() => selectWalkInGuestMatch(g)}
                                  className="w-full text-left px-4 py-3 hover:bg-black/5 flex items-center justify-between gap-4 text-xl cursor-pointer"
                                >
                                  <span className="font-semibold text-(--black)">{g.first_name} {g.last_name}</span>
                                  <span className="text-(--text-color)/60 whitespace-nowrap">{g.phone ? formatPhone(g.phone) : "No phone"}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </>
                        )
                      )}
                    </div>
                  )}

                  {walkIn.guestMode === "existing" && walkIn.guestId && (
                    <div className="rounded-xl border border-(--accent-2) bg-(--card) px-5 py-4 flex flex-wrap items-start justify-between gap-4">
                      <div className="flex flex-col gap-1">
                        <span className="text-2xl font-bold text-(--black)">
                          {walkIn.guestFirstName} {walkIn.guestLastName}
                          <GuestTagPills tags={walkInTags} className="ml-3" />
                        </span>
                        <span className="text-xl text-(--text-color)/76">
                          {walkIn.phone ? formatPhone(walkIn.phone) : <span className="text-red-600">No phone on the account - add it on the Guests page first</span>}
                          {walkIn.email ? ` · ${walkIn.email}` : ""}
                        </span>
                        {pickedGuestCredit > 0 && (
                          <span className="text-xl font-semibold text-green-800">
                            {fmtCurrency(pickedGuestCredit)} credit from an earlier stay moves onto this stay when you check in. Take only the rest.
                          </span>
                        )}
                      </div>
                      <button type="button" onClick={() => chooseGuestMode("existing")} className={btn.rowSecondary}>
                        Change Guest
                      </button>
                    </div>
                  )}

                  {walkIn.guestMode === "new" && (<>
                  {walkInKnownNames.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Known Names<Tip id="checkIns.walkIn.knownNames" /></label>
                      <Select
                        value=""
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const [first, ...rest] = e.target.value.trim().split(/\s+/);
                          setWalkIn((p) => ({ ...p, guestFirstName: first, guestLastName: rest.join(" ") || "" }));
                        }}
                        className={field.select}
                      >
                        <option value="">Select a known name to prefill…</option>
                        {walkInKnownNames.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </Select>
                    </div>
                  )}
                  <div className="relative">
                    <div className="flex gap-4 flex-wrap">
                      <div className="flex flex-col gap-2 flex-1 min-w-48">
                        <label className={field.label}>
                          First Name <span className="text-red-500">*</span>
                        <Tip id="checkIns.walkIn.firstName" /></label>
                        <input
                          type="text"
                          placeholder="First name"
                          value={walkIn.guestFirstName}
                          onChange={(e) => setWalkIn((p) => ({ ...p, guestFirstName: e.target.value }))}
                          onFocus={() => setWalkInActiveGuestField("name")}
                          onBlur={() => setWalkInActiveGuestField(null)}
                          className={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2 flex-1 min-w-48">
                        <label className={field.label}>Last Name<Tip id="checkIns.walkIn.lastName" /></label>
                        <input
                          type="text"
                          placeholder="Last name"
                          value={walkIn.guestLastName}
                          onChange={(e) => setWalkIn((p) => ({ ...p, guestLastName: e.target.value }))}
                          onFocus={() => setWalkInActiveGuestField("name")}
                          onBlur={() => setWalkInActiveGuestField(null)}
                          className={field.input}
                        />
                      </div>
                    </div>
                    {/* Existing-guest matches — mousedown (not click) fires
                        before the input's onBlur closes this, so a selection
                        registers instead of the list vanishing first. */}
                    {walkInActiveGuestField === "name" && walkInGuestMatches.length > 0 && renderWalkInGuestMatches()}
                  </div>
                  <div className="relative">
                    <div className="flex gap-4 flex-wrap">
                      <div className="flex flex-col gap-2 flex-1 min-w-48">
                        <label className={field.label}>
                          Phone <span className="text-red-500">*</span>
                          <GuestTagPills tags={walkInTags} className="ml-3" />
                        <Tip id="checkIns.walkIn.phone" /></label>
                        <PhoneInput
                          value={walkIn.phone}
                          onChange={(v) => setWalkIn((p) => ({ ...p, phone: v }))}
                          onFocus={() => setWalkInActiveGuestField("phone")}
                          onBlur={() => setWalkInActiveGuestField(null)}
                          selectClassName={field.select}
                          inputClassName={field.input}
                        />
                      </div>
                      <div className="flex flex-col gap-2 flex-1 min-w-48">
                        <label className={field.label}>
                          Email
                        <Tip id="checkIns.walkIn.email" /></label>
                        <input
                          type="email"
                          placeholder="guest@example.com"
                          value={walkIn.email}
                          onChange={(e) => setWalkIn((p) => ({ ...p, email: e.target.value }))}
                          onFocus={() => setWalkInActiveGuestField("email")}
                          onBlur={() => setWalkInActiveGuestField(null)}
                          className={field.input}
                        />
                      </div>
                    </div>
                    {(walkInActiveGuestField === "phone" || walkInActiveGuestField === "email") && walkInGuestMatches.length > 0 && renderWalkInGuestMatches()}
                  </div>
                  <ExistingGuestWarning {...walkInExisting} onUse={selectWalkInGuestMatch} what="stay" />
                  </>)}
                  <div className="flex flex-col gap-2">
                    <label className={field.label}>
                      Room Number{Number(walkIn.roomsBooked) > 1 ? "s" : ""}
                    <Tip id="checkIns.walkIn.roomNumbers" /></label>
                    {!walkIn.roomTypeId ? (
                      <p className="text-lg text-[color:var(--text-color)]/60">Select a room type first.</p>
                    ) : walkInRoomsLoading ? (
                      <LoadingSpinner />
                    ) : noWalkInRoomsFree ? (
                      <p className="text-lg text-red-600">No rooms of this type are currently free.</p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {Array.from({ length: Number(walkIn.roomsBooked) || 1 }).map((_, index) => {
                          const value = walkIn.roomNumbers[index] || "";
                          const options = hasNumberedWalkInInventory && walkInAvailableRooms
                            ? walkInAvailableRooms.available.filter(
                                (r) => r.room_number === value || !walkIn.roomNumbers.includes(r.room_number),
                              )
                            : [];
                          return hasNumberedWalkInInventory ? (
                            <Select
                              key={index}
                              value={value}
                              onChange={(e) => updateWalkInRoomNumber(index, e.target.value)}
                              className={`${field.select} w-44`}
                            >
                              <option value="">-- Select a room --</option>
                              {options.map((r) => (
                                <option key={r.id} value={r.room_number}>
                                  {roomOptionText(r)}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <input
                              key={index}
                              type="text"
                              placeholder="e.g. 205"
                              value={value}
                              onChange={(e) => updateWalkInRoomNumber(index, e.target.value)}
                              className={`${field.input} w-44`}
                            />
                          );
                        })}
                        {walkInValidRoomNumbers.length < Number(walkIn.roomsBooked || 1) && (
                          <p className="text-lg text-orange-600">
                            {walkInValidRoomNumbers.length} of {walkIn.roomsBooked} room(s) assigned — a room number is required for every room before check-in.
                          </p>
                        )}
                        <NotCleanWarning rooms={walkInValidRoomNumbers.map((num) => walkInAvailableRooms?.available?.find((r) => r.room_number === num))} />
                      </div>
                    )}
                  </div>
                </div>

                <OtaNightsFields
                  value={walkIn.ota}
                  onChange={(next) => setWalkIn((p) => ({ ...p, ota: next }))}
                  minDate={walkInCheckInISO()}
                  maxDate={walkIn.checkOut}
                />

                {/* Payment (optional) — a walk-in commonly pays at the desk
                    right away; recording it here saves the trip to the
                    folio afterward. Left blank, nothing is charged and the
                    folio opens exactly as it would without this section. */}
                <div className="flex flex-col gap-4 border-t border-(--accent-2) pt-6">
                  <div>
                    <label className={field.label}>Payment (optional)<Tip id="checkIns.walkIn.payment" /></label>
                    <p className="text-lg text-[color:var(--text-color)]/68 mt-1">
                      If the guest is paying now, record it here — leave the amount blank to skip and record it later from the folio.
                    </p>
                  </div>
                  {/* With an OTA covering part of the stay, the stay total is
                      not what the guest owes — this states the difference so
                      nobody has to work it out at the desk. */}
                  {walkInOtaAmount > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg px-5 py-4 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <span className="text-xl text-amber-800">Stay total</span>
                        <span className="text-xl font-semibold text-amber-800">{fmtCurrency(walkInTotal)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <span className="text-xl text-amber-800">
                          OTA is paying ({walkInOtaNights} night{walkInOtaNights > 1 ? "s" : ""})
                        </span>
                        <span className="text-xl font-semibold text-amber-800">-{fmtCurrency(walkInOtaAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4 flex-wrap border-t border-amber-200 mt-1 pt-2">
                        <span className="text-xl font-bold text-amber-900">Collect from the guest</span>
                        <span className="text-2xl font-bold text-amber-900">{fmtCurrency(walkInGuestDue)}</span>
                      </div>
                    </div>
                  )}
                  <PaymentSplitRows
                    splits={walkIn.paymentSplits}
                    setSplits={(splits) => setWalkIn((p) => ({ ...p, paymentSplits: splits }))}
                  />
                  <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Tax ({walkIn.paymentTaxMode === "percentage" ? "%" : "₦"}) — optional<Tip id="checkIns.walkIn.paymentTax" /></label>
                      <div className="flex flex-col gap-2">
                        <Select
                          value={walkIn.paymentTaxMode}
                          onChange={(e) => setWalkIn((p) => ({ ...p, paymentTaxMode: e.target.value }))}
                          className={`${field.select} w-auto`}
                        >
                          <option value="fixed">Fixed (₦)</option>
                          <option value="percentage">Percentage (%)</option>
                        </Select>
                        <MoneyInput
                          allowDecimal
                          grouped={walkIn.paymentTaxMode !== "percentage"}
                          value={walkIn.paymentTax}
                          onChange={(paymentTax) => setWalkIn((p) => ({ ...p, paymentTax }))}
                          className={field.input}
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Discount ({walkIn.paymentDiscountMode === "percentage" ? "%" : "₦"}) — optional<Tip id="checkIns.walkIn.paymentDiscount" /></label>
                      <div className="flex flex-col gap-2">
                        <Select
                          value={walkIn.paymentDiscountMode}
                          onChange={(e) => setWalkIn((p) => ({ ...p, paymentDiscountMode: e.target.value }))}
                          className={`${field.select} w-auto`}
                        >
                          <option value="fixed">Fixed (₦)</option>
                          <option value="percentage">Percentage (%)</option>
                        </Select>
                        <MoneyInput
                          allowDecimal
                          grouped={walkIn.paymentDiscountMode !== "percentage"}
                          value={walkIn.paymentDiscount}
                          onChange={(paymentDiscount) => setWalkIn((p) => ({ ...p, paymentDiscount }))}
                          className={field.input}
                        />
                      </div>
                    </div>
                    {(walkInPaymentTaxAmount > 0 || walkInPaymentDiscountAmount > 0) && (
                      <p className="text-lg text-[color:var(--text-color)]/68 col-span-2 max-sm:col-span-1">
                        Net {fmtCurrency(walkInPaymentTaxAmount - walkInPaymentDiscountAmount)} adjustment, applied when the payment below is recorded
                      </p>
                    )}
                  </div>
                  <div className="flex gap-4 flex-wrap">
                    <div className="flex flex-col gap-2 flex-1 min-w-48">
                      <label className={field.label}>Receipt Number<Tip id="checkIns.walkIn.receipt" /></label>
                      <input
                        type="text"
                        placeholder="e.g. from the receipt book"
                        value={walkIn.paymentReceiptNumber}
                        onChange={(e) => setWalkIn((p) => ({ ...p, paymentReceiptNumber: e.target.value }))}
                        className={field.input}
                      />
                    </div>
                    <div className="flex flex-col gap-2 flex-1 min-w-48">
                      <label className={field.label}>Remarks<Tip id="checkIns.walkIn.remarks" /></label>
                      <AutoGrowTextarea
                        placeholder="e.g. cash received at check-in"
                        value={walkIn.paymentNotes}
                        onChange={(e) => setWalkIn((p) => ({ ...p, paymentNotes: e.target.value }))}
                        className={field.textarea}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    walkInProcessing ||
                    !walkIn.guestMode ||
                    (walkIn.guestMode === "existing" && !walkIn.guestId) ||
                    !walkIn.roomTypeId ||
                    !walkIn.guestFirstName.trim() ||
                    !walkIn.phone.trim() ||
                    walkInValidRoomNumbers.length < Number(walkIn.roomsBooked || 1) ||
                    walkInRateNoteMissing
                  }
                  className={`${btn.primary} self-start px-12! py-4!`}
                >
                  {walkInProcessing ? "Processing..." : "Check In Guest"}
                </button>
                {walkInRateNoteMissing && (
                  <p className={field.hint}>The rate is below the room&apos;s price - say why in Reason for the Lower Rate, above.</p>
                )}
              </form>
            )}
          </div>
        )}

        {tab === "future" && <FutureBookingForm />}
        </MotionDiv>
      </div>

      {walkInReceipt && (
        <ReceiptModal kind="payment" ids={walkInReceipt.ids} onClose={() => setWalkInReceipt(null)} />
      )}

      {/* ==== Check-in modal for expected arrivals ==== */}
      {selected && (
        <Modal
          onClose={() => setSelected(null)}
          title={<GuestName name={selected.guest_name} tags={selected.guest_tags} />}
          subtitle="Confirm arrival details before checking the guest in."
          size="sm"
          footer={
            <>
              <button onClick={() => setSelected(null)} className={btn.secondary}>Cancel</button>
              <button onClick={() => navigate(`/pms/folios?reservation_id=${selected.id}`)} className={btn.secondary}>
                Go to Folio
              </button>
              <button
                onClick={handleCheckIn}
                disabled={processing || roomNumbers.length < (selected.rooms_booked || 1) || Boolean(otaRangeProblem(ota))}
                className={btn.success}
                title={roomNumbers.length < (selected.rooms_booked || 1) ? "Assign a room number to every room before checking in" : otaRangeProblem(ota) || undefined}
              >
                {processing ? "Checking In..." : "Confirm Check In"}
              </button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[color:var(--text-color)]/3 rounded-lg px-5 py-4">
              <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">Room Type<Tip id="checkIns.checkIn.roomType" /></p>
              <p className="text-2xl font-bold text-[color:var(--black)]">{selected.room_type?.name || "N/A"}</p>
            </div>
            <div className="bg-[color:var(--text-color)]/3 rounded-lg px-5 py-4">
              <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68 mb-1">Rooms Booked<Tip id="checkIns.checkIn.roomsBooked" /></p>
              <p className="text-2xl font-bold text-[color:var(--black)]">{selected.rooms_booked}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Room{selected.rooms_booked > 1 ? "s" : ""}<Tip id="checkIns.checkIn.rooms" /></label>
            <RoomAssignmentPicker
              reservationId={selected.id}
              roomTypeId={selected.room_type_id}
              roomsBooked={selected.rooms_booked}
              initialRoomNumbers={roomNumbers}
              onSlotsChange={setRoomNumbers}
              hideSaveButton
              cleaningVerb="check the guest in"
            />
            {roomNumbers.length < (selected.rooms_booked || 1) && (
              <p className="text-lg text-orange-600">
                {roomNumbers.length} of {selected.rooms_booked} room(s) assigned — a room number is required for every room before check-in.
              </p>
            )}
          </div>

          {/* Nights an OTA is paying for — the same control the Walk-In and
              Future Booking forms use, so the question reads identically
              wherever a booking is keyed in. Defaults to the whole stay here,
              since an arrival being checked in already has its dates. */}
          <OtaNightsFields value={ota} onChange={setOta} minDate={otaMin} maxDate={otaMax} />
        </Modal>
      )}

      {/* A walk-in that didn't finish says why in a popup, wherever the form
          was scrolled to (owner, 2026-12-09). */}
      {walkInError && (
        <Modal
          onClose={() => setWalkInError(null)}
          title="Walk-in not completed"
          subtitle="Read this, fix it, then try again."
          size="sm"
          footer={<button onClick={() => setWalkInError(null)} className={btn.primary}>Close</button>}
        >
          <p className="text-xl text-red-700 bg-red-50 border border-red-200 rounded-lg px-5 py-4">{walkInError}</p>
        </Modal>
      )}

      {/* The same for an arrival: a failed check-in, or one that went through
          with something still to do. */}
      {checkInProblem && (
        <Modal
          onClose={() => setCheckInProblem(null)}
          title={checkInProblem.title}
          subtitle={checkInProblem.title === "Check-in failed" ? "The guest was not checked in." : "The guest is checked in."}
          size="sm"
          footer={<button onClick={() => setCheckInProblem(null)} className={btn.primary}>Close</button>}
        >
          <p className="text-xl text-red-700 bg-red-50 border border-red-200 rounded-lg px-5 py-4">{checkInProblem.message}</p>
        </Modal>
      )}

      {/* A check-in is a chain of transactions: a room assigned, the booking
          confirmed, the folio opened, the payment recorded. While it runs,
          this says so and holds every other button (owner, 2026-12-09). */}
      {(walkInProcessing || processing) && (
        <div
          className="pms-overlay fixed inset-0 z-[1200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-busy="true"
          aria-label="Checking the guest in"
        >
          <div className="pms-dialog-panel bg-(--card) rounded-2xl shadow-2xl px-10 py-9 flex flex-col items-center gap-5 max-w-md text-center">
            <LoadingSpinner size="lg" />
            <p className="text-2xl font-bold text-(--black)">Checking the guest in</p>
            <p className="text-xl text-(--text-color)/70">This takes a moment. Please keep this screen open.</p>
          </div>
        </div>
      )}
      {confirmDialog}
    </>
  );
}

const EMPTY_FUTURE_BOOKING = {
  // Existing Guest (an account picked from a search) or New Guest, as on
  // the Walk-In tab (owner, 2026-12-04). Nothing until the desk says which.
  guestMode: "", guestId: null,
  guestFirstName: "", guestLastName: "", phone: "", email: "",
  checkIn: "", checkOut: "", roomTypeId: "", roomsBooked: 1, roomNumbers: [],
  // A discount off the room rate (percentage or fixed a night), exactly as
  // on the Walk-In tab, and the reason when it puts the rate below the
  // room's price. Sent as the stay's total rate, with the reason.
  discountMode: "percentage", discount: "", rateNote: "",
  // An affiliate's referral code (backend phase-110): the server applies its discount.
  affiliateCode: "",
  // Money paid now, before arrival (owner, 2026-12-04): empty = none. Held
  // on the booking as Reservation (Credit) through the deposits route.
  advance: [], advanceReceipt: "",
};
const advanceTotal = (splits) => (splits || []).reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
const advanceOk = (splits) => (splits || []).every((x) => Number(x.amount) > 0 && x.payment_method);

/**
 * A walk-in guest booking a LATER date, rather than taking a room now.
 *
 * Deliberately not folded into the Walk-In form above: that one pins check-in
 * to today's business date, requires a room number, and checks the guest in
 * immediately — none of which apply here.
 *
 * A room number IS required, even though the guest is not arriving yet. It
 * was briefly optional and that was wrong: a room_hold reserves a COUNT, so
 * the room type cannot be oversold either way, but room_assignments is what
 * the room chart, room status, the night audit's per-room charge posting and
 * the per-room report all read — a confirmed reservation without one is
 * invisible to every one of them. The room can be reassigned any time before
 * arrival, so picking one now costs nothing.
 *
 * The booking is CONFIRMED rather than left on hold, because holds lapse
 * after 2 hours (HOLD_EXPIRY_HOURS) — one taken today for next week would
 * release itself the same afternoon.
 */
// The OTA half of both booking forms: which nights an OTA is paying for
// instead of the guest. Keyed in by hand because there is no channel manager —
// an OTA booking reaches the desk as a walk-in or as a future booking, never
// as an automatic arrival.
//
// The amount is optional here, unlike on the arrivals check-in form: the
// reservation does not exist yet, so there is nothing to price the nights from
// until it does. Left blank, the server fills in the rate for those nights.
function OtaNightsFields({ value, onChange, minDate, maxDate }) {
  const set = (patch) => onChange({ ...value, ...patch });
  // The checkbox switches the whole section on or off (owner, 2026-10-01):
  // once a date was picked it could not be cleared, so there was no way back
  // to "no OTA". Off clears every OTA value, so nothing is sent; on shows the
  // dates. Within it, the date range still says WHICH nights the OTA pays
  // for - the common case is three nights booked through an OTA and a fourth
  // added at the desk, which the guest pays for themselves. A form that was
  // already holding dates opens switched on.
  const on = value.on === undefined ? Boolean(value.start || value.end) : value.on;
  // Switching on starts from the whole stay (the usual case) where the stay's
  // dates are known; the range can then be narrowed.
  const toggle = (checked) =>
    onChange(
      checked
        ? { ...value, on: true, start: value.start || minDate || "", end: value.end || maxDate || "" }
        : { start: "", end: "", breakfast: false, amount: "", on: false },
    );
  const hasRange = Boolean(value.start && value.end && value.end > value.start);
  // At least one night, inside the stay (2026-10-02): "from" stops a night
  // before check-out, "until" starts the night after "from", and moving
  // "from" onto or past "until" moves "until" along - as check-in moves
  // check-out on the booking forms.
  const lastStart = maxDate ? addDaysISO(maxDate, -1) : undefined;
  const firstEnd = value.start ? addDaysISO(value.start, 1) : minDate ? addDaysISO(minDate, 1) : undefined;
  const problem = on && value.start && value.end ? otaRangeProblem(value) : "";
  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-[color-mix(in_srgb,var(--emphasis)_35%,var(--card))] bg-[color-mix(in_srgb,var(--emphasis)_7%,var(--card))] p-6">
      <p className="text-lg font-semibold uppercase tracking-wide text-[color:var(--text-color)]/68"><AbbrLabel term="OTA" label="OTA-paid nights" /></p>
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => toggle(e.target.checked)}
          className="w-6 h-6 mt-0.5 shrink-0 cursor-pointer accent-[color:var(--emphasis)]"
        />
        <span className="flex flex-col gap-1">
          <span className="text-xl font-semibold text-[color:var(--black)]">An OTA is paying for some of these nights<Tip id="checkIns.ota.on" /></span>
          <span className="text-lg text-[color:var(--text-color)]/68">
            Tick this for a booking made through an online travel agency, then pick the nights it covers. Any night
            outside those dates stays on the guest&apos;s own bill, so a guest can add nights and pay for them directly.
          </span>
        </span>
      </label>
      {on && (
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-2">
            <label className={field.label}>OTA covers from<Tip id="checkIns.ota.from" /></label>
            <DateInput
              value={value.start}
              min={minDate}
              max={lastStart}
              onChange={(e) => {
                const start = e.target.value;
                set({ start, end: start && value.end && value.end <= start ? addDaysISO(start, 1) : value.end });
              }}
              className={field.input}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Until<Tip id="checkIns.ota.until" /></label>
            <DateInput
              value={value.end}
              min={firstEnd}
              max={maxDate}
              onChange={(e) => set({ end: e.target.value })}
              className={field.input}
            />
          </div>
        </div>
      )}
      {problem && <p className="text-lg text-red-600">{problem}</p>}
      {on && hasRange && (
        <label className="flex items-center gap-2 text-xl cursor-pointer">
          <input
            type="checkbox"
            checked={value.breakfast}
            onChange={(e) => set({ breakfast: e.target.checked })}
            className="w-5 h-5 cursor-pointer"
          />
          The OTA rate includes breakfast
        <Tip id="checkIns.ota.breakfast" /></label>
      )}
      {on && hasRange && (
        <div className="flex flex-col gap-2">
          <label className={field.label}>Amount the OTA will pay — optional<Tip id="checkIns.ota.amount" /></label>
          <MoneyInput
            allowDecimal
            value={value.amount}
            onChange={(amount) => set({ amount })}
            placeholder="Leave blank to use the rate for those nights"
            className={field.input}
          />
          <p className="text-lg text-[color:var(--text-color)]/60">
            Fill this to use a custom amount for the OTA payment.
          </p>
        </div>
      )}
    </div>
  );
}

// Also the Reservations page's Set Dates (owner, 2026-11-18; backend
// phase-100): a booking awaiting dates is made into a real one here, with
// `prefill` (the guest, and the room type if one was picked) and
// `afterBooked(hold)` run once the booking is confirmed - it moves the money
// across - inside the same try, so a failure shows on this form. `inDialog`
// drops the card frame and the heading, which the dialog gives.
// Check-in can be today's business date (owner, 2026-11-21 for Set Dates,
// 2026-12-04 for the Reservation tab: a guest reserving a room for later
// today). One not checked in by the end of that business day shows on
// Alerts under Missed Check-Ins.
export function FutureBookingForm({ prefill = null, afterBooked = null, inDialog = false } = {}) {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  // A draft only on the Check-Ins page's own tab - not in a dialog that
  // arrives with a guest of its own (prefill).
  // A booking that arrives with its guest (Set Dates) starts as New Guest
  // with their details; a known phone then offers their account.
  const [form, setForm] = useDraft(prefill || inDialog ? null : "future-booking", () => ({ ...EMPTY_FUTURE_BOOKING, ...(prefill ? { guestMode: "new", ...prefill } : {}) }));
  const [availability, setAvailability] = useState(null);
  const [rooms, setRooms] = useState(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [futureOta, setFutureOta] = useState({ start: "", end: "", breakfast: false, amount: "" });
  const [guestMatches, setGuestMatches] = useState([]);
  const [activeGuestField, setActiveGuestField] = useState(null);
  const [advanceReceipt, setAdvanceReceipt] = useState(null);
  // The server's check of this form's referral code (ReferralCodeField), so
  // the discount below can say what the code does - as on the Walk-In tab.
  const [futureCode, setFutureCode] = useState(null);

  const minCheckIn = walkInCheckInISO();
  // Kept the way the guest booking sites keep them (owner, 2026-10-02):
  // check-in from tomorrow, check-out at least the night after, and moving
  // check-in onto or past check-out moves check-out along with it.
  const minCheckOut = addDaysISO(form.checkIn && form.checkIn >= minCheckIn ? form.checkIn : minCheckIn, 1);
  const datesProblem = form.checkIn && form.checkIn < minCheckIn
    ? `Check-in has to be ${formatDate(minCheckIn)} (today) or later.`
    : form.checkIn && form.checkOut && form.checkOut <= form.checkIn
      ? "Check-out has to be at least one night after check-in."
      : "";
  const roomsProblem = isWholeCount(form.roomsBooked) ? "" : "Rooms has to be a whole number, 1 or more.";
  const bothDates = Boolean(form.checkIn && form.checkOut && !datesProblem);

  // Live guest-profile search as the name, phone or email is typed, so a
  // returning guest can be picked instead of re-typed — same behaviour, and
  // the same reasoning, as the Walk-In tab above: the search term comes from
  // whichever field is focused, never all of them joined, because phone and
  // email are matched by an exact-value hash and would never match a
  // concatenated string.
  useEffect(() => {
    let term = "";
    if (activeGuestField === "name") term = `${form.guestFirstName} ${form.guestLastName}`.trim();
    else if (activeGuestField === "phone") term = form.phone.trim();
    else if (activeGuestField === "email") term = form.email.trim();

    if (term.length < 2) {
      setGuestMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: term, limit: 6 })
        .then((data) => { if (!cancelled) setGuestMatches(data?.data || []); })
        .catch(() => { if (!cancelled) setGuestMatches([]); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeGuestField, form.guestFirstName, form.guestLastName, form.phone, form.email]);

  // Picking a guest from any list makes this an existing guest's booking:
  // their account, their details, locked. The booking finds the account by
  // its phone (confirmReservation), so the phone is the account's own.
  const selectGuestMatch = (guest) => {
    setForm((p) => ({
      ...p,
      guestMode: "existing",
      guestId: guest.id,
      guestFirstName: guest.first_name || "",
      guestLastName: guest.last_name || "",
      phone: guest.phone || "",
      email: guest.email || "",
    }));
    setGuestMatches([]);
    setActiveGuestField(null);
    setGuestSearch("");
    setGuestSearchResults(null);
  };
  const chooseGuestMode = (mode) =>
    setForm((p) => ({ ...p, guestMode: mode, guestId: null, guestFirstName: "", guestLastName: "", phone: "", email: "" }));

  // Existing Guest: a search by name, phone or email (phone and email match
  // only in full - they are stored encrypted).
  const [guestSearch, setGuestSearch] = useState("");
  const [guestSearchResults, setGuestSearchResults] = useState(null);
  useEffect(() => {
    const term = guestSearch.trim();
    if (term.length < 2) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: term, limit: FINDER_LIMIT })
        .then((data) => { if (!cancelled) setGuestSearchResults(data?.data || []); })
        .catch(() => { if (!cancelled) setGuestSearchResults([]); });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [guestSearch]);

  // The credit the picked guest left on an earlier stay: it moves onto this
  // stay when they check in (the backend's carryOverGuestCredit).
  const [pickedCredit, setPickedCredit] = useState(null);
  useEffect(() => {
    if (!form.guestId) return undefined;
    let cancelled = false;
    fetchGuestCredit(form.guestId)
      .then((rows) => {
        if (cancelled) return;
        const total = (rows || []).filter((r) => r.stay_ended).reduce((sum, r) => sum + Number(r.amount_available || 0), 0);
        setPickedCredit({ guestId: form.guestId, total });
      })
      .catch(() => { if (!cancelled) setPickedCredit(null); });
    return () => { cancelled = true; };
  }, [form.guestId]);
  const pickedGuestCredit = pickedCredit && pickedCredit.guestId === form.guestId ? pickedCredit.total : 0;

  // New Guest: a phone or whole name that is already an existing guest's
  // (see ExistingGuestMatch) - one click picks that account instead.
  const existing = useExistingGuestMatch({
    active: form.guestMode === "new",
    firstName: form.guestFirstName,
    lastName: form.guestLastName,
    phone: form.phone,
  });

  // Same dropdown under whichever row is active, matching the Walk-In tab.
  const renderGuestMatches = () => (
    <div className="absolute top-full left-0 right-0 mt-1 z-20 bg-(--card) border border-(--accent-2) rounded-lg shadow-lg max-h-64 overflow-y-auto">
      {guestMatches.map((g) => (
        <button
          key={g.id}
          type="button"
          onMouseDown={(e) => { e.preventDefault(); selectGuestMatch(g); }}
          className="w-full text-left px-4 py-3 hover:bg-black/5 flex items-center justify-between gap-4 text-lg border-b border-[color:var(--text-color)]/8 last:border-b-0 cursor-pointer"
        >
          <span className="font-medium text-[color:var(--black)]">{g.first_name} {g.last_name}</span>
          <span className="text-[color:var(--text-color)]/60 whitespace-nowrap">{formatPhone(g.phone)}</span>
        </button>
      ))}
    </div>
  );

  // Availability is for the BOOKING's own dates, not today's, so this cannot
  // reuse the Walk-In tab's room list.
  useEffect(() => {
    if (!bothDates) {
      setAvailability(null);
      return;
    }
    let cancelled = false;
    setChecking(true);
    checkAvailability(currentBranchId(), form.checkIn, form.checkOut)
      .then((data) => { if (!cancelled) setAvailability(data); })
      .catch(() => { if (!cancelled) setAvailability(null); })
      .finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [bothDates, form.checkIn, form.checkOut]);

  const roomTypes = (availability?.room_types || []).filter(
    (rt) => rt.available_rooms >= Number(form.roomsBooked || 1),
  );

  // The discount, as on the Walk-In tab: a percentage or a fixed amount a
  // night off the room type's own rate (never breakfast), with the stay's
  // total worked out live from it - room rate, breakfast, rooms, nights.
  // Sending the resulting total is what keeps the discount on the booking:
  // the server stores it as the rate the stay was sold at. Only sent when
  // it is actually below the room's price, so a referral code's own
  // discount still applies when no discount is typed here.
  const selectedRoomType = roomTypes.find((rt) => String(rt.room_type_id) === form.roomTypeId);
  const futureNights = bothDates
    ? Math.max(1, Math.round((Date.parse(form.checkOut) - Date.parse(form.checkIn)) / (1000 * 60 * 60 * 24)))
    : 1;
  const futureRooms = Number(form.roomsBooked || 1);
  const futureBaseRate = Number(selectedRoomType?.base_rate || 0);
  const futureBreakfastRate = Number(selectedRoomType?.breakfast_rate || 0);
  const futureDiscountMode = form.discountMode || "percentage";
  const futureDiscountPerNight = futureDiscountMode === "percentage"
    ? futureBaseRate * (Number(form.discount || 0) / 100)
    : Number(form.discount || 0);
  const futureRoomRate = Math.max(futureBaseRate - futureDiscountPerNight, 0);
  const futurePerNight = futureRoomRate + futureBreakfastRate;
  const futurePricePerNight = futureBaseRate + futureBreakfastRate;
  const futureTotal = futurePerNight * futureRooms * futureNights;
  const futurePriceTotal = futurePricePerNight * futureRooms * futureNights;
  // A referral code's discount (backend phase-110): off the room price,
  // never breakfast, and only while no discount is typed here - a typed
  // discount wins, and the code then earns commission only (the server's
  // rule: a rate sent below the full price is a manual rate).
  const futureCodeDiscount = !Number(form.discount || 0) && (form.affiliateCode || "").trim()
    ? codeDiscountPerNight(futureCode, futureBaseRate)
    : 0;
  // The code's discount needs no reason typed: the server writes one.
  const futureBelowPrice = Boolean(selectedRoomType) && bothDates && futureCodeDiscount === 0 && futurePriceTotal - futureTotal >= 1;
  const futureDiscountProblem = adjustmentProblem("The discount", form.discount, futureDiscountMode);
  const futureRateNoteMissing = futureBelowPrice && !String(form.rateNote || "").trim();

  // Real, numbered rooms of the chosen type that are free across the booking's
  // own dates — the same endpoint the check-in picker uses, which takes a
  // date range precisely so it can answer for a future stay.
  useEffect(() => {
    if (!form.roomTypeId || !bothDates) {
      setRooms(null);
      return;
    }
    let cancelled = false;
    fetchAvailableRoomNumbers({ roomTypeId: Number(form.roomTypeId), checkIn: form.checkIn, checkOut: form.checkOut })
      .then((data) => { if (!cancelled) setRooms(data); })
      .catch(() => { if (!cancelled) setRooms(null); });
    return () => { cancelled = true; };
  }, [form.roomTypeId, bothDates, form.checkIn, form.checkOut]);

  const roomOptions = rooms?.available || [];
  const slots = Array.from({ length: Number(form.roomsBooked || 1) }, (_, i) => form.roomNumbers[i] || "");
  const chosenRooms = slots.map((v) => v.trim()).filter(Boolean);
  const allRoomsChosen = chosenRooms.length === Number(form.roomsBooked || 1)
    && new Set(chosenRooms).size === chosenRooms.length;

  const setSlot = (index, value) => {
    setForm((p) => {
      const next = [...slots];
      next[index] = value;
      return { ...p, roomNumbers: next };
    });
  };

  const guestProblem = !form.guestMode
    ? "Say whether this is an existing guest or a new one."
    : form.guestMode === "existing" && !form.guestId
      ? "Find the guest and pick them from the list."
      : form.guestMode === "existing" && !form.phone.trim()
        ? "This guest's account has no phone number. Add it on the Guests page first, so the booking lands on their account."
        : !form.guestFirstName.trim() || !form.phone.trim()
          ? "Enter the guest's first name and phone number."
          : "";
  // Paid in advance: only on a new booking (Set Dates moves money already held).
  const takesAdvance = !afterBooked;
  const advance = takesAdvance ? form.advance || [] : [];
  const advanceProblem = advance.length > 0 && !advanceOk(advance)
    ? "Enter an amount and a method for each advance payment, or remove it."
    : "";
  const canSubmit =
    !guestProblem && form.roomTypeId && bothDates && !roomsProblem && allRoomsChosen
    && !otaRangeProblem(futureOta) && !advanceProblem && !futureDiscountProblem && !futureRateNoteMissing && !submitting;
  // Never leave a disabled button unexplained.
  const submitBlockReason = guestProblem
    || datesProblem || roomsProblem || (!bothDates
      ? "Pick the check-in and check-out dates."
      : !form.roomTypeId
        ? "Choose a room type."
        : !allRoomsChosen
          ? `Choose a different room number for each of the ${form.roomsBooked} room${Number(form.roomsBooked) === 1 ? "" : "s"}.`
          : otaRangeProblem(futureOta) || advanceProblem || futureDiscountProblem || (futureRateNoteMissing ? "This rate is below the room's price. Say why in Reason for the Lower Rate." : ""));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    const paidNow = advanceTotal(advance);
    if (!(await confirm({
      question: "Create this reservation?",
      details: [
        "It holds the room numbers chosen for those dates.",
        ...(futureBelowPrice ? [`Discounted rate: ${fmtCurrency(futureTotal)} for the stay. Reason: ${String(form.rateNote || "").trim()}`] : []),
        ...(paidNow > 0 ? [`${fmtCurrency(paidNow)} paid now is held on it as Reservation (Credit), shows on today's Manifest report, and is used as Paid Before (PB) when the guest checks in.`] : []),
      ],
      confirmLabel: "Yes, create it",
    }))) return;
    setSubmitting(true);
    setError(null);
    try {
      const hold = await createAdminReservation({
        branch_id: currentBranchId(),
        room_type_id: Number(form.roomTypeId),
        guest_name: `${form.guestFirstName} ${form.guestLastName}`.trim(),
        phone_number: form.phone.trim(),
        guest_email: form.email.trim(),
        check_in: form.checkIn,
        check_out: form.checkOut,
        rooms_booked: Number(form.roomsBooked),
        source: "walk_in",
        booking_channel: "direct",
        // The discounted stay total, with its reason - the server refuses
        // a rate below the room's price without one. Left out when there
        // is no discount, so the server prices it (and any referral code).
        ...(futureBelowPrice ? { total_rate: futureTotal, rate_note: String(form.rateNote || "").trim() } : {}),
        ...((form.affiliateCode || "").trim() && canUseReferralCodes() ? { affiliate_code: form.affiliateCode.trim() } : {}),
      });
      // Rooms first: confirmReservation refuses until every booked room has
      // a real number, future-dated or not.
      await assignRoom(hold.internal_id, chosenRooms);
      await confirmReservationById(hold.internal_id);
      if (afterBooked) {
        await afterBooked(hold);
        return;
      }

      // Same as the walk-in form: the folio exists once the reservation is
      // confirmed, and a failure here must not read as a failed booking.
      let otaWarning = null;
      if (futureOta.start && futureOta.end && futureOta.end > futureOta.start) {
        try {
          await createOtaSettlement({
            reservationId: hold.internal_id,
            startDate: futureOta.start,
            endDate: futureOta.end,
            includesBreakfast: futureOta.breakfast,
            amount: futureOta.amount || undefined,
          });
        } catch (err) {
          otaWarning = err.response?.data?.message || "the OTA payment could not be saved";
        }
      }

      // The advance payment, once the booking exists. A failure here must
      // not read as a failed booking either: the desk records it on Bookings.
      let advanceWarning = null;
      let paid = null;
      if (paidNow > 0) {
        try {
          const taken = await recordDeposit({
            reservation_id: hold.internal_id,
            payments: advance.map((x) => ({ amount: Number(x.amount), payment_method: x.payment_method })),
            receipt_number: (form.advanceReceipt || "").trim() || undefined,
          });
          paid = { amount: paidNow, ids: (taken?.deposits || []).map((d) => d.id) };
        } catch (err) {
          advanceWarning = err.response?.data?.message || "the advance payment could not be saved";
        }
      }

      setCreated({ reference: hold.reservation_id, checkIn: form.checkIn, code: hold.affiliate_code, discount: hold.affiliate_discount, total: hold.total_rate, paid: paid?.amount || 0 });
      if (paid?.ids.length) setAdvanceReceipt(paid.ids);
      const warnings = [otaWarning && `${otaWarning}. Add it from the guest folio`, advanceWarning && `${advanceWarning}. Record it on the Bookings page`].filter(Boolean);
      if (warnings.length) setError(`Reservation created, but ${warnings.join("; and ")}.`);
      setFutureCode(null);
      setFutureOta({ start: "", end: "", breakfast: false, amount: "" });
      setForm(EMPTY_FUTURE_BOOKING);
      setAvailability(null);
      setRooms(null);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create the reservation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={inDialog ? "w-full flex flex-col gap-6" : "w-full bg-(--card) rounded-xl border border-(--accent-2) p-8 flex flex-col gap-6"}>
      <div className={inDialog ? "hidden" : ""}>
        <h2 className={page.sectionTitle}>Reservation<Tip id="checkIns.future.heading" /></h2>
        <p className={`${page.sectionIntro} mt-1`}>
          For a guest who will arrive later - later today or another day. A room number is required - it holds a real
          room for those dates, and can be reassigned any time before the guest arrives.
        </p>
      </div>

      {created && (
        <div className="p-4 bg-green-50 border border-green-200 text-green-800 rounded-xl text-xl">
          Reservation <strong>{created.reference}</strong> confirmed for <strong>{created.checkIn}</strong>. It will appear
          under Expected Arrivals on that date, where a room can be assigned.
          {created.paid > 0 && <span className="block mt-1">{fmtCurrency(created.paid)} paid in advance is held on it.</span>}
          {created.code && (
            <span className="block mt-1">
              Referral code {created.code}{Number(created.discount) > 0 ? `: ${fmtCurrency(created.discount)} off the room, ${fmtCurrency(created.total)} for the stay` : ""}.
            </span>
          )}
        </div>
      )}
      {error && <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xl">{error}</div>}

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {/* Who the guest is: an existing guest's account, picked, or a new
            one - as on the Walk-In tab (owner, 2026-12-04). */}
        <div className="flex flex-col gap-3">
          <span className={field.label}>Guest <span className="text-red-500">*</span><Tip id="checkIns.future.guestKind" /></span>
          <div role="radiogroup" aria-label="Guest" className="flex gap-3 flex-wrap">
            {[
              { mode: "existing", label: "Existing Guest" },
              { mode: "new", label: "New Guest" },
            ].map((o) => (
              <button
                key={o.mode}
                type="button"
                role="radio"
                aria-checked={form.guestMode === o.mode}
                onClick={() => form.guestMode !== o.mode && chooseGuestMode(o.mode)}
                className={`px-6 py-3 rounded-lg border text-xl font-bold cursor-pointer transition-all ${
                  form.guestMode === o.mode ? "bg-(--emphasis) text-white border-transparent" : "bg-(--card) border-(--accent-2) text-(--text-color) hover:bg-black/5"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {form.guestMode === "existing" && !form.guestId && (
          <div className="flex flex-col gap-2">
            <label htmlFor="future-guest-search" className={field.label}>Find the Guest<Tip id="checkIns.future.findGuest" /></label>
            <input
              id="future-guest-search"
              type="text"
              autoComplete="off"
              placeholder="Name, or their full phone number or email"
              value={guestSearch}
              onChange={(e) => {
                setGuestSearch(e.target.value);
                if (e.target.value.trim().length < 2) setGuestSearchResults(null);
              }}
              className={field.input}
            />
            {guestSearchResults && (
              guestSearchResults.length === 0 ? (
                <p className={field.hint}>No guest found. Check the spelling, type their full phone number, or choose New Guest.</p>
              ) : (
                <>
                <p className={field.hint}>{guestSearchResults.length === 1 ? "1 guest found." : `${guestSearchResults.length} guests found${guestSearchResults.length > 6 ? " - scroll the list to see them all" : ""}.`}</p>
                <ul className="flex flex-col border border-(--accent-2) rounded-lg overflow-y-auto overscroll-contain max-h-[32rem] bg-(--card)">
                  {guestSearchResults.map((g) => (
                    <li key={g.id} className="border-b border-(--accent-2) last:border-b-0">
                      <button
                        type="button"
                        onClick={() => selectGuestMatch(g)}
                        className="w-full text-left px-4 py-3 hover:bg-black/5 flex items-center justify-between gap-4 text-xl cursor-pointer"
                      >
                        <span className="font-semibold text-(--black)">{g.first_name} {g.last_name}</span>
                        <span className="text-(--text-color)/60 whitespace-nowrap">{g.phone ? formatPhone(g.phone) : "No phone"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
              )
            )}
          </div>
        )}

        {form.guestMode === "existing" && form.guestId && (
          <div className="rounded-xl border border-(--accent-2) bg-(--card) px-5 py-4 flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-2xl font-bold text-(--black)">{form.guestFirstName} {form.guestLastName}</span>
              <span className="text-xl text-(--text-color)/76">
                {form.phone ? formatPhone(form.phone) : <span className="text-red-600">No phone on the account - add it on the Guests page first</span>}
                {form.email ? ` · ${form.email}` : ""}
              </span>
              {pickedGuestCredit > 0 && (
                <span className="text-xl font-semibold text-green-800">
                  {fmtCurrency(pickedGuestCredit)} credit from an earlier stay moves onto this stay when they check in.
                </span>
              )}
            </div>
            <button type="button" onClick={() => chooseGuestMode("existing")} className={btn.rowSecondary}>
              Change Guest
            </button>
          </div>
        )}

        {form.guestMode === "new" && (<>
        <div className="relative">
          <div className="flex gap-4 flex-wrap">
            <div className="flex flex-col gap-2 flex-1 min-w-48">
              <label className={field.label}>First Name <span className="text-red-500">*</span><Tip id="checkIns.future.firstName" /></label>
              <input type="text" value={form.guestFirstName} className={field.input}
                onFocus={() => setActiveGuestField("name")}
                onBlur={() => setActiveGuestField(null)}
                onChange={(e) => setForm((p) => ({ ...p, guestFirstName: e.target.value }))} />
            </div>
            <div className="flex flex-col gap-2 flex-1 min-w-48">
              <label className={field.label}>Last Name<Tip id="checkIns.future.lastName" /></label>
              <input type="text" value={form.guestLastName} className={field.input}
                onFocus={() => setActiveGuestField("name")}
                onBlur={() => setActiveGuestField(null)}
                onChange={(e) => setForm((p) => ({ ...p, guestLastName: e.target.value }))} />
            </div>
          </div>
          {activeGuestField === "name" && guestMatches.length > 0 && renderGuestMatches()}
        </div>

        <div className="relative">
          <div className="flex gap-4 flex-wrap">
            <div className="flex flex-col gap-2 flex-1 min-w-48">
              <label className={field.label}>Phone <span className="text-red-500">*</span><Tip id="checkIns.future.phone" /></label>
              <PhoneInput value={form.phone} onChange={(v) => setForm((p) => ({ ...p, phone: v }))}
                onFocus={() => setActiveGuestField("phone")}
                onBlur={() => setActiveGuestField(null)}
                selectClassName={field.select} inputClassName={field.input} />
            </div>
            <div className="flex flex-col gap-2 flex-1 min-w-48">
              <label className={field.label}>Email<Tip id="checkIns.future.email" /></label>
              <input type="email" value={form.email} className={field.input}
                onFocus={() => setActiveGuestField("email")}
                onBlur={() => setActiveGuestField(null)}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
            </div>
          </div>
          {(activeGuestField === "phone" || activeGuestField === "email") && guestMatches.length > 0 && renderGuestMatches()}
        </div>
        <ExistingGuestWarning {...existing} onUse={selectGuestMatch} what="booking" />
        </>)}

        {/* The two dates share a row - half each - and Rooms takes the next
            one on a phone. All three in one row there left each date too
            narrow to show itself, and the iPhone drew them over each other
            (owner, 2026-10-02). */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-[1fr_1fr_14rem]">
          <div className="flex flex-col gap-2 min-w-0">
            <label className={field.label}>Check In <span className="text-red-500">*</span><Tip id="checkIns.future.checkIn" /></label>
            <DateInput value={form.checkIn} min={minCheckIn} className={field.input}
              onChange={(e) => {
                const checkIn = e.target.value;
                setForm((p) => ({
                  ...p,
                  checkIn,
                  checkOut: checkIn && p.checkOut && p.checkOut <= checkIn ? addDaysISO(checkIn, 1) : p.checkOut,
                  roomTypeId: "",
                }));
              }} />
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <label className={field.label}>Check Out <span className="text-red-500">*</span><Tip id="checkIns.future.checkOut" /></label>
            <DateInput value={form.checkOut} min={minCheckOut} className={field.input}
              onChange={(e) => setForm((p) => ({ ...p, checkOut: e.target.value, roomTypeId: "" }))} />
          </div>
          <div className="flex flex-col gap-2 min-w-0 max-md:w-[14rem] max-md:max-w-full">
            <label className={field.label}>Rooms<Tip id="checkIns.future.rooms" /></label>
            <input type="number" min={1} step={1} value={form.roomsBooked} className={field.input}
              onChange={(e) => setForm((p) => ({ ...p, roomsBooked: e.target.value, roomTypeId: "" }))} />
          </div>
        </div>
        {(datesProblem || roomsProblem) && <p className="text-lg text-red-600 -mt-2">{datesProblem || roomsProblem}</p>}

        <div className="flex flex-col gap-2">
          <label className={field.label}>Room Type <span className="text-red-500">*</span><Tip id="checkIns.future.roomType" /></label>
          {!bothDates ? (
            <p className="text-xl text-[color:var(--text-color)]/68">
              {datesProblem ? "Fix the dates above to see what is free." : "Pick the dates first to see what is free."}
            </p>
          ) : checking ? (
            <p className="text-xl text-[color:var(--text-color)]/68">Checking availability...</p>
          ) : roomTypes.length === 0 ? (
            <p className="text-red-600 text-xl">
              No rooms available for {form.roomsBooked} room(s) on those dates.
            </p>
          ) : (
            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(33rem,1fr))]">
              {roomTypes.map((rt) => (
                <label
                  key={rt.room_type_id}
                  className={`w-full max-w-[48rem] flex items-center justify-between gap-4 border rounded-xl px-6 py-4 cursor-pointer transition-colors ${
                    form.roomTypeId === String(rt.room_type_id)
                      ? "border-[color:var(--emphasis)] bg-[color:var(--emphasis)]/5 ring-1 ring-[color:var(--emphasis)]"
                      : "border-[color:var(--text-color)]/20 hover:border-[color:var(--emphasis)]/40"
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <input
                      type="radio"
                      name="futureRoomType"
                      value={rt.room_type_id}
                      checked={form.roomTypeId === String(rt.room_type_id)}
                      onChange={(e) => setForm((p) => ({ ...p, roomTypeId: e.target.value, roomNumbers: [], discount: "", rateNote: "" }))}
                      className="accent-[color:var(--emphasis)] w-5 h-5"
                    />
                    <span className="text-xl font-medium">{rt.room_type_name}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-bold text-[color:var(--emphasis)]">
                      {fmtCurrency(rt.base_rate, rt.currency_symbol)} / night
                    </span>
                    <span className="block text-lg text-[color:var(--text-color)]/68">
                      {rt.available_rooms} available
                    </span>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        {form.roomTypeId && bothDates && (
          <div className="flex flex-col gap-2">
            <label className={field.label}>
              Room Number{Number(form.roomsBooked) > 1 ? "s" : ""} <span className="text-red-500">*</span>
            <Tip id="checkIns.future.roomNumbers" /></label>
            <p className="text-lg text-[color:var(--text-color)]/68">
              Free across these dates. Reassign any time before the guest arrives.
            </p>
            {roomOptions.length === 0 ? (
              <p className="text-xl text-red-600">No free rooms of this type across those dates.</p>
            ) : (
              <div className="flex gap-4 flex-wrap">
                {slots.map((value, index) => (
                  <Select
                    key={index}
                    value={value}
                    onChange={(e) => setSlot(index, e.target.value)}
                    className={`${field.select} min-w-40`}
                  >
                    <option value="">-- Room {index + 1} --</option>
                    {roomOptions
                      .filter((r) => r.room_number === value || !chosenRooms.includes(r.room_number))
                      .map((r) => (
                        <option key={r.id} value={r.room_number}>{r.room_number}</option>
                      ))}
                  </Select>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Room rate after any discount, with the stay total - as on the
            Walk-In tab, so the desk sees what this booking will bill. */}
        {form.roomTypeId && bothDates && selectedRoomType && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label className={field.label}>Discount ({futureDiscountMode === "percentage" ? "%" : "₦/night"})<Tip id="checkIns.future.discount" /></label>
              <div className="flex items-center gap-3 flex-wrap">
                <Select
                  value={futureDiscountMode}
                  onChange={(e) => setForm((p) => ({ ...p, discountMode: e.target.value }))}
                  className={`${field.select} w-auto`}
                >
                  <option value="fixed">Fixed (₦/night)</option>
                  <option value="percentage">Percentage (%)</option>
                </Select>
                <MoneyInput
                  allowDecimal
                  grouped={futureDiscountMode !== "percentage"}
                  value={form.discount}
                  onChange={(discount) => setForm((p) => ({ ...p, discount }))}
                  className={`${field.input} max-w-xs`}
                />
              </div>
              {/* The same warning the Walk-In tab shows: a discount typed here
                  wins, so the code gives no discount. It still earns commission. */}
              {futureCodeDiscount > 0 && (
                <p className="text-lg text-green-700">{fmtCurrency(futureCodeDiscount)} a night off the room is in the total above.</p>
              )}
              {Number(form.discount || 0) > 0 && codeDiscountPerNight(futureCode, futureBaseRate) > 0 && (
                <p className="text-lg text-amber-800">The discount typed above wins, so the code gives no discount; it still earns the affiliate their commission.</p>
              )}
              {futureDiscountProblem && <p className="text-lg text-red-600">{futureDiscountProblem}</p>}
            </div>
            <p className="text-xl text-[color:var(--text-color)]/76">
              {futureNights} night{futureNights > 1 ? "s" : ""}
              {futureRooms > 1 ? ` × ${futureRooms} rooms` : ""}
              {" × "}{fmtCurrency(futurePerNight)}
              {futureBreakfastRate > 0 && (
                <span className="text-lg text-[color:var(--text-color)]/60">(incl. {fmtCurrency(futureBreakfastRate)} breakfast)</span>
              )}
              {" = "}
              <strong className="text-[color:var(--black)]">{fmtCurrency(futureTotal)}</strong>
              {futureBelowPrice && (
                <span className="text-lg text-[color:var(--text-color)]/60"> — was {fmtCurrency(futurePriceTotal)} at the room&apos;s price</span>
              )}
            </p>
            {futureBelowPrice && (
              <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
                <p className="text-xl text-amber-900">
                  This rate is below the room&apos;s price: {fmtCurrency(futurePerNight)} a night against {fmtCurrency(futurePricePerNight)}
                  {" "}- {fmtCurrency(futurePriceTotal - futureTotal)} less for the stay. Say why before creating the reservation; the reason is kept
                  with the booking and shown to the accountant.
                </p>
                <div className="flex flex-col gap-2">
                  <label htmlFor="future-rate-note" className={field.label}>Reason for the Lower Rate *<Tip id="checkIns.future.rateNote" /></label>
                  <AutoGrowTextarea
                    id="future-rate-note"
                    maxLength={500}
                    placeholder="e.g. returning guest, rate agreed by the manager"
                    value={form.rateNote || ""}
                    onChange={(e) => setForm((p) => ({ ...p, rateNote: e.target.value }))}
                    className={field.textarea}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <OtaNightsFields
          value={futureOta}
          onChange={setFutureOta}
          minDate={form.checkIn}
          maxDate={form.checkOut}
        />

        {/* An agent's referral code (backend phase-110): the developer's only, for now. */}
        {canUseReferralCodes() && (
          <div className="max-w-xl">
            <ReferralCodeField
              id="future-referral-code"
              tip="checkIns.future.referralCode"
              value={form.affiliateCode || ""}
              onChange={(v) => setForm((p) => ({ ...p, affiliateCode: v }))}
              onResult={setFutureCode}
            />
          </div>
        )}

        {/* Paid in advance (owner, 2026-12-04: "Sometimes they want to pay in advance"). */}
        {takesAdvance && (
          <div className="flex flex-col gap-3">
            <span className={field.label}>Paid in Advance<Tip id="checkIns.future.advance" /></span>
            {advance.length === 0 ? (
              <button type="button" onClick={() => setForm((p) => ({ ...p, advance: [{ amount: "", payment_method: "" }] }))} className={`${btn.secondary} self-start`}>
                Add Advance Payment
              </button>
            ) : (
              <>
                <PaymentSplitRows splits={advance} setSplits={(splits) => setForm((p) => ({ ...p, advance: splits }))} />
                <div className="flex flex-wrap items-end gap-4">
                  <div className="flex flex-col gap-2 flex-1 min-w-48 max-w-xl">
                    <label htmlFor="future-advance-receipt" className={field.label}>Receipt Number<Tip id="reservations.receiptNumber" /></label>
                    <input id="future-advance-receipt" type="text" placeholder="e.g. from the receipt book" value={form.advanceReceipt || ""} className={field.input}
                      onChange={(e) => setForm((p) => ({ ...p, advanceReceipt: e.target.value }))} />
                  </div>
                  <button type="button" onClick={() => setForm((p) => ({ ...p, advance: [], advanceReceipt: "" }))} className={btn.secondary}>
                    Remove Advance Payment
                  </button>
                </div>
                {advanceTotal(advance) > 0 && <p className="text-xl font-semibold text-(--black)">Total paid now: {fmtCurrency(advanceTotal(advance))}</p>}
              </>
            )}
          </div>
        )}

        <button type="submit" disabled={!canSubmit} className={`${btn.primary} self-start px-12! py-4!`}>
          {submitting ? "Creating..." : "Create Reservation"}
        </button>
        {!canSubmit && !submitting && submitBlockReason && (
          <p className="text-lg text-[color:var(--text-color)]/68 -mt-2">{submitBlockReason}</p>
        )}
      </form>
      {confirmDialog}
      {advanceReceipt && <ReceiptModal kind="deposit" ids={advanceReceipt} onClose={() => setAdvanceReceipt(null)} />}
    </div>
  );
}
