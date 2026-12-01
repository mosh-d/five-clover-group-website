import { describe, expect, it } from "vitest";
import { buildReportSheet, columnWidths, dataTable, freeTextBelow, withoutSharedYear } from "./reportSheet";

// Owner, 2026-11-30: a stay ("Dec 1 - Dec 3, 2026 (2 nights)") wrapped a
// word to a line in a narrow column on the Website Booking sheet.
const REQUEST = "Please could we have a quiet room away from the lift, and an early check-in if one is free that morning.";
const bookings = dataTable({
  columns: ["Booked", "Ref", "Guest", "Branch", "Status", "Room", "Stay", "Value", "On Duty", "Attended", "Special Requests"],
  right: ["Value"],
  rows: [
    [
      "Nov 30, 2026, 9:12 PM",
      "WB-7K2Q9",
      "Abdulrasheed Alaka",
      "Five Clover Ilupeju",
      "Expired",
      "1 × Executive",
      "Dec 1 - Dec 3, 2026 (2 nights)",
      "₦116,000.00",
      "James Emmanuel",
      { text: "Missed - hold expired", tone: "bad" },
      REQUEST,
    ],
    ["Nov 29, 2026, 1:02 PM", "WB-1AB3C", "Ada Obi", "Ringruby Eso", "Checked in", "2 × Deluxe", "Nov 29 - Nov 30, 2026 (1 night)", "₦58,000.00", "Blessing Boytie", "Attended", ""],
  ],
});
const PERIOD = "Nov 24, 2026 - Nov 30, 2026";
const sheet = (sections, period = PERIOD) =>
  buildReportSheet({ brand: { name: "Five Clover", hue: 30, emphasis: "#c9a24a" }, place: "Head Office", report: "Website Bookings", title: "Website Bookings", period, generatedAt: "Dec 1, 2026", sections });

describe("columnWidths", () => {
  it("keeps every column on one line when the page has room", () => {
    const narrow = dataTable({ columns: ["Guest", "Stay", "Value"], rows: [["Abdulrasheed Alaka", "Dec 1 - Dec 3, 2026 (2 nights)", "₦116,000.00"]] });
    const w = columnWidths(narrow);
    expect(w.fits).toBe(true);
    expect(w.cols.every((c) => c.oneLine)).toBe(true);
  });

  it("wraps the longest short column first when they would not all fit", () => {
    const wide = dataTable({
      columns: ["A", "B", "C", "D", "E", "F", "G", "H"],
      rows: [Array.from({ length: 8 }, (_, i) => "x ".repeat(8 + i).trim())],
    });
    const { cols } = columnWidths(wide, true);
    expect(cols[7].oneLine).toBe(false);
    expect(cols[0].oneLine).toBe(true);
  });

  it("never makes a column narrower than its longest word", () => {
    const { section } = freeTextBelow(withoutSharedYear(bookings, PERIOD), true);
    const { cols } = columnWidths(section, true);
    const guest = section.columns.findIndex((c) => c.label === "Guest");
    // "Abdulrasheed" at 5.7px a unit, plus padding.
    expect(cols[guest].px).toBeGreaterThanOrEqual(Math.round(12 * 5.7 + 14));
  });
});

describe("withoutSharedYear", () => {
  it("drops the year the period already names", () => {
    const s = withoutSharedYear(bookings, PERIOD);
    expect(s.rows[0].cells[0].text).toBe("Nov 30, 9:12 PM");
    expect(s.rows[0].cells[6].text).toBe("Dec 1 - Dec 3 (2 nights)");
    expect(s.rows[0].cells[7].text).toBe("₦116,000.00");
  });

  it("keeps every year when the dates cross into another year, or the sheet names none", () => {
    const crossing = dataTable({ columns: ["Stay"], rows: [["Dec 30, 2026 - Jan 2, 2027"]] });
    expect(withoutSharedYear(crossing, "Dec 2026 - Jan 2027").rows[0].cells[0].text).toBe("Dec 30, 2026 - Jan 2, 2027");
    expect(withoutSharedYear(bookings, "").rows[0].cells[0].text).toBe("Nov 30, 2026, 9:12 PM");
  });
});

describe("freeTextBelow", () => {
  it("moves a free-text column under its row when the table is too wide, dropping nothing", () => {
    const { section, below } = freeTextBelow(bookings, true);
    expect(below).toEqual([10]);
    expect(section.columns.map((c) => c.label)).not.toContain("Special Requests");
    expect(section.rows[0].below).toEqual([{ label: "Special Requests", text: REQUEST }]);
    expect(section.rows[1].below).toEqual([]);
  });

  it("leaves a table that fits as it is", () => {
    const small = dataTable({ columns: ["Guest", "Note"], rows: [["Ada Obi", REQUEST]] });
    expect(freeTextBelow(small).below).toEqual([]);
  });

  it("narrows a merged total row to the columns kept", () => {
    const withTotal = { ...bookings, rows: [...bookings.rows, { strong: true, cells: [{ text: "Total", align: "left", span: 7, red: false }, { text: "₦174,000.00", align: "right", span: 1, red: false }, { text: "", align: "left", span: 3, red: false }] }] };
    const { section } = freeTextBelow(withTotal, true);
    expect(section.rows[2].cells.map((c) => c.span)).toEqual([7, 1, 2]);
  });
});

describe("the sheet", () => {
  it("sets the column widths, keeps short values and codes on one line, and prints free text under its row", () => {
    const html = sheet([bookings]);
    expect(html).toContain('<table class="sized"><colgroup>');
    expect(html).toMatch(/<td class="a-left nw">WB-7K2Q9<\/td>/);
    expect(html).toMatch(/<td class="a-right nw">₦116,000.00<\/td>/);
    expect(html).toContain(`<span class="below-label">Special Requests:</span> ${REQUEST}`);
    expect(html).not.toContain("2026 (2 nights)");
  });
});
