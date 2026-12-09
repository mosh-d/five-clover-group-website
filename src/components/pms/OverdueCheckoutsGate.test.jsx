// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

// The 4pm lock (owner, 2026-12-09) with no server: fetchInHouse is mocked,
// so nothing leaves this machine. The clock is fixed by spying on
// Date.now (the dates module reads it via serverNow), so the real timers
// still drive the async load.

const inHouse = vi.hoisted(() => ({ rows: [] }));
vi.mock("@/lib/pms/api/front-office-api", () => ({
  fetchInHouse: async () => inHouse.rows,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/pms/overview",
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("./live/PmsLive", () => ({
  useWebSocketContext: () => ({ subscribe: () => () => {} }),
}));
vi.mock("./live/useAtLagosHours", () => ({ default: () => {} }));
vi.mock("./motion", () => ({
  MotionDiv: ({ children, ...props }) => <div {...props}>{children}</div>,
  panelEnter: {},
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetModules();
});

const renderGate = async (rows, nowIso) => {
  inHouse.rows = rows;
  vi.spyOn(Date, "now").mockReturnValue(new Date(nowIso).getTime());
  vi.resetModules();
  const { default: Gate } = await import("./OverdueCheckoutsGate.jsx");
  render(<Gate />);
};

// 2026-12-09 17:00 Lagos = 16:00 UTC: past the 4pm lock hour.
const AFTER_4PM = "2026-12-09T16:00:00.000Z";
// 2026-12-09 15:00 Lagos = 14:00 UTC: the lock has not come yet.
const BEFORE_4PM = "2026-12-09T14:00:00.000Z";

describe("OverdueCheckoutsGate", () => {
  it("shows a guest due out today once it is past 4pm", async () => {
    await renderGate(
      [{ id: 1, guest_name: "Late Guest", check_out: "2026-12-09T00:00:00.000Z", room_assignments: [{ room_number: "110" }] }],
      AFTER_4PM,
    );
    expect(await screen.findByText(/Late Guest/)).toBeTruthy();
    expect(screen.getByText(/due out today/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check out or extend" })).toBeTruthy();
  });

  it("shows the same guest as 2 days late when the due date was 2 days ago", async () => {
    await renderGate(
      [{ id: 4, guest_name: "Two Days Guest", check_out: "2026-12-07T00:00:00.000Z", room_assignments: [{ room_number: "5" }] }],
      AFTER_4PM,
    );
    expect(await screen.findByText(/Two Days Guest/)).toBeTruthy();
    expect(screen.getByText(/2 days late/)).toBeTruthy();
  });

  it("shows nothing for a guest due out tomorrow", async () => {
    await renderGate(
      [{ id: 3, guest_name: "Tomorrow Guest", check_out: "2026-12-10T00:00:00.000Z", room_assignments: [] }],
      AFTER_4PM,
    );
    await waitFor(() => expect(screen.queryByText("Guests past check-out")).toBeNull());
    expect(screen.queryByText(/Tomorrow Guest/)).toBeNull();
  });

  it("shows nothing before 4pm for a guest due out today", async () => {
    await renderGate(
      [{ id: 2, guest_name: "Early Guest", check_out: "2026-12-09T00:00:00.000Z", room_assignments: [] }],
      BEFORE_4PM,
    );
    await waitFor(() => expect(screen.queryByText("Guests past check-out")).toBeNull());
    expect(screen.queryByText(/Early Guest/)).toBeNull();
  });
});
