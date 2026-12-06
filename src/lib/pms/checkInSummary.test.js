import { describe, expect, it } from "vitest";
import { arrivalSummary, nightsBetween, sourceLabel, walkInSummary } from "./checkInSummary";

const asMap = (lines) => Object.fromEntries(lines.map((l) => [l.label, l.value]));

const walkIn = {
  guestName: "Ada Obi", existing: false, roomTypeName: "Standard", roomNumbers: ["108"],
  checkIn: "2026-12-06", checkOut: "2026-12-08", nights: 2, rooms: 1, complementary: false,
  roomRate: 45625, codeDiscount: 0, breakfastRate: 5000, perNight: 50625, total: 101250, priceTotal: 101250,
  rateNote: "", referralCode: "", ota: { start: "", end: "" }, otaAmount: 0, guestDue: 101250, credit: 0,
  payments: [{ amount: "100000", payment_method: "transfer" }, { amount: "1250", payment_method: "cash" }],
  paymentTax: 0, paymentDiscount: 0, receiptNumber: "",
};

describe("the check-in confirmation", () => {
  it("lists the room, source, stay, rate and payment of a walk-in", () => {
    const m = asMap(walkInSummary(walkIn));
    expect(m.Room).toBe("108");
    expect(m.Source).toBe("Walk-in");
    expect(m.Stay).toMatch(/2 nights$/);
    expect(m["Rate per night"]).toBe("₦50,625 (room ₦45,625, breakfast ₦5,000)");
    expect(m["Total for the stay"]).toBe("₦101,250");
    expect(m["Paid now"]).toBe("₦100,000 Transfer + ₦1,250 Cash = ₦101,250");
    expect(m["Room's own price"]).toBeUndefined();
  });

  it("says when the rate is not the room's own price, either way", () => {
    expect(asMap(walkInSummary({ ...walkIn, total: 91250, rateNote: "Regular" }))["Room's own price"])
      .toBe("₦101,250 for the stay - this rate is ₦10,000 lower. Reason: Regular");
    expect(asMap(walkInSummary({ ...walkIn, total: 111250 }))["Room's own price"])
      .toBe("₦101,250 for the stay - this rate is ₦10,000 higher");
  });

  it("shows a complementary stay as no charge, and no payment as nothing yet", () => {
    const m = asMap(walkInSummary({ ...walkIn, complementary: true, payments: [] }));
    expect(m.Price).toBe("Complementary - no room charge");
    expect(m["Rate per night"]).toBeUndefined();
    expect(m["Paid now"]).toBe("Nothing yet - record it on the folio");
  });

  it("lists an arrival's booking with the rooms picked", () => {
    const m = asMap(arrivalSummary({
      guest_name: "Ada Obi", room_type: { name: "Deluxe" }, rooms_booked: 2, source: "website", booking_channel: "direct",
      booking_reference: "A1B2C3", check_in: "2026-12-06T00:00:00.000Z", check_out: "2026-12-09T00:00:00.000Z",
      total_rate: "363000.00", without_breakfast: false,
    }, ["111", "112"], { start: "", end: "" }));
    expect(m.Rooms).toBe("111, 112");
    expect(m.Source).toBe("Website");
    expect(m.Stay).toMatch(/3 nights, 2 rooms$/);
    expect(m["Rate per room per night"]).toBe("₦60,500 (breakfast included)");
    expect(m["Total for the stay"]).toBe("₦363,000");
  });

  it("names the source and counts nights", () => {
    expect(sourceLabel("walk_in", "ota")).toBe("Walk-in (OTA)");
    expect(nightsBetween("2026-12-06", "2026-12-06")).toBe(1);
  });
});
