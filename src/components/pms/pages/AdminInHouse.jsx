"use client";
"use no memo";

// Carried over from the branch PMS's admin_pages/AdminInHouse.jsx (2026-09-28).
import { useDraft } from "@/lib/pms/drafts";
import useConfirm from "@/components/pms/useConfirm";
import OwedOnTags from "@/components/pms/OwedOnTags";
import Toast from "@/components/pms/Toast";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams, useNavigate } from "@/lib/pms/router";
import { IoClose, IoHomeOutline } from "react-icons/io5";
import Modal from "@/components/pms/Modal";
import PageHeader from "@/components/pms/PageHeader";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import RoomAssignmentPicker from "@/components/pms/RoomAssignmentPicker";
import { NotCleanWarning, roomOptionText } from "@/components/pms/CleaningTag";
import ContactRow from "@/components/pms/ContactRow";
import { btn, field, filter, page, table } from "@/components/pms/ui";
import { fetchInHouse, fetchInHouseById } from "@/lib/pms/api/front-office-api";
import {
  checkOutReservation,
  checkOutRoom,
  extendRoom,
  emergencyCheckout,
  extendStay,
  assignRoom,
  addRoomToStay,
  changeRoomType,
  changeOneRoomType,
  fetchAvailableRoomNumbers,
  fetchRoomStatusList,
  fetchReservationNotes,
  addReservationNote,
  deleteReservationNote,
} from "@/lib/pms/api/reservations-pms-api";
import { fetchFolios } from "@/lib/pms/api/folios-api";
import { fetchRoomDetails } from "@/lib/pms/api/room-data";
import { useWebSocketContext } from "@/components/pms/live/PmsLive";
import { hasPassedNoonCutoff, addDaysISO, businessDateISO, adminTodayISO } from "@/lib/pms/dates";
import { addRoomNightRate, addRoomWindow } from "@/lib/pms/addRoomStay";
import RoomStatusTag from "@/components/pms/RoomStatusTag";
import CorrectRateDialog from "@/components/pms/CorrectRateDialog";

import DateInput from "@/components/pms/DateInput";
import { money, formatDate } from "@/lib/pms/format";
import GuestName from "@/components/pms/GuestName";
import { Tip } from "@/components/pms/Tip";
import FilterBar, { FilterField } from "@/components/pms/FilterBar";
import Select from "@/components/pms/Select";
import TableScroll from "@/components/pms/TableScroll";
const roomStatusKey = (roomTypeId, roomNumber) => `${roomTypeId}::${roomNumber}`;

const isOverdue = (checkOut) => checkOut && hasPassedNoonCutoff(checkOut);
// Early depends on the booked leaving date, not the noon cutover: at 10am
// on the booked departure date the guest is leaving normally. Noon only
// makes the stay overdue.
const isEarlyDeparture = (checkOut) => Boolean(checkOut) && String(checkOut).slice(0, 10) > adminTodayISO();

export default function AdminInHousePage() {
  // Every change asked twice (owner, 2026-12-02).
  const [confirm, confirmDialog] = useConfirm();
  const navigate = useNavigate();
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");

  const [selected, setSelected] = useState(null);
  // Which one is open is kept like a draft, so leaving the page and coming
  // back lands on it again (owner, 2026-12-02).
  const [keptStayId, setKeptStayId] = useDraft("dialog:in-house", null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [assigningRoom, setAssigningRoom] = useState(false);
  const [roomActionBusy, setRoomActionBusy] = useState(null);
  const [extendTarget, setExtendTarget] = useState(null);
  const [extendDate, setExtendDate] = useState("");
  const [roomActionError, setRoomActionError] = useState("");
  const [modalError, setModalError] = useState("");
  const [newCheckOutDate, setNewCheckOutDate] = useState("");
  const [folio, setFolio] = useState(null);
  const [folioLoading, setFolioLoading] = useState(false);
  const [roomStatusMap, setRoomStatusMap] = useState(new Map());
  const [reservationNotes, setReservationNotes] = useState([]);
  const [newNoteText, setNewNoteText] = useState("");
  const [addingNote, setAddingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [notesError, setNotesError] = useState("");
  const [roomTypeFilter, setRoomTypeFilter] = useDraft("filters:in-house:room-type", "all");
  const [showEarlyCheckoutConfirm, setShowEarlyCheckoutConfirm] = useState(false);
  const [earlyCheckoutError, setEarlyCheckoutError] = useState("");
  const [showRateCorrection, setShowRateCorrection] = useState(false);

  // A room added to a stay that is already checked in (owner, 2026-12-13):
  // it joins this bill instead of becoming a second booking with its own.
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [addRoomOptions, setAddRoomOptions] = useState(null);
  const [loadingAddRoomOptions, setLoadingAddRoomOptions] = useState(false);
  const [addRoomNumber, setAddRoomNumber] = useState("");
  const [addingRoom, setAddingRoom] = useState(false);
  const [addRoomError, setAddRoomError] = useState("");

  // One room of a multi-room stay moving to another room type (owner,
  // 2026-12-13): that room bills the new type's price from tonight; the other
  // rooms keep theirs.
  const [roomTypeForRoom, setRoomTypeForRoom] = useState(null);
  const [roomTypeForRoomId, setRoomTypeForRoomId] = useState("");
  const [roomTypeForRoomFree, setRoomTypeForRoomFree] = useState(null);
  const [roomTypeForRoomNumber, setRoomTypeForRoomNumber] = useState("");
  const [roomTypeForRoomLoading, setRoomTypeForRoomLoading] = useState(false);
  const [roomTypeForRoomSaving, setRoomTypeForRoomSaving] = useState(false);
  const [roomTypeForRoomError, setRoomTypeForRoomError] = useState("");

  // === Change Room Type ===
  const [roomTypeChoices, setRoomTypeChoices] = useState([]);
  const [loadingRoomTypeChoices, setLoadingRoomTypeChoices] = useState(false);
  const [selectedNewRoomTypeId, setSelectedNewRoomTypeId] = useState("");
  const [newTypeRoomOptions, setNewTypeRoomOptions] = useState(null);
  const [loadingNewTypeRoomOptions, setLoadingNewTypeRoomOptions] = useState(false);
  const [newTypeRoomSlots, setNewTypeRoomSlots] = useState([""]);
  const [changingRoomType, setChangingRoomType] = useState(false);
  const [roomTypeChangeError, setRoomTypeChangeError] = useState(null);

  const loadRoomStatus = useCallback(async () => {
    try {
      const data = await fetchRoomStatusList();
      const map = new Map();
      for (const rt of data.room_types || []) {
        for (const r of rt.rooms) {
          map.set(roomStatusKey(rt.room_type_id, r.room_number), r.display_status);
        }
      }
      setRoomStatusMap(map);
    } catch {
      // Non-critical — the tag just won't show if this fails.
    }
  }, []);

  useEffect(() => { loadRoomStatus(); }, [loadRoomStatus]);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const result = await fetchInHouse();
      setReservations(Array.isArray(result) ? result : []);
      setError(null);
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load in-house guest list.") + " Please refresh the page.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Re-fetch whenever the socket (re)connects (e.g. after a backend
  // restart), same pattern as AdminOverview.jsx/AdminRooms.jsx.
  const { isConnected } = useWebSocketContext();
  useEffect(() => {
    if (!isConnected) return;
    loadList();
    loadRoomStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  const openDetail = async (reservation) => {
    setKeptStayId(reservation.id);
    setDetailLoading(true);
    setFolio(null);
    setFolioLoading(true);
    setModalError("");
    try {
      const [full, folioResult] = await Promise.all([
        fetchInHouseById(reservation.id),
        fetchFolios({ reservation_id: reservation.id }).catch(() => null),
      ]);
      setSelected(full);
      setFolio((folioResult?.data && folioResult.data[0]) || null);
      setNewCheckOutDate("");
      setReservationNotes([]);
      setNewNoteText("");
      setNotesError("");
    } catch (err) {
      setError((err.response?.data?.message || "Failed to load guest detail.") + " Please refresh the page.");
    } finally {
      setDetailLoading(false);
      setFolioLoading(false);
    }
    try {
      const notes = await fetchReservationNotes(reservation.id);
      setReservationNotes(Array.isArray(notes) ? notes : []);
    } catch {
      setReservationNotes([]);
    }
  };

  // Lets other pages (Room Chart) deep-link straight to one guest's detail
  // view, e.g. /admin/in-house?reservation_id=123 — clicking an "active"
  // bar there routes here.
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
    setSelected(null);
    setKeptStayId(null);
    setFolio(null);
    setModalError("");
    setReservationNotes([]);
    setNewNoteText("");
    setNotesError("");
    setShowEarlyCheckoutConfirm(false);
    setEarlyCheckoutError("");
    setSelectedNewRoomTypeId("");
    setNewTypeRoomOptions(null);
    setNewTypeRoomSlots([""]);
    setRoomTypeChangeError(null);
    setShowRateCorrection(false);
    setShowAddRoom(false);
    setAddRoomOptions(null);
    setAddRoomNumber("");
    setAddRoomError("");
    setRoomTypeForRoom(null);
    setRoomTypeForRoomId("");
    setRoomTypeForRoomFree(null);
    setRoomTypeForRoomNumber("");
    setRoomTypeForRoomError("");
  };

  // A stay left open on the last visit opens again.
  useEffect(() => {
    if (keptStayId) queueMicrotask(() => openDetail({ id: keptStayId }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What is owed on any account (phase-103): room credit never hides an
  // unpaid F&B or laundry bill. The balance on an older folio.
  const folioDue = folio ? (folio.settles_by_account && folio.owing != null ? Number(folio.owing) : Number(folio.balance)) : 0;
  const balanceDue = folio && folioDue > 0;
  const stayNights = selected
    ? Math.max(1, Math.round((new Date(selected.check_out).getTime() - new Date(selected.check_in).getTime()) / 86400000))
    : 1;
  const nightlyRate = selected ? Number(selected.total_rate || 0) / stayNights / (Number(selected.rooms_booked) || 1) : 0;

  // After a correction the stay's total and the bill have both changed:
  // reopen the detail so the balance and the rate read the new figures.
  const handleRateCorrected = (result) => {
    setShowRateCorrection(false);
    setSuccessMessage(`Rate corrected for ${result.guest_name}: ${money(result.old_room_rate)} → ${money(result.new_room_rate)} a room a night.`);
    setTimeout(() => setSuccessMessage(""), 5000);
    if (selected) openDetail({ id: selected.id });
    loadList();
  };

  const handleCheckOut = async () => {
    if (!selected) return;
    if (!(await confirm({ question: `Check out ${selected.guest_name}?`, details: ["The room is freed and goes to housekeeping."], confirmLabel: "Yes, check out" }))) return;
    try {
      setProcessing(true);
      await checkOutReservation(selected.id);
      setSuccessMessage(`${selected.guest_name} checked out.`);
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadList();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to check out.");
    } finally {
      setProcessing(false);
    }
  };

  // A SEPARATE action from handleCheckOut above, decided by
  // isEarlyDeparture(check_out) (see the footer button below), never both at
  // once.
  // checkOutReservation's safety-net charge targets the BOOKED last night,
  // which an early departure never reaches — so early departures go through
  // emergencyCheckout, which corrects check_out to the night actually being
  // left on, rescales the rate, and bills that night. It no longer skips
  // billing: skipping was only safe after 6am, and left a pre-6am
  // departure's last night billed by nothing at all.
  const handleEarlyCheckout = async () => {
    if (!selected) return;
    try {
      setProcessing(true);
      setEarlyCheckoutError("");
      const reservationId = selected.id;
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
      setProcessing(false);
    }
  };

  // Extending moves check-out later; the server refuses anything else.
  const extendMin = selected?.check_out ? addDaysISO(String(selected.check_out).slice(0, 10), 1) : "";
  const extendProblem = selected && newCheckOutDate && newCheckOutDate < extendMin
    ? `The new check-out has to be after the current one, ${formatDate(selected.check_out)}.`
    : "";

  const handleExtendStay = async () => {
    if (!selected || !newCheckOutDate || extendProblem) return;
    if (!(await confirm({ question: "Extend this stay?", details: ["The new nights are billed at the stay's own rate."], confirmLabel: "Yes, extend the stay" }))) return;
    try {
      setProcessing(true);
      await extendStay(selected.id, newCheckOutDate);
      setSuccessMessage("Stay extended.");
      setTimeout(() => setSuccessMessage(""), 5000);
      closeDetail();
      loadList();
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to extend stay.");
    } finally {
      setProcessing(false);
    }
  };

  const handleAddNote = async () => {
    if (!selected || !newNoteText.trim()) return;
    if (!(await confirm({ question: "Add this note to the stay?", confirmLabel: "Yes, add the note" }))) return;
    try {
      setAddingNote(true);
      setNotesError("");
      const note = await addReservationNote(selected.id, newNoteText.trim());
      setReservationNotes((prev) => [note, ...prev]);
      setNewNoteText("");
    } catch (err) {
      setNotesError(err.response?.data?.message || "Failed to add note.");
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    if (!selected) return;
    if (!(await confirm({ question: "Delete this note?", confirmLabel: "Yes, delete it", danger: true }))) return;
    try {
      setDeletingNoteId(noteId);
      setNotesError("");
      await deleteReservationNote(selected.id, noteId);
      setReservationNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err) {
      setNotesError(err.response?.data?.message || "Failed to delete note.");
    } finally {
      setDeletingNoteId(null);
    }
  };

  // One room of a multi-room stay leaves early or stays longer, while the
  // rest carry on (owner, 2026-12-07).
  const reloadSelected = async () => {
    const full = await fetchInHouseById(selected.id);
    setSelected(full);
    loadList();
  };

  const handleCheckOutRoom = async (assignment) => {
    if (!selected) return;
    const ok = await confirm({
      question: `Check Room ${assignment.room_number} out early?`,
      details: [
        "The nights this room gives up come off the bill.",
        "The other rooms stay as they are; any money already paid beyond the lower bill stays as credit.",
      ],
      confirmLabel: "Yes, check the room out",
    });
    if (!ok) return;
    try {
      setRoomActionBusy(assignment.id);
      await checkOutRoom(selected.id, assignment.id);
      await reloadSelected();
      setSuccessMessage(`Room ${assignment.room_number} checked out.`);
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to check the room out.");
    } finally {
      setRoomActionBusy(null);
    }
  };

  const openExtendRoom = (assignment) => {
    const current = assignment.stay_check_out || selected.check_out;
    setExtendTarget(assignment);
    setExtendDate(addDaysISO(current, 1));
    setRoomActionError("");
  };

  const handleExtendRoom = async () => {
    if (!selected || !extendTarget || !extendDate) return;
    try {
      setRoomActionBusy(extendTarget.id);
      setRoomActionError("");
      await extendRoom(selected.id, extendTarget.id, extendDate);
      await reloadSelected();
      setSuccessMessage(`Room ${extendTarget.room_number} extended to ${formatDate(extendDate)}.`);
      setTimeout(() => setSuccessMessage(""), 5000);
      setExtendTarget(null);
    } catch (err) {
      setRoomActionError(err.response?.data?.message || "Failed to extend the room.");
    } finally {
      setRoomActionBusy(null);
    }
  };

  // The extra room starts today and leaves with the stay, so only the rooms
  // free for that window are offered — the server checks the same window.
  // "Today" is the business date (6am to 6am, Lagos), the same day the server
  // stamps the new room's first night with: before 6am it is still yesterday's
  // hotel day, so the room is offered for that night too.
  const addRoomToday = businessDateISO();
  const { from: addRoomFrom, nights: addRoomNights } = addRoomWindow(selected, addRoomToday);
  // What the server will add a night for: the stay's own fixed per-room rate
  // when it has one, else the average the card shows above.
  const addRoomNightlyRate = addRoomNightRate(selected, nightlyRate);

  // --- One room changing type ---
  const roomTypeForRoomFrom = selected
    ? (businessDateISO() > String(selected.check_in || "").slice(0, 10)
      ? businessDateISO()
      : String(selected.check_in || "").slice(0, 10))
    : "";
  const roomTypeForRoomLeaves = roomTypeForRoom?.stay_check_out || selected?.check_out || "";
  const roomTypeForRoomNights = roomTypeForRoomLeaves
    ? Math.max(0, Math.round((new Date(roomTypeForRoomLeaves).getTime() - new Date(roomTypeForRoomFrom).getTime()) / 86400000))
    : 0;
  const roomTypeForRoomChoice = roomTypeChoices.find((rt) => String(rt.room_type_id) === String(roomTypeForRoomId));
  const roomTypeForRoomNightly = Number(roomTypeForRoomChoice?.base_rate || 0) +
    (selected?.without_breakfast ? 0 : Number(roomTypeForRoomChoice?.breakfast_rate || 0));

  const openChangeRoomTypeFor = (assignment) => {
    setRoomTypeForRoom(assignment);
    setRoomTypeForRoomId("");
    setRoomTypeForRoomFree(null);
    setRoomTypeForRoomNumber("");
    setRoomTypeForRoomError("");
  };

  const pickRoomTypeForRoom = async (value) => {
    setRoomTypeForRoomId(value);
    setRoomTypeForRoomNumber("");
    setRoomTypeForRoomFree(null);
    setRoomTypeForRoomError("");
    if (!value || !roomTypeForRoom) return;
    setRoomTypeForRoomLoading(true);
    try {
      const data = await fetchAvailableRoomNumbers({
        roomTypeId: Number(value),
        checkIn: roomTypeForRoomFrom,
        checkOut: roomTypeForRoomLeaves,
      });
      setRoomTypeForRoomFree(data);
    } catch {
      setRoomTypeForRoomFree({ available: [], unlabeled_rooms: 0, labeled_rooms: 0 });
    } finally {
      setRoomTypeForRoomLoading(false);
    }
  };

  const handleChangeRoomTypeForRoom = async () => {
    if (!selected || !roomTypeForRoom || !roomTypeForRoomId) return;
    const typeName = roomTypeForRoomChoice?.room_type_name || "the new room type";
    const target = roomTypeForRoomNumber || roomTypeForRoom.room_number;
    const ok = await confirm({
      question: `Move Room ${roomTypeForRoom.room_number} to ${typeName}${roomTypeForRoomNumber && roomTypeForRoomNumber !== roomTypeForRoom.room_number ? ` (Room ${target})` : ""}?`,
      details: [
        `It bills ${money(roomTypeForRoomNightly)} a night for the ${roomTypeForRoomNights} night${roomTypeForRoomNights === 1 ? "" : "s"} left.`,
        "Nights already billed keep their price, and the other rooms of this stay keep their own type and price.",
      ],
      confirmLabel: "Yes, change this room",
    });
    if (!ok) return;
    try {
      setRoomTypeForRoomSaving(true);
      setRoomTypeForRoomError("");
      await changeOneRoomType(selected.id, roomTypeForRoom.room_number, {
        new_room_type_id: Number(roomTypeForRoomId),
        ...(roomTypeForRoomNumber ? { room_number: roomTypeForRoomNumber } : {}),
      });
      setSuccessMessage(`Room ${target} is now ${typeName}.`);
      setRoomTypeForRoom(null);
      await reloadSelected();
    } catch (err) {
      setRoomTypeForRoomError(err.response?.data?.message || "Could not change this room's type. Please try again.");
    } finally {
      setRoomTypeForRoomSaving(false);
    }
  };

  const openAddRoom = async () => {
    if (!selected) return;
    setShowAddRoom(true);
    setAddRoomNumber("");
    setAddRoomError("");
    setLoadingAddRoomOptions(true);
    try {
      const data = await fetchAvailableRoomNumbers({
        roomTypeId: selected.room_type_id,
        checkIn: addRoomFrom,
        checkOut: selected.check_out,
      });
      setAddRoomOptions(data);
    } catch {
      setAddRoomOptions({ available: [], unlabeled_rooms: 0, labeled_rooms: 0 });
    } finally {
      setLoadingAddRoomOptions(false);
    }
  };

  const handleAddRoom = async () => {
    if (!selected || !addRoomNumber.trim()) return;
    const ok = await confirm({
      question: `Add Room ${addRoomNumber.trim()} to ${selected.guest_name}'s stay?`,
      details: [
        `It starts on ${formatDate(addRoomFrom)} and leaves with the stay.`,
        "Its nights go on this same bill, at this stay's own room rate.",
      ],
      confirmLabel: "Yes, add the room",
    });
    if (!ok) return;
    try {
      setAddingRoom(true);
      setAddRoomError("");
      await addRoomToStay(selected.id, addRoomNumber.trim());
      setShowAddRoom(false);
      await reloadSelected();
      setSuccessMessage(`Room ${addRoomNumber.trim()} added to the stay.`);
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setAddRoomError(err.response?.data?.message || "Failed to add the room.");
    } finally {
      setAddingRoom(false);
    }
  };

  const handleAssignRoom = async (roomNumbers) => {
    if (!selected) return;
    try {
      setAssigningRoom(true);
      await assignRoom(selected.id, roomNumbers);
      const full = await fetchInHouseById(selected.id);
      setSelected(full);
      loadList();
      setSuccessMessage("Room assignments saved.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setModalError(err.response?.data?.message || "Failed to assign room.");
    } finally {
      setAssigningRoom(false);
    }
  };

  // Every guest on this page is already checked in, so the window that
  // matters is always today through check_out — past nights are already
  // consumed and don't need the new type to have been available then
  // (mirrors the same window the backend re-validates against).
  const roomTypeChangeWindowStart = (reservation) => {
    if (!reservation) return null;
    const checkIn = new Date(reservation.check_in);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today > checkIn ? today : checkIn;
  };

  // Refetches whenever a different guest's detail is opened.
  useEffect(() => {
    if (!selected) {
      setRoomTypeChoices([]);
      return;
    }
    const windowStart = roomTypeChangeWindowStart(selected);
    setLoadingRoomTypeChoices(true);
    fetchRoomDetails(windowStart.toISOString().split("T")[0], selected.check_out)
      .then((data) => setRoomTypeChoices(data.room_types || []))
      .catch(() => setRoomTypeChoices([]))
      .finally(() => setLoadingRoomTypeChoices(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  // Refetches whenever staff picks a different new room type to switch to.
  useEffect(() => {
    if (!selected || !selectedNewRoomTypeId) {
      setNewTypeRoomOptions(null);
      return;
    }
    const windowStart = roomTypeChangeWindowStart(selected);
    setLoadingNewTypeRoomOptions(true);
    setNewTypeRoomSlots([""]);
    fetchAvailableRoomNumbers({
      roomTypeId: selectedNewRoomTypeId,
      checkIn: windowStart.toISOString().split("T")[0],
      checkOut: selected.check_out,
    })
      .then((data) => setNewTypeRoomOptions(data))
      .catch(() => setNewTypeRoomOptions({ available: [], unlabeled_rooms: 0, labeled_rooms: 0 }))
      .finally(() => setLoadingNewTypeRoomOptions(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNewRoomTypeId]);

  const handleChangeRoomType = async () => {
    if (!selected || !selectedNewRoomTypeId) return;
    if (!(await confirm({ question: "Move the guest to this room type?", details: ["The rest of the stay is priced at the new room type."], confirmLabel: "Yes, change the room type" }))) return;
    try {
      setChangingRoomType(true);
      setRoomTypeChangeError(null);
      const roomNumbers = newTypeRoomSlots.map((s) => s.trim()).filter(Boolean);
      await changeRoomType(selected.id, {
        new_room_type_id: Number(selectedNewRoomTypeId),
        room_numbers: roomNumbers,
      });
      const full = await fetchInHouseById(selected.id);
      setSelected(full);
      setSelectedNewRoomTypeId("");
      setNewTypeRoomOptions(null);
      setNewTypeRoomSlots([""]);
      loadList();
      setSuccessMessage("Room type changed.");
      setTimeout(() => setSuccessMessage(""), 5000);
    } catch (err) {
      setRoomTypeChangeError(err.response?.data?.message || "Failed to change room type.");
    } finally {
      setChangingRoomType(false);
    }
  };

  const roomTypeOptions = useMemo(() => {
    const seen = new Map();
    for (const r of reservations) {
      if (r.room_type?.id && !seen.has(r.room_type.id)) seen.set(r.room_type.id, r.room_type.name);
    }
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [reservations]);

  const filteredReservations = useMemo(() => {
    if (roomTypeFilter === "all") return reservations;
    return reservations.filter((r) => String(r.room_type?.id) === roomTypeFilter);
  }, [reservations, roomTypeFilter]);

  return (
    <>
      <Toast message={successMessage} onClose={() => setSuccessMessage("")} />

      <div data-component="AdminInHouse" className="flex flex-col items-start gap-[3rem]">
        <PageHeader icon={IoHomeOutline} tipId="inHouse.page" title="In-House Guests">
          <FilterBar>
            <FilterField label="Room Category" htmlFor="inhouse-room-type">
              <Select id="inhouse-room-type" value={roomTypeFilter} onChange={(e) => setRoomTypeFilter(e.target.value)} className={filter.select}>
                <option value="all">All Room Categories</option>
                {roomTypeOptions.map((rt) => (
                  <option key={rt.id} value={rt.id}>{rt.name}</option>
                ))}
              </Select>
            </FilterField>
          </FilterBar>
        </PageHeader>

        <div className={table.card}>
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Guest<Tip id="inHouse.guest" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Room(s)<Tip id="inHouse.rooms" /></th>
                  <th className={`${table.th} hidden md:table-cell`}>Checked In<Tip id="inHouse.checkedIn" /></th>
                  <th className={table.th}>Expected Check-Out<Tip id="inHouse.expectedCheckOut" /></th>
                  <th className={table.th}>Actions<Tip id="inHouse.actions" /></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="5" className="px-8 py-10 text-center text-xl"><LoadingSpinner /></td></tr>
                ) : error ? (
                  <tr><td colSpan="5" className="px-8 py-10 text-center text-red-600 text-xl">{error}</td></tr>
                ) : filteredReservations.length === 0 ? (
                  <tr><td colSpan="5" className="px-8 py-10 text-center text-xl text-[color:var(--text-color)]/68">
                    {reservations.length === 0 ? "No guests currently in-house." : "No guests in-house match this room category."}
                  </td></tr>
                ) : (
                  filteredReservations.map((r) => (
                    <tr key={r.id} className={table.row}>
                      <td className={`${table.td} ${table.stickyTd} align-top font-medium`}><GuestName name={r.guest_name} tags={r.guest_tags} /></td>
                      <td className={`${table.td} align-top hidden md:table-cell`}>
                        {(r.room_assignments || []).length === 0 ? (
                          "Unassigned"
                        ) : (
                          <div className="flex flex-col flex-wrap gap-1.5">
                            {r.room_assignments.map((ra) => (
                              <span key={ra.id} className="flex items-center gap-1.5 whitespace-nowrap">
                                {ra.room_number}
                                <RoomStatusTag status={roomStatusMap.get(roomStatusKey(ra.room_type_id, ra.room_number))} />
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className={`${table.td} align-top hidden md:table-cell`}>{formatDate(r.actual_check_in)}</td>
                      <td className={`${table.td} align-top`}>
                        <div className="flex items-center gap-3">
                          {formatDate(r.check_out)}
                          {isOverdue(r.check_out) && (
                            <span className="text-sm font-bold uppercase tracking-wide text-red-700 bg-red-100 px-2 py-1 rounded-full whitespace-nowrap">Overdue</span>
                          )}
                        </div>
                      </td>
                      <td className={`${table.td} align-top`}>
                        <div className={table.actions}>
                          <button onClick={() => openDetail(r)} className={btn.rowPrimary}>View</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>
      </div>

      {/* ==== In-house guest detail modal ==== */}
      {(selected || detailLoading) && (
        <Modal
          onClose={closeDetail}
          loading={detailLoading || !selected}
          title={selected ? <GuestName name={selected.guest_name} tags={selected.guest_tags} /> : ""}
          subtitle={selected ? `${selected.room_type?.name || "N/A"} · Checked in ${formatDate(selected.actual_check_in)}` : ""}
          badge={selected && isOverdue(selected.check_out) && (
            <span className="inline-block px-3 py-1 rounded-full text-lg font-bold leading-tight whitespace-nowrap bg-red-100 text-red-700">Overdue</span>
          )}
          size="md"
          footer={selected && (
            <>
              <button onClick={closeDetail} className={btn.secondary}>Close</button>
              <button
                onClick={() => navigate(`/pms/folios?reservation_id=${selected.id}`)}
                disabled={!folio}
                className={btn.secondary}
                title={!folio ? "No folio linked to this reservation yet" : undefined}
              >
                Go to Folio
              </button>
              {/* Whichever of these is offered depends on whether the booked
                  check-out is still in the future — not on the noon cutover.
                  At 10am on the departure date the normal Check Out is right;
                  Early Checkout is for a guest leaving before that date. */}
              {selected && !isEarlyDeparture(selected.check_out) ? (
                <button onClick={handleCheckOut} disabled={processing} className={btn.success}>
                  {processing ? "Processing..." : "Check Out"}
                </button>
              ) : (
                <button onClick={() => setShowEarlyCheckoutConfirm(true)} disabled={processing} className={btn.danger}>Early Checkout</button>
              )}
            </>
          )}
        >
          {detailLoading || !selected ? (
            <LoadingSpinner size="lg" />
          ) : (
            <>
              {modalError && (
                <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{modalError}</p>
              )}

              <div className="grid grid-cols-1 gap-4">
                <ContactRow type="email" value={selected.guest_email} />
                <ContactRow type="phone" value={selected.phone_number} />
                <DetailRow label="Checked In" tip="inHouse.detail.checkedIn" value={formatDate(selected.actual_check_in)} />
                <DetailRow label="Expected Check-Out" tip="inHouse.detail.expectedCheckOut" value={formatDate(selected.check_out)} />
              </div>

              {folioLoading ? (
                <div className="flex justify-center"><LoadingSpinner /></div>
              ) : folio ? (
                <div className={`flex justify-between items-center text-xl px-5 py-4 rounded-lg border ${balanceDue ? "bg-red-50 border-red-200 text-red-700" : "bg-green-50 border-green-200 text-green-700"}`}>
                  <span className="font-bold">Folio Balance<Tip id="inHouse.balance" /></span>
                  <span className="font-bold text-2xl text-right">
                    {money(balanceDue ? folioDue : folio.balance)}
                    {balanceDue && <span className="block mt-1"><OwedOnTags folio={folio} /></span>}
                  </span>
                </div>
              ) : (
                <p className="text-xl text-[color:var(--text-color)]/76">No folio found for this reservation.</p>
              )}
              {balanceDue && (
                <p className="text-xl text-orange-600 bg-orange-50 border border-orange-200 rounded-lg px-5 py-4">
                  ⚠ Outstanding balance — consider settling payment before checkout.
                </p>
              )}

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>The Rate<Tip id="inHouse.rate" /></h3>
                <p className="text-xl text-[color:var(--text-color)]/76">
                  {money(nightlyRate)} a room a night, {stayNights} night{stayNights === 1 ? "" : "s"},{" "}
                  {Number(selected.rooms_booked) || 1} room{Number(selected.rooms_booked) > 1 ? "s" : ""} — total{" "}
                  {money(selected.total_rate)}.
                  {selected.rate_note ? ` Below the price: “${selected.rate_note}”.` : ""}
                </p>
                <button type="button" onClick={() => setShowRateCorrection(true)} className={`${btn.secondary} self-start`}>
                  Correct the Rate
                </button>
              </section>

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>Notes<Tip id="inHouse.notes" /></h3>
                <p className="text-lg text-[color:var(--text-color)]/60 -mt-2">
                  Notes for this stay (e.g. "Arriving late") — shows up in the Manifest report's Notes section. Separate from Special Requests on the Bookings page.
                </p>
                {notesError && (
                  <p className="text-lg text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{notesError}</p>
                )}
                {reservationNotes.length === 0 ? (
                  <p className="text-xl text-[color:var(--text-color)]/76">No notes yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {reservationNotes.map((n) => (
                      <div key={n.id} className="flex justify-between items-center gap-4 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl">
                        <span className="break-words">{n.note}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(n.id)}
                          disabled={deletingNoteId === n.id}
                          className="p-1 text-[color:var(--text-color)]/50 hover:text-red-600 transition-colors cursor-pointer shrink-0"
                          aria-label="Delete note"
                        >
                          <IoClose size={20} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-3 items-center flex-wrap">
                  <input
                    type="text"
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddNote(); } }}
                    placeholder="e.g. Arriving late"
                    className={`${field.input} w-auto flex-1 min-w-[16rem]`}
                  />
                  <button
                    type="button"
                    onClick={handleAddNote}
                    disabled={addingNote || !newNoteText.trim()}
                    className={btn.secondary}
                  >
                    {addingNote ? "Adding..." : "+ Add Note"}
                  </button>
                </div>
              </section>

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>Room Assignments<Tip id="inHouse.roomAssignments" /></h3>
                <RoomAssignmentPicker
                  reservationId={selected.id}
                  roomTypeId={selected.room_type_id}
                  roomsBooked={selected.rooms_booked}
                  initialRoomNumbers={(selected.room_assignments || []).map((ra) => ra.room_number)}
                  onSave={handleAssignRoom}
                  saving={assigningRoom}
                  cleaningVerb="move the guest"
                  warnOnlyNew
                />
                <button type="button" onClick={openAddRoom} className={`${btn.rowSecondary} self-start`}>
                  + Add a Room to This Stay<Tip id="inHouse.addRoom" />
                </button>
              </section>

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>Each Room&apos;s Stay<Tip id="inHouse.roomStays" /></h3>
                <p className="text-lg text-[color:var(--text-color)]/68">
                  One bill for the whole stay. Each room can leave early or stay longer on its own; the other rooms carry on.
                </p>
                <div className="flex flex-col gap-2">
                  {(selected.room_assignments || []).map((assignment) => {
                    const leaves = assignment.stay_check_out || selected.check_out;
                    return (
                      <div
                        key={assignment.id}
                        className="flex flex-wrap items-center justify-between gap-3 bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl"
                      >
                        <span>
                          Room <strong>{assignment.room_number}</strong>
                          <span className="text-[color:var(--text-color)]/68"> · leaves {formatDate(leaves)}</span>
                        </span>
                        {(selected.room_assignments || []).length > 1 && (
                          <span className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleCheckOutRoom(assignment)}
                              disabled={roomActionBusy === assignment.id}
                              className={btn.rowSecondary}
                            >
                              Check out this room
                            </button>
                            <button
                              type="button"
                              onClick={() => openExtendRoom(assignment)}
                              disabled={roomActionBusy === assignment.id}
                              className={btn.rowSecondary}
                            >
                              Extend this room
                            </button>
                            <button
                              type="button"
                              onClick={() => openChangeRoomTypeFor(assignment)}
                              disabled={roomActionBusy === assignment.id}
                              className={btn.rowSecondary}
                            >
                              Change this room&apos;s type
                            </button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>Change Room Type<Tip id="inHouse.changeRoomType" /></h3>
                <p className="text-lg text-[color:var(--text-color)]/68">
                  Currently {selected.room_type?.name || "—"}. Switching moves the guest to a different room type — any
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
                      .filter((rt) => rt.room_type_id !== selected.room_type_id)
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
                                    {roomOptionText(r)}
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
                        <NotCleanWarning
                          verb="move the guest"
                          rooms={newTypeRoomSlots.map((n) => newTypeRoomOptions.available.find((r) => r.room_number === n.trim()))}
                        />
                        {(!selected.rooms_booked || newTypeRoomSlots.length < selected.rooms_booked) && (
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

              <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
                <h3 className={page.sectionTitle}>Extend Stay<Tip id="inHouse.extendStay" /></h3>
                <div className="flex gap-3 flex-nowrap items-center">
                  <DateInput
                    value={newCheckOutDate}
                    min={extendMin}
                    aria-label="New check-out date"
                    onChange={(e) => setNewCheckOutDate(e.target.value)}
                    className={field.input}
                  />
                  <button
                    onClick={handleExtendStay}
                    disabled={processing || !newCheckOutDate || Boolean(extendProblem)}
                    className={`${btn.primary} whitespace-nowrap`}
                  >
                    Extend
                  </button>
                </div>
                {extendProblem && <p className="text-lg text-red-600">{extendProblem}</p>}
                {balanceDue && (
                  <p className="text-lg text-[color:var(--text-color)]/68">
                    This folio has an outstanding balance — extending is still allowed, and the balance will grow with the added nights.
                  </p>
                )}
              </section>
            </>
          )}
        </Modal>
      )}

      {/* ==== Early Checkout Warning Modal ==== */}
      {showEarlyCheckoutConfirm && selected && (
        <Modal
          onClose={() => setShowEarlyCheckoutConfirm(false)}
          title={`Early Checkout — ${selected.guest_name || "Reservation"}?`}
          subtitle="Ends the stay tonight and re-prices it to the nights actually slept."
          size="sm"
          zIndex={1200}
          footer={
            <>
              <button onClick={() => setShowEarlyCheckoutConfirm(false)} disabled={processing} className={btn.secondary}>Back</button>
              <button onClick={handleEarlyCheckout} disabled={processing} className={btn.dangerSolid}>
                {processing ? "Processing..." : "Yes, Check Out Early"}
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
      {showRateCorrection && selected && (
        <CorrectRateDialog
          reservation={selected}
          onClose={() => setShowRateCorrection(false)}
          onDone={handleRateCorrected}
        />
      )}
      {roomTypeForRoom && selected && (
        <Modal
          onClose={() => setRoomTypeForRoom(null)}
          title={`Change Room ${roomTypeForRoom.room_number}'s type`}
          subtitle="Only this room changes. The rest of the stay keeps its rooms and prices."
          size="sm"
          zIndex={1200}
        >
          <div className="flex flex-col gap-4">
            {roomTypeForRoomNights <= 0 ? (
              <p className="text-lg text-red-600">
                This room is due out today, so its type cannot change. Extend this room first.
              </p>
            ) : (
              <>
                <p className="text-xl">
                  Room {roomTypeForRoom.room_number} has {roomTypeForRoomNights} night{roomTypeForRoomNights === 1 ? "" : "s"} left. Nights
                  already billed keep their price.
                </p>
                <div className="flex flex-col gap-2">
                  <label className={field.label}>New room type</label>
                  <Select
                    value={roomTypeForRoomId}
                    onChange={(e) => pickRoomTypeForRoom(e.target.value)}
                    className={field.select}
                  >
                    <option value="">-- Select a room type --</option>
                    {roomTypeChoices
                      .filter((rt) => rt.room_type_id !== roomTypeForRoom.room_type_id)
                      .map((rt) => (
                        <option key={rt.room_type_id} value={rt.room_type_id}>
                          {rt.room_type_name} — {rt.available_rooms} available
                        </option>
                      ))}
                  </Select>
                </div>
                {roomTypeForRoomId && (
                  roomTypeForRoomLoading ? (
                    <LoadingSpinner />
                  ) : roomTypeForRoomFree && roomTypeForRoomFree.labeled_rooms > 0 && roomTypeForRoomFree.available.length === 0 ? (
                    <p className="text-lg text-red-600">No room of this type is free for the rest of this room&apos;s stay.</p>
                  ) : roomTypeForRoomFree && roomTypeForRoomFree.labeled_rooms > 0 ? (
                    <div className="flex flex-col gap-2">
                      <label className={field.label}>Room number</label>
                      <Select
                        value={roomTypeForRoomNumber}
                        onChange={(e) => setRoomTypeForRoomNumber(e.target.value)}
                        className={field.select}
                      >
                        <option value="">-- Select a room --</option>
                        {roomTypeForRoomFree.available.map((r) => (
                          <option key={r.id} value={r.room_number}>
                            {roomOptionText(r)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null
                )}
                {roomTypeForRoomNightly > 0 && (
                  <p className="text-lg text-[color:var(--text-color)]/68">
                    {money(roomTypeForRoomNightly)} a room a night from tonight — {money(roomTypeForRoomNightly * roomTypeForRoomNights)} for
                    this room&apos;s remaining nights.
                  </p>
                )}
                {roomTypeForRoomError && (
                  <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{roomTypeForRoomError}</p>
                )}
                <button
                  type="button"
                  onClick={handleChangeRoomTypeForRoom}
                  disabled={
                    roomTypeForRoomSaving ||
                    !roomTypeForRoomId ||
                    (roomTypeForRoomFree?.labeled_rooms > 0 && !roomTypeForRoomNumber)
                  }
                  className={`${btn.primary} self-start`}
                >
                  {roomTypeForRoomSaving ? "Changing..." : "Change this room's type"}
                </button>
              </>
            )}
          </div>
        </Modal>
      )}

      {showAddRoom && selected && (
        <Modal
          onClose={() => setShowAddRoom(false)}
          title="Add a room to this stay"
          subtitle="It joins this one bill — no second booking, no second folio."
          size="sm"
          zIndex={1200}
        >
          <div className="flex flex-col gap-4">
            <p className="text-xl">
              {selected.guest_name} keeps one bill. The room runs from {formatDate(addRoomFrom)} to {formatDate(selected.check_out)}
              {addRoomNights > 0 ? ` — ${addRoomNights} night${addRoomNights === 1 ? "" : "s"} at ${money(addRoomNightlyRate)} a room a night.` : "."}
            </p>
            {loadingAddRoomOptions ? (
              <LoadingSpinner />
            ) : addRoomOptions && addRoomOptions.labeled_rooms > 0 && addRoomOptions.available.length === 0 ? (
              <p className="text-lg text-red-600">No room of this type is free for the rest of this stay.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <label className={field.label}>Room</label>
                {addRoomOptions && addRoomOptions.labeled_rooms > 0 ? (
                  <Select value={addRoomNumber} onChange={(e) => setAddRoomNumber(e.target.value)} className={field.select}>
                    <option value="">-- Select a room --</option>
                    {addRoomOptions.available.map((r) => (
                      <option key={r.id} value={r.room_number}>
                        {roomOptionText(r)}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <input
                    type="text"
                    placeholder="Room number"
                    value={addRoomNumber}
                    onChange={(e) => setAddRoomNumber(e.target.value)}
                    className={field.input}
                  />
                )}
                <NotCleanWarning
                  verb="move the guest"
                  rooms={[addRoomOptions?.available?.find((r) => r.room_number === addRoomNumber.trim())]}
                />
              </div>
            )}
            {addRoomError && (
              <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{addRoomError}</p>
            )}
            <button
              type="button"
              onClick={handleAddRoom}
              disabled={addingRoom || !addRoomNumber.trim() || addRoomNights <= 0}
              className={`${btn.primary} self-start`}
            >
              {addingRoom ? "Adding..." : "Add the room"}
            </button>
            {addRoomNights <= 0 && (
              <p className="text-lg text-[color:var(--text-color)]/68">
                This stay is due out today, so it has no nights left to add a room for. Extend the stay first.
              </p>
            )}
          </div>
        </Modal>
      )}
      {extendTarget && selected && (
        <Modal
          onClose={() => setExtendTarget(null)}
          title={`Extend Room ${extendTarget.room_number}`}
          size="sm"
        >
          <div className="flex flex-col gap-4">
            <p className="text-xl">
              The room stays on the same bill. Its extra nights are added at the stay&apos;s own per-room rate; the other
              rooms are not re-priced.
            </p>
            <div className="flex flex-col gap-2">
              <label className={field.label}>New leaving date</label>
              <DateInput
                value={extendDate}
                min={addDaysISO(extendTarget.stay_check_out || selected.check_out, 1)}
                onChange={(e) => setExtendDate(e.target.value)}
              />
            </div>
            {roomActionError && (
              <p className="text-red-600 text-xl bg-red-50 border border-red-200 rounded-lg px-4 py-3">{roomActionError}</p>
            )}
            <button
              type="button"
              onClick={handleExtendRoom}
              disabled={Boolean(roomActionBusy) || !extendDate}
              className={`${btn.primary} self-start`}
            >
              {roomActionBusy ? "Extending..." : "Extend the room"}
            </button>
          </div>
        </Modal>
      )}
      {confirmDialog}
    </>
  );
}

function DetailRow({ label, value, tip }) {
  return (
    <div className="bg-[color:var(--text-color)]/3 rounded-lg px-5 py-3 text-xl w-full">
      <span className="block font-semibold text-[color:var(--text-color)]/68 uppercase tracking-wide text-lg">{label}{tip && <Tip id={tip} />}</span>
      <span className="block font-medium break-words">{value}</span>
    </div>
  );
}
