"use client";

import { useEffect, useState } from "react";
import { fetchGuests } from "@/lib/pms/api/guests-api";
import { formatPhone, parsePhone } from "@/lib/pms/phone-format";
import { guestHasName, normaliseName } from "@/lib/pms/guestMatch";
import { btn } from "@/components/pms/ui";

// New Guest, but the phone or the whole name is already an existing guest's
// (owner, 2026-12-06): a new receptionist doesn't know the regulars, so the
// form says whose it is and one click switches to Existing Guest with that
// account picked. A phone is the guest's key - the booking would land on that
// account anyway. A name can be shared, so it is only offered.
export function useExistingGuestMatch({ active, firstName, lastName, phone }) {
  const typedPhone = String(phone || "").trim();
  const typedName = `${normaliseName(firstName)} ${normaliseName(lastName)}`;
  const nameReady = normaliseName(firstName).length >= 2 && normaliseName(lastName).length >= 2;

  const [byPhone, setByPhone] = useState(null);
  useEffect(() => {
    if (!active || parsePhone(typedPhone).national.length < 7) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: typedPhone, limit: 1 })
        .then((data) => { if (!cancelled) setByPhone({ phone: typedPhone, guest: data?.data?.[0] || null }); })
        .catch(() => { if (!cancelled) setByPhone(null); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, typedPhone]);

  const [byName, setByName] = useState(null);
  useEffect(() => {
    if (!active || !nameReady) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGuests({ search: typedName, limit: 10 })
        .then((data) => {
          if (cancelled) return;
          const guests = (data?.data || []).filter((g) => guestHasName(g, firstName, lastName));
          setByName({ name: typedName, guests });
        })
        .catch(() => { if (!cancelled) setByName(null); });
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
    // firstName/lastName are read through typedName; the filter uses the same values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, nameReady, typedName]);

  const phoneGuest = active && byPhone?.phone === typedPhone ? byPhone.guest : null;
  const nameGuests = active && nameReady && byName?.name === typedName ? byName.guests.filter((g) => g.id !== phoneGuest?.id) : [];
  return { phoneGuest, nameGuests };
}

function Match({ guest, onUse, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span>
        {children} <strong>{guest.first_name} {guest.last_name}</strong>
        {guest.phone ? ` (${formatPhone(guest.phone)})` : ""}.
      </span>
      <button type="button" onClick={() => onUse(guest)} className={btn.rowPrimary}>
        Click here to continue with this guest
      </button>
    </div>
  );
}

/** The warning under a New Guest's details; `onUse(guest)` picks the account. */
export default function ExistingGuestWarning({ phoneGuest, nameGuests = [], onUse, what = "stay" }) {
  if (!phoneGuest && nameGuests.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-3 text-xl text-orange-900 bg-orange-50 border border-orange-300 rounded-lg px-4 py-3">
      {phoneGuest && (
        <>
          <Match guest={phoneGuest} onUse={onUse}>This phone number belongs to an existing guest account:</Match>
          <p className="text-lg text-orange-900/80">The {what} would go on their account anyway, so continue with it to keep their history and any credit together.</p>
        </>
      )}
      {nameGuests.map((g) => (
        <Match key={g.id} guest={g} onUse={onUse}>This name belongs to an existing guest account:</Match>
      ))}
      {nameGuests.length > 0 && (
        <p className="text-lg text-orange-900/80">If it's the same person, continue with their account. If it's someone else with the same name, carry on as a new guest.</p>
      )}
    </div>
  );
}
