import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import OwedOnTags, { owedAccounts } from "./OwedOnTags";

describe("which account a balance is owed on", () => {
  it("lists each account that owes on a folio that settles by account, largest first", () => {
    expect(owedAccounts({ settles_by_account: true, room_due: "5000.00", fnb_due: "12400.00", laundry_due: "-300.00", owing: 17400 }))
      .toEqual([{ key: "fnb", amount: 12400 }, { key: "room", amount: 5000 }]);
  });

  it("calls an older folio's balance the whole bill", () => {
    expect(owedAccounts({ settles_by_account: false, room_due: 100, fnb_due: 100, laundry_due: 100, owing: 100 }))
      .toEqual([{ key: "whole", amount: 100 }]);
  });

  it("reads account sums too", () => {
    expect(owedAccounts({ room: 0, fnb: 0, laundry: 3000, whole: 0 })).toEqual([{ key: "laundry", amount: 3000 }]);
  });

  it("shows amounts only when more than one account owes", () => {
    const { rerender } = render(<OwedOnTags folio={{ settles_by_account: true, room_due: 100, fnb_due: 0, laundry_due: 0 }} />);
    expect(screen.getByText("Room").textContent).toBe("Room");
    rerender(<OwedOnTags folio={{ settles_by_account: true, room_due: 100, fnb_due: 50, laundry_due: 0 }} />);
    expect(screen.getByText(/^Room/).textContent).toBe("Room ₦100.00");
    expect(screen.getByText(/^F&B/).textContent).toBe("F&B ₦50.00");
  });

  it("says nothing when nothing is owed", () => {
    const { container } = render(<OwedOnTags folio={{ settles_by_account: true, room_due: 0, fnb_due: -20, laundry_due: 0 }} />);
    expect(container.textContent).toBe("");
  });
});
