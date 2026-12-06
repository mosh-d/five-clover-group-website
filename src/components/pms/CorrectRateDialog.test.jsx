import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PmsSessionContext } from "./PmsSessionContext";
import CorrectRateDialog from "./CorrectRateDialog";
import { previewRateCorrection, correctRate } from "@/lib/pms/api/reservations-pms-api";

vi.mock("@/lib/pms/api/reservations-pms-api", () => ({
  previewRateCorrection: vi.fn(),
  correctRate: vi.fn(),
}));

const reservation = {
  id: 1,
  guest_name: "Ada Obi",
  check_in: "2026-12-05T00:00:00.000Z",
  check_out: "2026-12-06T00:00:00.000Z",
  rooms_booked: 1,
  total_rate: 43625,
};

// A stay that includes breakfast, as the In-House/Folio payload now carries it.
const withBreakfast = {
  ...reservation,
  room_type: { id: 7, name: "Superior", base_rate: 43625, breakfast_rate: 5000 },
};

const preview = {
  old_room_rate: 38625,
  new_room_rate: 43625,
  old_breakfast_rate: 5000,
  new_breakfast_rate: 5000,
  breakfast_changed: false,
  old_total_rate: 43625,
  new_total_rate: 48625,
  balance_before: 0,
  balance_after: 5000,
  credit: 0,
  posted: [{ kind: "room", date: "2026-12-05", label: "5 Dec 2026", old_amount: 38625, new_amount: 43625, difference: 5000 }],
};

const renderAs = (role, stay = reservation) =>
  render(
    <PmsSessionContext.Provider value={{ role }}>
      <CorrectRateDialog reservation={stay} onClose={() => {}} onDone={() => {}} />
    </PmsSessionContext.Provider>,
  );

const fillAndPreview = async (expectedBreakfast) => {
  fireEvent.change(screen.getByLabelText("New room rate a night"), { target: { value: "43625" } });
  fireEvent.change(screen.getByPlaceholderText(/Keyed without breakfast/i), { target: { value: "Keyed wrong at check-in" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  await waitFor(() => expect(previewRateCorrection).toHaveBeenCalledWith(1, 43625, expectedBreakfast));
};

beforeEach(() => {
  vi.clearAllMocks();
  previewRateCorrection.mockResolvedValue(preview);
  correctRate.mockResolvedValue({ ...preview, guest_name: "Ada Obi" });
});

describe("Correct the Rate", () => {
  it("shows a manager the nights it will re-price, with no approval needed", async () => {
    renderAs("manager");
    expect(screen.queryByLabelText("Manager has approved")).toBeNull();

    await fillAndPreview(undefined);

    expect(await screen.findByText("5 Dec 2026")).toBeTruthy();
    const totals = screen.getByText(/goes from/);
    expect(totals.textContent).toContain("38,625.00");
    expect(totals.textContent).toContain("48,625.00");
    expect(screen.getByRole("button", { name: "Yes, correct the rate" }).disabled).toBe(false);
  });

  it("makes a receptionist tick that the manager approved it", async () => {
    renderAs("receptionist");
    expect(screen.getByLabelText("Manager has approved")).toBeTruthy();

    await fillAndPreview(undefined);

    expect(screen.getByRole("button", { name: "Yes, correct the rate" }).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Manager has approved"));
    expect(screen.getByRole("button", { name: "Yes, correct the rate" }).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Yes, correct the rate" }));
    await waitFor(() =>
      expect(correctRate).toHaveBeenCalledWith(1, {
        new_room_rate: 43625,
        reason: "Keyed wrong at check-in",
        manager_approved: true,
      }),
    );
  });

  it("offers this stay's breakfast price and sends it when it changes", async () => {
    const breakfastPreview = {
      ...preview,
      old_breakfast_rate: 5000,
      new_breakfast_rate: 6000,
      breakfast_changed: true,
      new_total_rate: 49625,
      posted: [
        { kind: "room", date: "2026-12-05", label: "5 Dec 2026", old_amount: 38625, new_amount: 43625, difference: 5000 },
        { kind: "breakfast", date: "2026-12-05", label: "5 Dec 2026", old_amount: 5000, new_amount: 6000, difference: 1000 },
      ],
    };
    previewRateCorrection.mockResolvedValue(breakfastPreview);

    renderAs("manager", withBreakfast);
    const field = screen.getByLabelText("Breakfast price a room a night");
    expect(field.value).toBe("5,000");

    fireEvent.change(field, { target: { value: "6000" } });
    fireEvent.change(screen.getByLabelText("New room rate a night"), { target: { value: "43625" } });
    fireEvent.change(screen.getByPlaceholderText(/Keyed without breakfast/i), { target: { value: "Breakfast keyed too low" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));

    await waitFor(() => expect(previewRateCorrection).toHaveBeenCalledWith(1, 43625, 6000));
    expect(
      await screen.findByText((_, el) => el?.tagName === "P" && el.textContent.includes("Breakfast") && el.textContent.includes("5,000.00")),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Yes, correct the rate" }));
    await waitFor(() =>
      expect(correctRate).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ new_breakfast_rate: 6000, new_room_rate: 43625 }),
      ),
    );
  });
});
