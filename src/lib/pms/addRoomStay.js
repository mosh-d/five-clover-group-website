// An extra room put on a stay that is already in the house (In-House page).
//
// The room starts on the business date (6am to 6am, Lagos) - never before the
// stay's own arrival - and leaves on the stay's leaving date. The server
// stamps the new room with that same business date, so this window is the one
// it checks for a free room and bills the nights for.

// `from` is the window's first day (YYYY-MM-DD); `nights` is how many nights
// the added room is billed for.
export function addRoomWindow(stay, businessDate) {
  if (!stay) return { from: "", nights: 0 };
  const checkIn = String(stay.check_in || "").slice(0, 10);
  const from = businessDate > checkIn ? businessDate : checkIn;
  if (!from || !stay.check_out) return { from, nights: 0 };
  const nights = Math.round(
    (new Date(stay.check_out).getTime() - new Date(from).getTime()) / 86400000,
  );
  return { from, nights: Math.max(0, nights) };
}

// What the server adds a night at: the stay's own fixed per-room rate when it
// has one, else the average a night the card shows. `room_night_rate` is 0 on
// bookings made before phase-120, so the average keeps those working.
export function addRoomNightRate(stay, averageNightlyRate) {
  const fixed = Number(stay?.room_night_rate);
  if (fixed > 0) return fixed;
  const average = Number(averageNightlyRate);
  return Number.isFinite(average) && average > 0 ? average : 0;
}
