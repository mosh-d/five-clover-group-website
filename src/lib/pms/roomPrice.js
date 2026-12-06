// The Rooms page's price change: checked, then asked before it is saved.

const naira = (n) => Number(n).toLocaleString("en-NG", { minimumFractionDigits: 0 });

export const BASE_PRICE_LABEL = "Base price (without breakfast)";

// A price change is checked, then asked before it is saved (owner,
// 2026-12-06): the branch it is for, and the price and breakfast before and
// after. On 5 Dec Ilasan's breakfast was saved as N0 from this page without
// anyone seeing it - an empty box counted as 0, and nothing asked. An empty
// box is now refused; 0 has to be typed. The branch is read at the moment of
// asking, from the session the request will carry, not from the screen.
// `saved` is the room type's price as saved: { base_rate, breakfast_rate }.
export function checkPriceChange(roomTypeName, saved, priceText, breakfastText, branchName) {
  const priceRaw = String(priceText ?? "").trim();
  const breakfastRaw = String(breakfastText ?? "").trim();
  const newPrice = Number(priceRaw);
  const newBreakfast = Number(breakfastRaw);
  if (!priceRaw || Number.isNaN(newPrice) || newPrice <= 0) return { error: `Enter the ${BASE_PRICE_LABEL.toLowerCase()}.` };
  if (!breakfastRaw || Number.isNaN(newBreakfast) || newBreakfast < 0) {
    return { error: "Enter the breakfast price. Type 0 only if this hotel serves no breakfast with its rooms." };
  }
  const oldPrice = Number(saved?.base_rate || 0);
  const oldBreakfast = Number(saved?.breakfast_rate || 0);
  if (newPrice === oldPrice && newBreakfast === oldBreakfast) return { error: "Nothing has changed." };
  const change = (from, to) => (from === to ? `₦${naira(to)} (no change)` : `₦${naira(from)} → ₦${naira(to)}`);
  const droppingBreakfast = newBreakfast === 0 && oldBreakfast > 0;
  return {
    newPrice,
    newBreakfast,
    ask: {
      title: "Change the price?",
      question: `Change the ${roomTypeName} price${branchName ? ` at ${branchName}` : ""}?`,
      details: [
        `${BASE_PRICE_LABEL}: ${change(oldPrice, newPrice)}`,
        `Breakfast: ${change(oldBreakfast, newBreakfast)}`,
        `A night with breakfast: ${change(oldPrice + oldBreakfast, newPrice + newBreakfast)}`,
        droppingBreakfast && "Breakfast ₦0: no breakfast is charged on this room type from now on.",
        "New bookings use the new price; bookings already made keep theirs.",
      ],
      confirmLabel: "Yes, change the price",
      danger: droppingBreakfast,
    },
  };
}
