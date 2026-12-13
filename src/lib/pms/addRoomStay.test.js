import { describe, expect, it } from "vitest";
import { addRoomNightRate, addRoomWindow } from "./addRoomStay";

// The stay from the In-House card: arrived 12 Dec, leaves 16 Dec, priced at
// N74,625 a room a night.
const stay = {
  check_in: "2026-12-12T00:00:00.000Z",
  check_out: "2026-12-16T00:00:00.000Z",
  room_night_rate: 74625,
  total_rate: 298500,
  rooms_booked: 2,
};

describe("add-room window", () => {
  it("starts on the business date, not on the stay's arrival", () => {
    expect(addRoomWindow(stay, "2026-12-13")).toEqual({ from: "2026-12-13", nights: 3 });
  });

  it("starts before 6am on the hotel day that is still yesterday", () => {
    // 05:30 Lagos is still 12 Dec's hotel day - the room is offered for that
    // night, as the server stamps it.
    expect(addRoomWindow(stay, "2026-12-12")).toEqual({ from: "2026-12-12", nights: 4 });
  });

  it("never starts before the stay's own arrival", () => {
    const notYetArrived = { ...stay, check_in: "2026-12-15T00:00:00.000Z" };
    expect(addRoomWindow(notYetArrived, "2026-12-13")).toEqual({ from: "2026-12-15", nights: 1 });
  });

  it("counts no nights on a stay due out today", () => {
    const dueOut = { ...stay, check_out: "2026-12-13T00:00:00.000Z" };
    expect(addRoomWindow(dueOut, "2026-12-13").nights).toBe(0);
  });

  it("has nothing to show without a stay", () => {
    expect(addRoomWindow(null, "2026-12-13")).toEqual({ from: "", nights: 0 });
  });
});

describe("add-room night rate", () => {
  it("uses the stay's own per-room rate", () => {
    expect(addRoomNightRate(stay, 55968.75)).toBe(74625);
  });

  it("falls back to the card's average when the stay has no per-room rate", () => {
    expect(addRoomNightRate({ room_night_rate: 0 }, 55968.75)).toBe(55968.75);
    expect(addRoomNightRate({}, 55968.75)).toBe(55968.75);
  });

  it("shows nothing rather than NaN when neither is known", () => {
    expect(addRoomNightRate(null, undefined)).toBe(0);
  });
});
