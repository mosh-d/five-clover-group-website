import { formatDate, formatPaymentMethod } from "./format";

// What the check-in confirmation lists, line by line (owner, 2026-12-06: "a
// comprehensive confirmation dialog for check ins (showing the room, source,
// duration, price, everything)"). A wrong rate keyed at check-in stays with
// the stay - every night is billed from it - so the desk sees it all once
// more before the Yes.

const naira = (n) => `₦${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SOURCE_LABELS = { walk_in: "Walk-in", website: "Website", phone: "Phone", email: "Email", ota: "OTA" };
export const sourceLabel = (source, channel) => {
  const base = SOURCE_LABELS[source] || formatPaymentMethod(source || "") || "—";
  const ch = String(channel || "").trim();
  return ch && ch !== "direct" && ch !== source ? `${base} (${SOURCE_LABELS[ch] || formatPaymentMethod(ch)})` : base;
};

export const nightsBetween = (fromISO, toISO) => {
  if (!fromISO || !toISO) return 0;
  const days = Math.round((new Date(String(toISO).slice(0, 10)) - new Date(String(fromISO).slice(0, 10))) / 86400000);
  return Math.max(1, days);
};

const otaLine = (ota, amountText) => {
  if (!ota?.start || !ota?.end || ota.end <= ota.start) return null;
  const nights = nightsBetween(ota.start, ota.end);
  return {
    label: "OTA pays",
    value: `${plural(nights, "night")}, ${formatDate(ota.start)} to ${formatDate(ota.end)}${ota.breakfast ? ", with breakfast" : ""}${amountText ? ` - ${amountText}` : ""}`,
  };
};

/**
 * The Walk-In form, as it is about to be sent. Every number is the one the
 * form computed and will send (the page passes its own figures), so the
 * dialog can never say one price and bill another.
 */
export function walkInSummary(w) {
  const lines = [
    { label: "Guest", value: `${w.guestName}${w.existing ? " (existing guest account)" : " (new guest)"}` },
    { label: "Room type", value: w.roomTypeName || "—" },
    { label: w.roomNumbers.length > 1 ? "Rooms" : "Room", value: w.roomNumbers.join(", ") || "—" },
    { label: "Source", value: "Walk-in" },
    { label: "Stay", value: `${formatDate(w.checkIn)} to ${formatDate(w.checkOut)} - ${plural(w.nights, "night")}${w.rooms > 1 ? `, ${plural(w.rooms, "room")}` : ""}` },
  ];
  if (w.complementary) {
    lines.push({ label: "Price", value: "Complementary - no room charge" });
  } else {
    const parts = [`room ${naira(w.roomRate)}`];
    if (w.codeDiscount > 0) parts.push(`less ${naira(w.codeDiscount)} referral discount`);
    parts.push(w.breakfastRate > 0 ? `breakfast ${naira(w.breakfastRate)}` : "without breakfast");
    lines.push({ label: "Rate per night", value: `${naira(w.perNight)} (${parts.join(", ")})` });
    if (w.priceTotal - w.total >= 1) {
      lines.push({ label: "Room's own price", value: `${naira(w.priceTotal)} for the stay - this rate is ${naira(w.priceTotal - w.total)} lower${w.rateNote ? `. Reason: ${w.rateNote}` : ""}` });
    } else if (w.total - w.priceTotal >= 1) {
      lines.push({ label: "Room's own price", value: `${naira(w.priceTotal)} for the stay - this rate is ${naira(w.total - w.priceTotal)} higher` });
    }
    lines.push({ label: "Total for the stay", value: naira(w.total) });
  }
  if (w.referralCode) lines.push({ label: "Referral code", value: w.referralCode });
  const ota = otaLine(w.ota, w.otaAmount > 0 ? naira(w.otaAmount) : "");
  if (ota) {
    lines.push(ota);
    lines.push({ label: "Guest pays", value: naira(w.guestDue) });
  }
  if (w.credit > 0) lines.push({ label: "Credit from an earlier stay", value: `${naira(w.credit)} - moves onto this stay` });
  const paid = (w.payments || []).filter((p) => Number(p.amount) > 0);
  lines.push({
    label: "Paid now",
    value: paid.length
      ? paid.map((p) => `${naira(p.amount)} ${formatPaymentMethod(p.payment_method)}`).join(" + ") + (paid.length > 1 ? ` = ${naira(paid.reduce((s, p) => s + Number(p.amount), 0))}` : "")
      : "Nothing yet - record it on the folio",
  });
  if (w.paymentTax > 0 || w.paymentDiscount > 0) {
    lines.push({ label: "Tax / discount at payment", value: `${w.paymentTax > 0 ? `tax ${naira(w.paymentTax)}` : ""}${w.paymentTax > 0 && w.paymentDiscount > 0 ? ", " : ""}${w.paymentDiscount > 0 ? `discount ${naira(w.paymentDiscount)}` : ""}` });
  }
  if (w.receiptNumber) lines.push({ label: "Receipt number", value: w.receiptNumber });
  return lines;
}

/** An expected arrival, from its booking, with the rooms picked in the dialog. */
export function arrivalSummary(r, roomNumbers, ota) {
  const rooms = Number(r.rooms_booked || 1);
  const nights = nightsBetween(r.check_in, r.check_out);
  const total = Number(r.total_rate || 0);
  const perNight = total / (rooms * nights);
  const lines = [
    { label: "Guest", value: r.guest_name || "—" },
    { label: "Room type", value: r.room_type?.name || "—" },
    { label: roomNumbers.length > 1 ? "Rooms" : "Room", value: roomNumbers.join(", ") || "—" },
    { label: "Source", value: sourceLabel(r.source, r.booking_channel) },
    { label: "Booking reference", value: r.booking_reference || "—" },
    { label: "Stay", value: `${formatDate(r.check_in)} to ${formatDate(r.check_out)} - ${plural(nights, "night")}${rooms > 1 ? `, ${plural(rooms, "room")}` : ""}` },
    { label: rooms > 1 ? "Rate per room per night" : "Rate per night", value: `${naira(perNight)} (${r.without_breakfast ? "without breakfast" : "breakfast included"})` },
    { label: "Total for the stay", value: naira(total) },
  ];
  if (r.rate_note) lines.push({ label: "Reason for the lower rate", value: r.rate_note });
  const o = otaLine(ota, Number(ota?.amount) > 0 ? naira(ota.amount) : "");
  if (o) lines.push(o);
  return lines;
}
