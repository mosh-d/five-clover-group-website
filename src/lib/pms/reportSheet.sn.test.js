import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { buildReportSheet } from "./reportSheet";

// The 2026-12-04 revamp: every row numbered (S/N), totals not; statuses as pills.
const cell = (text, align = "left") => ({ text, align, span: 1, red: false });
const section = {
  heading: "Rooms in Use",
  columns: ["Guest", "Room", "Payment Status", "Paid Today"].map((label, i) => ({ label, align: i === 3 ? "right" : "left", span: 1 })),
  rows: [
    { cells: [cell("Abala Erica"), cell("116"), cell("Paid"), cell("₦45,000.00", "right")] },
    { cells: [cell("Emmanuel Esther"), cell("106"), cell("Owing"), cell("₦0.00", "right")] },
    { strong: true, cells: [{ ...cell("Total"), span: 3 }, cell("₦45,000.00", "right")] },
  ],
  totals: [],
  note: "",
};
const sheet = () =>
  buildReportSheet({ brand: { name: "Caritas Inn", hue: 21, emphasis: "hsla(21, 93%, 45%, 1)" }, place: "Caritas Inn Ilasan", report: "Reports - Manifest", title: "Rooms in Use", period: "Dec 3, 2026", preparedBy: "sope", generatedAt: "Dec 4, 2026, 7:44 PM", figures: [{ label: "Rooms in use", value: "15" }, { label: "Paid today", value: "₦741,000.00" }], sections: [section] });

describe("the sheet's rows", () => {
  it("numbers every row in an S/N column, but not a total", () => {
    const html = sheet();
    expect(html).toContain('<th class="sn">S/N</th>');
    expect(html).toContain('<td class="sn">1</td>');
    expect(html).toContain('<td class="sn">2</td>');
    expect(html).not.toContain('<td class="sn">3</td>');
    if (process.env.SHEET_OUT) writeFileSync(process.env.SHEET_OUT, html);
  });

  it("shows a status as a coloured pill", () => {
    const html = sheet();
    expect(html).toContain('<span class="pill good">Paid</span>');
    expect(html).toContain('<span class="pill bad">Owing</span>');
  });
});
