"use client";

import { useState } from "react";
import Modal from "./Modal";
import { btn, field, table } from "./ui";
import { Tip } from "./Tip";
import { money } from "@/lib/pms/format";
import { usePmsSession } from "./PmsSessionContext";
import MoneyInput, { formatMoneyInput } from "./MoneyInput";
import { previewRateCorrection, correctRate } from "@/lib/pms/api/reservations-pms-api";

// "Correct the Rate" - an in-house stay was keyed at the wrong room rate and
// a manager puts it right (owner, 2026-12-06; plan in the backend's
// docs/RATE-CORRECTION-PLAN.md). The posted nights are re-priced in place, so
// room revenue and the Manifest read the right figure; nights still to come
// bill at the new rate. A receptionist may do it only with a manager's
// approval, which the server checks against an active manager of this hotel.
const message = (err, fallback) => err?.response?.data?.message || fallback;

const stayNights = (reservation) =>
  Math.max(1, Math.round((new Date(reservation.check_out).getTime() - new Date(reservation.check_in).getTime()) / 86400000));

export default function CorrectRateDialog({ reservation, onClose, onDone }) {
  const session = usePmsSession();
  const needsApproval = !["manager", "developer"].includes(session?.role);
  const nights = stayNights(reservation);
  const rooms = Math.max(1, Number(reservation.rooms_booked) || 1);
  const nowPerNight = Number(reservation.total_rate || 0) / nights / rooms;

  // What this stay pays for breakfast now. The room type's price unless the
  // stay has its own (backend phase-117); a room-only stay has none.
  const roomTypeBreakfast = Number(reservation.room_type?.breakfast_rate || 0);
  const currentBreakfast = reservation.without_breakfast
    ? 0
    : Number(reservation.breakfast_rate_override ?? roomTypeBreakfast) || 0;
  const hasBreakfast = !reservation.without_breakfast && currentBreakfast > 0;
  // The room's own price tonight, for the field's placeholder.
  const roomOnlyTonight = Math.max(nowPerNight - (hasBreakfast ? currentBreakfast : 0), 0);

  const [newRate, setNewRate] = useState("");
  const [newBreakfast, setNewBreakfast] = useState(hasBreakfast ? String(currentBreakfast) : "");
  const [reason, setReason] = useState("");
  const [managerApproved, setManagerApproved] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  // A new price makes the old preview wrong; the reason and approval don't
  // change the figures.
  const changeRate = (value) => {
    setNewRate(value);
    setPreview(null);
  };
  const changeBreakfast = (value) => {
    setNewBreakfast(value);
    setPreview(null);
  };

  const rate = Number(newRate);
  const ready = newRate !== "" && Number.isFinite(rate) && rate >= 0 && reason.trim().length >= 3;
  const breakfastForServer = hasBreakfast && newBreakfast !== "" ? Number(newBreakfast) : undefined;

  const runPreview = async () => {
    setError("");
    setPreviewing(true);
    try {
      setPreview(await previewRateCorrection(reservation.id, rate, breakfastForServer));
    } catch (err) {
      setPreview(null);
      setError(message(err, "Could not work out the new bill."));
    } finally {
      setPreviewing(false);
    }
  };

  const apply = async () => {
    setError("");
    setApplying(true);
    try {
      const result = await correctRate(reservation.id, {
        new_room_rate: rate,
        ...(breakfastForServer !== undefined ? { new_breakfast_rate: breakfastForServer } : {}),
        reason: reason.trim(),
        ...(needsApproval ? { manager_approved: true } : {}),
      });
      onDone(result);
    } catch (err) {
      setPreview(null);
      setError(message(err, "The rate could not be corrected."));
    } finally {
      setApplying(false);
    }
  };

  const footer = preview ? (
    <>
      <button type="button" onClick={() => setPreview(null)} disabled={applying} className={btn.secondary}>
        Back
      </button>
      <button type="button" onClick={apply} disabled={applying || (needsApproval && !managerApproved)} className={btn.primary}>
        {applying ? "Correcting..." : "Yes, correct the rate"}
      </button>
    </>
  ) : (
    <>
      <button type="button" onClick={onClose} disabled={previewing} className={btn.secondary}>
        Cancel
      </button>
      <button
        type="button"
        onClick={runPreview}
        disabled={previewing || !ready}
        className={btn.primary}
      >
        {previewing ? "Working it out..." : "Preview"}
      </button>
    </>
  );

  return (
    <Modal
      onClose={onClose}
      title={`Correct the Rate — ${reservation.guest_name || "this stay"}`}
      subtitle={`${nights} night${nights > 1 ? "s" : ""}, ${rooms} room${rooms > 1 ? "s" : ""}. Re-prices the nights already posted; nights still to come bill at the new rate.`}
      size="md"
      zIndex={1200}
      footer={footer}
    >
      <div className="flex flex-col gap-5">
        {error && <p className={field.error}>{error}</p>}

        <div className="flex flex-wrap gap-x-10 gap-y-2 text-xl">
          <span>
            Now: <strong>{money(nowPerNight)}</strong> a room a night ({hasBreakfast ? "room and breakfast" : "room only"}), total{" "}
            <strong>{money(reservation.total_rate)}</strong>.
          </span>
        </div>

        <label className="flex flex-col gap-2">
          <span className={field.label}>
            New room rate a night (room only)<Tip id="inHouse.rate.newRate" />
          </span>
          <MoneyInput
            value={newRate}
            onChange={changeRate}
            placeholder={formatMoneyInput(String(Math.round(roomOnlyTonight)))}
            className={`${field.input} max-w-xs`}
            aria-label="New room rate a night"
          />
          <span className={field.hint}>
            The room only. Breakfast is added as this stay has it, so the new total is this plus the breakfast price, per room, per
            night.
          </span>
        </label>

        {hasBreakfast && (
          <label className="flex flex-col gap-2">
            <span className={field.label}>
              Breakfast price a room a night<Tip id="inHouse.rate.breakfast" />
            </span>
            <MoneyInput
              value={newBreakfast}
              onChange={changeBreakfast}
              className={`${field.input} max-w-xs`}
              aria-label="Breakfast price a room a night"
            />
            <span className={field.hint}>
              What this stay pays for breakfast, a room a night, for every night. The room type&apos;s price for other bookings stays as
              it is; leave it here to keep the current price.
            </span>
          </label>
        )}

        <label className="flex flex-col gap-2">
          <span className={field.label}>
            Why the rate changes<Tip id="inHouse.rate.reason" />
          </span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. Keyed without breakfast at check-in"
            className={field.textarea}
          />
          <span className={field.hint}>Required. It appears word for word in the Audit Trail.</span>
        </label>

        {needsApproval && (
          <label className="flex items-start gap-3 text-xl bg-[color:var(--text-color)]/5 border border-(--accent-2) rounded-xl px-5 py-4 cursor-pointer">
            <input
              type="checkbox"
              checked={managerApproved}
              onChange={(e) => setManagerApproved(e.target.checked)}
              className="mt-1 size-5 accent-[var(--emphasis)] cursor-pointer"
              aria-label="Manager has approved"
            />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-(--black)">
                Manager has approved<Tip id="inHouse.rate.approval" />
              </span>
              <span className={field.hint}>
                A receptionist needs a manager's approval. Tick this once they have agreed to the new rate; it is recorded with the
                change.
              </span>
            </span>
          </label>
        )}

        {preview && (
          <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-5">
            <h3 className="text-2xl font-bold">What this does</h3>
            <p className="text-xl">
              Room {money(preview.old_room_rate)} → <strong>{money(preview.new_room_rate)}</strong> a room a night.
              {preview.breakfast_changed && (
                <>
                  {" "}Breakfast {money(preview.old_breakfast_rate)} → <strong>{money(preview.new_breakfast_rate)}</strong> a room a
                  night.
                </>
              )}{" "}
              The stay&apos;s total goes from {money(preview.old_total_rate)} to{" "}
              <strong>{money(preview.new_total_rate)}</strong>.
            </p>

            {preview.posted.length > 0 ? (
              <div className={`${table.card} ${table.scroll}`}>
                <table className={table.el}>
                  <thead>
                    <tr className={table.headRow}>
                      <th className={table.th}>Line</th>
                      <th className={table.th}>Night</th>
                      <th className={table.th}>Posted</th>
                      <th className={table.th}>New</th>
                      <th className={table.th}>Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.posted.map((line) => (
                      <tr key={`${line.kind}-${line.date || line.label}`}>
                        <td className={table.td}>{line.kind === "breakfast" ? "Breakfast" : "Room"}</td>
                        <td className={table.td}>{line.label || "—"}</td>
                        <td className={table.td}>{money(line.old_amount)}</td>
                        <td className={table.td}>{money(line.new_amount)}</td>
                        <td className={`${table.td} font-bold ${line.difference < 0 ? "text-green-700" : line.difference > 0 ? "text-red-600" : ""}`}>
                          {line.difference > 0 ? "+" : ""}
                          {money(line.difference)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={field.hint}>No night has been posted yet, so only the nights still to come change.</p>
            )}

            <div className="grid grid-cols-2 gap-3 text-xl max-sm:grid-cols-1">
              <p className="bg-[color:var(--text-color)]/5 rounded-lg px-4 py-3">
                Balance now: <strong>{money(preview.balance_before)}</strong>
              </p>
              <p className="bg-[color:var(--text-color)]/5 rounded-lg px-4 py-3">
                Balance after: <strong>{money(preview.balance_after)}</strong>
              </p>
            </div>

            {preview.credit > 0 && (
              <p className={field.success}>
                {money(preview.credit)} has already been paid beyond the new bill. It stays on the guest&apos;s account as credit on
                file, refundable like any other.
              </p>
            )}

            <p className={field.hint}>
              A night whose books are already signed off can&apos;t be re-priced; the server refuses it, so a signed report never
              disagrees with the live one.
            </p>
          </section>
        )}
      </div>
    </Modal>
  );
}
