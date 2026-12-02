"use client";

import { useState } from "react";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import { Tip } from "@/components/pms/Tip";
import { card } from "@/components/pms/ui";

// The on/off switch at the top of each Marketing part - the Loyalty Program,
// Email Marketing, Affiliates (owner, 2026-12-02: "each marketing module
// should be able to be switched on or off with a toggle"). Like every PMS
// change it is asked twice: the switch opens a dialog saying what happens,
// and only Yes changes it. `on` is null while the state is loading.
export default function ModuleSwitch({ name, on, tip, onText, offText, onToggle, onDone }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const next = !on;

  const confirm = async () => {
    try {
      setBusy(true);
      setError(null);
      await onToggle(next);
      setAsking(false);
      setBusy(false);
      onDone?.(`${name} is switched ${next ? "on" : "off"}.`);
    } catch (err) {
      setError(err?.message || "Could not reach the server. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <div className={`${card.surface} w-full p-5 flex flex-wrap items-center justify-between gap-4`}>
      <div className="min-w-0">
        <p className="text-2xl font-bold">
          {name} is {on == null ? "…" : on ? "on" : "off"}
          <Tip id={tip} />
        </p>
        {on != null && <p className="text-lg text-(--text-color)/68">{on ? onText : offText}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(on)}
        aria-label={`${name}: ${on ? "on" : "off"}`}
        disabled={on == null}
        onClick={() => {
          setError(null);
          setAsking(true);
        }}
        className={`relative inline-flex h-10 w-20 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:cursor-default ${on ? "bg-green-600" : "bg-gray-400"}`}
      >
        <span className={`inline-block h-8 w-8 rounded-full bg-white shadow transition-transform ${on ? "translate-x-11" : "translate-x-1"}`} />
      </button>
      {asking && (
        <Modal title={`Switch ${name} ${next ? "On" : "Off"}`} onClose={busy ? undefined : () => setAsking(false)} size="sm">
          <ConfirmPanel
            question={`Switch ${name} ${next ? "on" : "off"}?`}
            details={[next ? onText : offText]}
            confirmLabel={`Yes, switch it ${next ? "on" : "off"}`}
            busyLabel="Saving..."
            danger={!next}
            busy={busy}
            error={error}
            backLabel="Cancel"
            onBack={() => setAsking(false)}
            onConfirm={confirm}
          />
        </Modal>
      )}
    </div>
  );
}
