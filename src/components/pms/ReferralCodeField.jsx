"use client";

import { useEffect, useRef, useState } from "react";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import { Tip } from "@/components/pms/Tip";
import { btn, field } from "@/components/pms/ui";
import { AFFILIATE_DESK_ROLES, roleMayUse } from "@/components/pms/pmsNavItems";
import { getStoredStaffRole } from "@/lib/pms/auth";
import { checkReferralCode, setReservationReferralCode } from "@/lib/pms/api/affiliates-api";

/** Whether this session sees the desk's Referral Code field (backend phase-110; the developer only, for now). */
export const canUseReferralCodes = () => roleMayUse(getStoredStaffRole(), AFFILIATE_DESK_ROLES);

/**
 * The discount a checked code takes off one room-night, in whole naira -
 * the server's own sum (affiliate.rules discountPerRoomNight): a percent of
 * the room price, never breakfast, capped a night.
 */
export function codeDiscountPerNight(result, roomRate) {
  const pct = Number(result?.discount_percent) || 0;
  const rate = Number(roomRate) || 0;
  if (!result?.valid || !(pct > 0) || !(rate > 0)) return 0;
  let value = (rate * pct) / 100;
  if (Number(result.discount_cap) > 0) value = Math.min(value, Number(result.discount_cap));
  return Math.max(0, Math.min(Math.round(value), Math.round(rate)));
}

// A booking's referral code at the desk (an agent phoning in a booking; owner,
// 2026-12-02). Checked with the server when the receptionist leaves the box:
// it says what the code takes off, or that it isn't valid here. onResult gets
// the check (null while empty or not yet checked).
export default function ReferralCodeField({ id = "referral-code", value, onChange, onResult, tip = "checkIns.referralCode" }) {
  const [state, setState] = useState(null);
  // A code the form came back with (a kept draft) is checked once on opening,
  // so its discount shows before anyone touches the box.
  const initial = useRef(value);
  const reported = useRef(onResult);
  useEffect(() => {
    const code = String(initial.current || "").trim();
    if (!code) return undefined;
    let cancelled = false;
    checkReferralCode(code)
      .then((result) => {
        if (cancelled) return;
        setState(result);
        reported.current?.(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const check = async () => {
    const code = String(value || "").trim();
    if (!code) {
      setState(null);
      onResult?.(null);
      return;
    }
    setState({ checking: true });
    try {
      const result = await checkReferralCode(code);
      setState(result);
      onResult?.(result);
    } catch (err) {
      const result = { valid: false, message: err?.message || "The code could not be checked. Try again." };
      setState(result);
      onResult?.(result);
    }
  };

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <label htmlFor={id} className={field.label}>
        Referral Code (optional)
        <Tip id={tip} />
      </label>
      <input
        id={id}
        value={value}
        maxLength={20}
        onChange={(e) => {
          onChange(e.target.value.toUpperCase());
          if (state) {
            setState(null);
            onResult?.(null);
          }
        }}
        onBlur={check}
        className={`${field.input} uppercase`}
        placeholder="e.g. TOMI10"
        autoComplete="off"
      />
      {state?.checking && <LoadingSpinner size="sm" />}
      {state && !state.checking && (
        <p className={`text-lg ${state.valid ? "text-green-700" : "text-red-600"}`} role="status">
          {state.message}
        </p>
      )}
    </div>
  );
}

// Adds, changes or takes off a booking's referral code (Edit Booking). Until
// check-in whoever edits bookings may; after check-in only the manager, with
// a reason (the server checks both). It changes who earns the commission
// only: the rate stays as it is.
export function ReferralCodeDialog({ reservation, onClose, onSaved, zIndex }) {
  const current = reservation.affiliate_code || "";
  const checkedIn = Boolean(reservation.actual_check_in);
  const [code, setCode] = useState(current);
  const [result, setResult] = useState(null);
  const [reason, setReason] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const next = code.trim().toUpperCase();

  const review = (e) => {
    e.preventDefault();
    let problem = null;
    if (next === current) problem = next ? `${next} is already on this booking.` : "Type a code, or close this.";
    else if (next && result && !result.valid) problem = result.message;
    else if (checkedIn && reason.trim().length < 3) problem = "Say why the referral code is changing after check-in.";
    setError(problem);
    if (!problem) setStep("confirm");
  };

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      await setReservationReferralCode(reservation.id, next || null, checkedIn ? reason.trim() : undefined);
      onSaved(next ? `Referral code ${next} is on the booking.` : "The referral code is off the booking.");
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "The referral code could not be changed.");
      setBusy(false);
    }
  };

  return (
    <Modal title="Referral Code" onClose={busy ? undefined : onClose} size="sm" zIndex={zIndex}>
      {step === "confirm" ? (
        <ConfirmPanel
          question={next ? (current ? `Change the referral code from ${current} to ${next}?` : `Add the referral code ${next}?`) : `Take the referral code ${current} off?`}
          details={[
            `${reservation.guest_name}, booking ref ${reservation.booking_reference}.`,
            next ? "The affiliate with this code earns the commission when the stay is checked out." : "No affiliate earns a commission on this stay.",
            "The rate stays as it is. Change it on the booking if it should.",
            ...(checkedIn ? [`Reason: ${reason.trim()}`] : []),
          ]}
          confirmLabel="Yes, save"
          busyLabel="Saving..."
          busy={busy}
          error={error}
          onBack={() => setStep("form")}
          onConfirm={save}
        />
      ) : (
        <form onSubmit={review} className="flex flex-col gap-5">
          {error && <p className={field.error} role="alert">{error}</p>}
          <ReferralCodeField id="booking-referral-code" tip="reservations.referralCode" value={code} onChange={setCode} onResult={setResult} />
          {current && <p className={field.hint}>Clear the box to take {current} off.</p>}
          {checkedIn && (
            <div className="flex flex-col gap-2">
              <label htmlFor="referral-reason" className={field.label}>Why, after check-in? *<Tip id="reservations.referralCodeReason" /></label>
              <textarea id="referral-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={field.textarea} />
            </div>
          )}
          <button type="submit" className={`${btn.primary} self-start`}>Review</button>
        </form>
      )}
    </Modal>
  );
}
