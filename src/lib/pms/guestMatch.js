// Whether a name typed for a New Guest is an existing guest's name (owner,
// 2026-12-06: a new receptionist doesn't know the regulars). Whole names
// only, any case and spacing, either order ("Ade Bola" or "Bola Ade"), and
// any name the account is also known by (alternate_names, a comma list).

export const normaliseName = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

export function guestHasName(guest, firstName, lastName) {
  const first = normaliseName(firstName);
  const last = normaliseName(lastName);
  if (!first || !last) return false;
  const typed = new Set([`${first} ${last}`, `${last} ${first}`]);
  const names = [
    `${normaliseName(guest?.first_name)} ${normaliseName(guest?.last_name)}`,
    ...String(guest?.alternate_names || "").split(",").map(normaliseName),
  ];
  return names.some((n) => typed.has(n));
}
