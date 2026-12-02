import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { GenerateButton, generatedLabel } from "./FilterBar";

// A report kept from an earlier visit says when it was generated (owner,
// 2026-12-02), so its figures are never taken for this minute's.
describe("GenerateButton", () => {
  it("is the plain button when nothing has been generated", () => {
    render(<GenerateButton onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Generate Report" })).toBeTruthy();
    expect(screen.queryByText(/Generated/)).toBeNull();
  });

  it("says when the report on screen was generated", () => {
    const at = Date.now();
    render(<GenerateButton onClick={() => {}} generatedAt={at} />);
    expect(screen.getByText(`Generated ${generatedLabel(at)}`)).toBeTruthy();
  });
});

describe("generatedLabel", () => {
  const now = Date.parse("2026-12-02T15:00:00Z"); // 4 pm in Lagos

  it("gives the time alone for earlier today, in Lagos time", () => {
    expect(generatedLabel(Date.parse("2026-12-02T09:32:00Z"), now)).toBe("at 10:32");
  });

  it("gives the date too for an earlier day", () => {
    expect(generatedLabel(Date.parse("2026-12-01T17:10:00Z"), now)).toBe("Dec 1, 2026, 6:10 PM");
  });
});
