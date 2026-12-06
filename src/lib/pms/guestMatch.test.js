import { describe, expect, it } from "vitest";
import { guestHasName } from "./guestMatch";

const guest = { first_name: "Adebola", last_name: "Otunba", alternate_names: "Bola Otunba, Chief Otunba" };

describe("a New Guest's name matching an existing account", () => {
  it("matches the whole name in any case and spacing", () => {
    expect(guestHasName(guest, " adebola ", "OTUNBA")).toBe(true);
  });

  it("matches the name the other way round", () => {
    expect(guestHasName(guest, "Otunba", "Adebola")).toBe(true);
  });

  it("matches a name the account is also known by", () => {
    expect(guestHasName(guest, "Bola", "Otunba")).toBe(true);
  });

  it("does not match part of a name, or a first name alone", () => {
    expect(guestHasName(guest, "Ade", "Otunba")).toBe(false);
    expect(guestHasName(guest, "Adebola", "")).toBe(false);
  });
});
