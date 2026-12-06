"use client";
"use no memo";

// Carried over from the branch PMS's components/shared/PaymentSplitRows.jsx (2026-09-28).
import { field, btn } from "@/components/pms/ui";
import { formatPaymentMethod, PAYMENT_METHODS } from "@/lib/pms/format";
import { Tip } from "@/components/pms/Tip";
import Select from "@/components/pms/Select";
import MoneyInput from "@/components/pms/MoneyInput";

// Every payment form starts with no method picked, so staff have to choose
// Cash, POS or Transfer (owner, 2026-12-05). It started on Transfer, and a
// POS payment left on it was saved as a transfer: five rooms' POS money at
// Ilasan on 4 Dec.
export const EMPTY_SPLIT = { amount: "", payment_method: "" };

/** Every row has an amount above zero and a method picked. */
export const splitsComplete = (splits) =>
  Array.isArray(splits) && splits.length > 0 && splits.every((s) => Number(s.amount) > 0 && Boolean(s.payment_method));

// A guest can pay/deposit partly with one method and partly with another
// (e.g. ₦30k cash + ₦20k transfer) in a single action — this renders that as
// a repeatable list of {amount, method} rows, shared between the payment
// form (AdminFolios.jsx) and the deposit form (AdminReservations.jsx).
export default function PaymentSplitRows({ splits, setSplits }) {
  const updateSplit = (i, patch) => {
    setSplits(splits.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };
  const addSplit = () => setSplits([...splits, { ...EMPTY_SPLIT }]);
  const removeSplit = (i) => setSplits(splits.filter((_, idx) => idx !== i));

  return (
    <div className="flex flex-col gap-3">
      {splits.map((s, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end max-sm:grid-cols-1">
          <div className="flex flex-col gap-2">
            <label className={field.label}>Amount (₦) *{i === 0 && <Tip id="split.amount" />}</label>
            <MoneyInput
              allowDecimal
              value={s.amount}
              onChange={(amount) => updateSplit(i, { amount })}
              className={field.input}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className={field.label}>Method *{i === 0 && <Tip id="split.method" />}</label>
            <Select value={s.payment_method || ""} onChange={(e) => updateSplit(i, { payment_method: e.target.value })} className={field.select}>
              <option value="">Select how it was paid</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{formatPaymentMethod(m)}</option>)}
            </Select>
          </div>
          {splits.length > 1 && (
            <button type="button" onClick={() => removeSplit(i)} className={btn.rowDanger}>
              Remove
            </button>
          )}
          {Number(s.amount) > 0 && !s.payment_method && (
            <p className={`${field.hint} col-span-full`}>Pick how this was paid before you record it.</p>
          )}
        </div>
      ))}
      <button type="button" onClick={addSplit} className={`${btn.secondary} self-start text-lg! px-6! pt-3! pb-3!`}>
        + Add another method
      </button>
    </div>
  );
}
