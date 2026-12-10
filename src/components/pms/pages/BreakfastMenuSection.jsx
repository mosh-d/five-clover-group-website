"use client";

import { useEffect, useState } from "react";
import LoadingSpinner from "@/components/pms/LoadingSpinner";
import MoneyInput from "@/components/pms/MoneyInput";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import { btn, field } from "@/components/pms/ui";
import { fetchBreakfastServiceCharge, updateBreakfastServiceCharge } from "@/lib/pms/api/menu-api";

const money = (v) => `₦${Number(v || 0).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;

// Menu → Breakfast (owner, 2026-12-10): one branch-wide service charge for
// breakfast served in the room. The waitron's F&B Breakfast tab reads it; a
// change applies to ticks made from then on, never to one already recorded.
export default function BreakfastMenuSection({ canEdit }) {
  const [amount, setAmount] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchBreakfastServiceCharge()
      .then((data) => {
        if (cancelled) return;
        const value = Number(data.amount || 0);
        setAmount(String(value));
        setSaved(String(value));
      })
      .catch(() => !cancelled && setError("Could not load the breakfast service charge."))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, []);

  const save = async () => {
    try {
      setBusy(true);
      setError(null);
      const data = await updateBreakfastServiceCharge(Number(amount || 0));
      setAmount(String(data.amount));
      setSaved(String(data.amount));
      setConfirming(false);
      setToast(`Breakfast service charge saved: ${money(data.amount)}.`);
    } catch (err) {
      setError(err.response?.data?.message || "Could not save the breakfast service charge.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="w-full max-w-2xl flex flex-col gap-5">
      <div className="rounded-2xl ring-1 ring-(--accent-2) bg-(--card) p-6 shadow-(--shadow-soft) flex flex-col gap-4">
        <div>
          <h2 className="text-2xl font-semibold">Breakfast service charge</h2>
          <p className="mt-1 text-lg text-[color:var(--text-color)]/68">
            The amount the waitron collects for breakfast served in the room. A guest who comes down to the restaurant pays no
            service charge. This is a record only — it is never added to the guest&apos;s bill.
          </p>
        </div>
        {error && <p className={field.error} role="alert">{error}</p>}
        {toast && <p className="text-lg text-green-700" role="status">{toast}</p>}
        <label className="flex flex-col gap-1 max-w-sm">
          <span className={field.label}>Service charge a room</span>
          <MoneyInput value={amount} onChange={setAmount} disabled={!canEdit} className={field.input} />
        </label>
        {canEdit ? (
          <div className="flex gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => { setToast(null); setConfirming(true); }}
              disabled={String(amount) === String(saved) || amount === ""}
              className={btn.primary}
            >
              Save service charge
            </button>
            {String(amount) !== String(saved) && (
              <button
                type="button"
                onClick={() => { setAmount(saved); setToast(null); }}
                className={btn.secondary}
              >
                Cancel
              </button>
            )}
          </div>
        ) : (
          <p className="text-lg text-[color:var(--text-color)]/68">Only the store keeper can change this.</p>
        )}
      </div>

      {confirming && (
        <Modal onClose={busy ? undefined : () => setConfirming(false)} title="Confirm service charge" size="md">
          <ConfirmPanel
            question={`Set the breakfast service charge to ${money(amount)}?`}
            details={[
              "This is what the waitron collects for breakfast served in the room.",
              "Breakfasts already ticked keep the amount recorded at that time.",
              "The change is recorded in the Audit Trail.",
            ]}
            confirmLabel="Yes, save it"
            busyLabel="Saving..."
            busy={busy}
            error={confirming ? error : null}
            onBack={() => setConfirming(false)}
            onConfirm={save}
          />
        </Modal>
      )}
    </div>
  );
}
