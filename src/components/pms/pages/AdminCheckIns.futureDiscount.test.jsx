// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

// The Reservation tab's discount and referral warning (owner, 2026-12-09),
// with no server: every API call is mocked, so nothing leaves this machine.
// It mirrors the Walk-In tab: a typed discount wins and the code then earns
// commission only; with no typed discount the code's discount is in the total.

vi.mock("@/lib/pms/api/reservations-pms-api", () => ({
  checkInReservation: vi.fn(async () => ({})),
  assignRoom: vi.fn(async () => ({})),
  checkAvailability: vi.fn(async () => ({
    room_types: [
      { room_type_id: 7, room_type_name: "Deluxe", available_rooms: 3, base_rate: 50000, breakfast_rate: 5000, currency_symbol: "₦" },
    ],
  })),
  createAdminReservation: vi.fn(async () => ({ internal_id: 1, reservation_id: "TEST-1" })),
  confirmReservationById: vi.fn(async () => ({})),
  fetchAvailableRoomNumbers: vi.fn(async () => ({ available: [], unlabeled_rooms: 0 })),
  updateRoomStatus: vi.fn(async () => ({})),
}));
vi.mock("@/lib/pms/api/front-office-api", () => ({
  fetchCheckInList: vi.fn(async () => []),
}));
vi.mock("@/lib/pms/api/guests-api", () => ({
  checkGuestBlacklist: vi.fn(async () => ({})),
  fetchGuests: vi.fn(async () => ({ data: [] })),
}));
vi.mock("@/lib/pms/api/folios-api", () => ({
  fetchFolios: vi.fn(async () => ({ data: [] })),
  fetchGuestCredit: vi.fn(async () => []),
  recordPayment: vi.fn(async () => ({ payments: [] })),
  addFolioItem: vi.fn(async () => ({})),
  recordDeposit: vi.fn(async () => ({})),
}));
vi.mock("@/lib/pms/api/ota-api", () => ({
  createOtaSettlement: vi.fn(async () => ({})),
  previewOtaAmount: vi.fn(async () => ({ amount: 0 })),
}));
vi.mock("@/lib/pms/api/affiliates-api", () => ({
  checkReferralCode: vi.fn(async () => ({ valid: true, discount_percent: 10, discount_cap: 0 })),
  setReservationReferralCode: vi.fn(async () => ({})),
}));
vi.mock("@/components/pms/ReferralCodeField", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: ({ value, onChange, onResult }) => (
      <div>
        <label htmlFor="future-referral-code">Referral Code</label>
        <input
          id="future-referral-code"
          value={value || ""}
          onChange={(e) => {
            onChange(e.target.value);
            onResult?.(
              e.target.value.trim()
                ? { valid: true, discount_percent: 10, discount_cap: 0 }
                : null,
            );
          }}
        />
      </div>
    ),
  };
});
vi.mock("@/components/pms/pmsNavItems", () => ({
  AFFILIATE_DESK_ROLES: ["super_admin"],
  roleMayUse: () => true,
}));
// useNavigate reads Next's router; the page never navigates in these tests.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/pms/check-ins",
  useSearchParams: () => new URLSearchParams(),
}));
// The page subscribes to live reservation events; no socket in a test.
vi.mock("@/components/pms/live/PmsLive", () => ({
  useWebSocketContext: () => ({ isConnected: false, subscribe: () => () => {} }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const futureDates = () => {
  const now = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const in3 = new Date(now.getTime() + 3 * 86400000);
  const in5 = new Date(now.getTime() + 5 * 86400000);
  return { checkIn: iso(in3), checkOut: iso(in5) };
};

// The future form's discount MoneyInput: the text input inside the group
// whose label starts with "Discount".
const discountFieldInput = () => {
  const label = [...document.querySelectorAll("label")].find((l) => /^Discount/.test(l.textContent.trim()));
  if (!label) return null;
  const group = label.parentElement;
  return group?.querySelector("input") || null;
};

const openReservationForm = async () => {
  const { default: AdminCheckInsPage } = await import("./AdminCheckIns.jsx");
  render(<AdminCheckInsPage />);
  // The page is large, so under the full suite it renders slowly.
  fireEvent.click(await screen.findByText(/^Reservation$/, {}, { timeout: 15000 }));
  const { checkIn, checkOut } = futureDates();
  const [checkInInput, checkOutInput] = [...document.querySelectorAll('input[type="date"]')].slice(0, 2);
  expect(checkInInput).toBeTruthy();
  expect(checkOutInput).toBeTruthy();
  fireEvent.change(checkInInput, { target: { value: checkIn } });
  fireEvent.change(checkOutInput, { target: { value: checkOut } });
  fireEvent.click(await screen.findByText(/Deluxe/, {}, { timeout: 15000 }));
};

describe("FutureBookingForm discount and referral warning", () => {
  it("with no typed discount, the code line says its discount is in the total", async () => {
    await openReservationForm();
    fireEvent.change(document.getElementById("future-referral-code"), { target: { value: "AGENT10" } });
    expect(
      await screen.findByText(/5,000 a night off the room is in the total above/, {}, { timeout: 15000 }),
    ).toBeTruthy();
    expect(screen.queryByText(/The discount typed above wins/)).toBeNull();
  }, 30000);

  it("with a typed discount, the amber line says the code gives no discount", async () => {
    await openReservationForm();
    fireEvent.change(document.getElementById("future-referral-code"), { target: { value: "AGENT10" } });
    await screen.findByText(/5,000 a night off the room is in the total above/, {}, { timeout: 15000 });
    const target = discountFieldInput();
    expect(target).toBeTruthy();
    fireEvent.change(target, { target: { value: "10" } });
    await waitFor(
      () => expect(screen.getByText(/The discount typed above wins/)).toBeTruthy(),
      { timeout: 15000 },
    );
    expect(screen.queryByText(/a night off the room is in the total above/)).toBeNull();
  }, 30000);

  it("shows the Reason for the Lower Rate box when the typed discount puts the rate below price", async () => {
    await openReservationForm();
    const discountInput = discountFieldInput();
    expect(discountInput).toBeTruthy();
    fireEvent.change(discountInput, { target: { value: "10" } });
    await waitFor(
      () => expect(screen.getByText(/This rate is below the room/)).toBeTruthy(),
      { timeout: 15000 },
    );
  }, 30000);
});
