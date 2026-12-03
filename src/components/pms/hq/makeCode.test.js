import { describe, expect, it } from "vitest";
import { makeCode } from "./AffiliatesSection";

// The Add Affiliate form's Generate button (owner, 2026-12-03).
describe("makeCode", () => {
  const fixed = () => 0.42;
  it("builds the code from the name, then 3 digits", () => {
    expect(makeCode("Tomi Travels", fixed)).toBe("TOMITRAV444");
    expect(makeCode("Ade's Tours & Co.", fixed)).toBe("ADESTOUR444");
  });
  it("uses AFF and 5 digits when there's no usable name", () => {
    expect(makeCode("", fixed)).toBe("AFF44444");
    expect(makeCode("@!", fixed)).toBe("AFF44444");
  });
  it("is always 4 to 20 capitals and digits, as the server requires", () => {
    for (const name of ["", "A", "Jo", "Ọlá Ṣọlá", "x".repeat(50), "12 Corporate Ltd"]) {
      expect(makeCode(name)).toMatch(/^[A-Z0-9]{4,20}$/);
    }
  });
});
