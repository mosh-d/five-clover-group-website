"use client";

import { btn, field } from "./ui";

// The second step of a change (owner, 2026-10-01: "double confirmation ...
// and confirmation feedback or error feedback"). Says in words exactly what
// is about to happen, then waits for a Yes. A refusal from the server shows
// here, in the same place, with Back to fix whatever was wrong - nothing is
// ever left silently undone.
// `summary` ([{ label, value }]) lays out what is about to be saved, one fact
// per row - the check-in confirmation's room, stay, rate and payment.
export default function ConfirmPanel({ question, summary = [], details = [], confirmLabel, busyLabel, busy, danger = false, error, onBack, onConfirm, backLabel = "Back" }) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-2xl font-semibold text-(--text-color)">{question}</p>
      {summary.length > 0 && (
        <dl className="grid grid-cols-[minmax(10rem,auto)_1fr] max-sm:grid-cols-1 gap-x-6 gap-y-2 rounded-lg border border-(--accent-2) px-5 py-4">
          {summary.map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-lg font-semibold uppercase tracking-wide text-(--text-color)/68 max-sm:mt-2">{label}</dt>
              <dd className="text-xl font-semibold text-(--text-color) break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {details.length > 0 && (
        <ul className="flex flex-col gap-2 list-disc pl-6">
          {details.map((line) => (
            <li key={line} className="text-xl text-(--text-color)/68">{line}</li>
          ))}
        </ul>
      )}
      {error && <p className={field.error} role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onBack} disabled={busy} className={btn.secondary}>
          {backLabel}
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={danger ? btn.dangerSolid : btn.primary}>
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </div>
  );
}
