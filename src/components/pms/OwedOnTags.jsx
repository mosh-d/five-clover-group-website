"use client";

import { money } from "@/lib/pms/format";

// Which account a balance is owed on - so whose desk follows it up - beside
// every balance due (owner, 2026-12-06: "an accompanying tag that immediately
// tells us who's responsible for that debt (whether laundry, F&B, or room)").
// A folio that settles by account (backend phase-103) owes on each account
// separately; an older folio is one bill, so it says so rather than guess.

const TAGS = {
  room: { label: "Room", className: "text-sky-800 bg-sky-100" },
  fnb: { label: "F&B", className: "text-amber-800 bg-amber-100" },
  laundry: { label: "Laundry", className: "text-violet-800 bg-violet-100" },
  whole: { label: "Whole bill", className: "text-slate-700 bg-slate-200" },
};

/**
 * What a folio owes, account by account: [{ key, amount }], largest first.
 * Takes a folio as the API sends it (settles_by_account, room_due, fnb_due,
 * laundry_due, owing/balance), or { room, fnb, laundry, whole } sums.
 */
export function owedAccounts(source) {
  if (!source) return [];
  let parts;
  if ("room_due" in source || "fnb_due" in source || "laundry_due" in source || "settles_by_account" in source) {
    if (source.settles_by_account === false) {
      const owing = Number(source.owing ?? source.balance ?? 0);
      parts = [["whole", owing]];
    } else {
      parts = [["room", source.room_due], ["fnb", source.fnb_due], ["laundry", source.laundry_due]];
    }
  } else {
    parts = [["room", source.room], ["fnb", source.fnb], ["laundry", source.laundry], ["whole", source.whole]];
  }
  return parts
    .map(([key, amount]) => ({ key, amount: Number(amount) || 0 }))
    .filter((p) => p.amount > 0.004)
    .sort((a, b) => b.amount - a.amount);
}

/**
 * The tags. `account` names a single account outright (a non-guest bill, or
 * a page about one account); otherwise they come from `folio` / `accounts`.
 * An amount is shown on each tag only when more than one account owes.
 */
export default function OwedOnTags({ folio, accounts, account, credit = false, className = "" }) {
  const parts = account ? [{ key: account, amount: 0 }] : owedAccounts(folio || accounts);
  if (!parts.length) return null;
  const withAmounts = parts.length > 1;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 align-middle ${className}`}>
      {parts.map(({ key, amount }) => {
        const tag = TAGS[key];
        if (!tag) return null;
        return (
          <span
            key={key}
            title={
              key === "whole"
                ? "An older bill with one balance - not split by account"
                : credit
                  ? `Held as ${tag.label} credit`
                  : `Owed on the ${tag.label} account`
            }
            className={`text-sm font-bold uppercase tracking-wide px-2 py-1 rounded-full whitespace-nowrap ${tag.className}`}
          >
            {tag.label}{withAmounts ? ` ${money(amount)}` : ""}
          </span>
        );
      })}
    </span>
  );
}
