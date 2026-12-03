"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "./Modal";
import ConfirmPanel from "./ConfirmPanel";
import { btn, field, sectionTitle } from "./ui";
import { Tip } from "./Tip";
import { formatDate, formatDateTime, money } from "@/lib/pms/format";
import { PmsApiError } from "@/lib/pms/client";
import { fetchFolioLoyalty, joinLoyalty, redeemLoyaltyPoints, setMarketingConsent, undoLoyaltyRedemption } from "@/lib/pms/api/loyalty-api";

// The guest's Loyalty Program and email-offers answer, on their folio
// (owner, 2026-12-01; backend phase-108). Points are spent on the Room bill
// as a "Loyalty discount" line - never a payment - and can be given back
// while the bill is open. Every change is a dialog, asked twice.

const n = (v) => Number(v || 0).toLocaleString("en-NG");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const errorText = (err) => (err instanceof PmsApiError ? err.message : "Could not reach the server. Check your connection and try again.");

export default function LoyaltyPanel({ folio, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState(null);
  const [points, setPoints] = useState("");

  const load = useCallback(() => {
    fetchFolioLoyalty(folio.id)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, [folio.id]);
  // A charge or payment on the folio changes what points may pay: reload with it.
  useEffect(load, [load, folio.balance, folio.total_amount]);

  // Hidden while Head Office has the programme switched off, or this branch
  // doesn't take part (owner, 2026-12-03): the section shows nothing then.
  const on = data?.enabled && data?.takes_part;
  if (error) return <p className={field.error} role="alert">{error}</p>;
  if (!data || !on) return null;

  const open = (kind, extra = {}) => {
    setDialog({ kind, step: kind === "redeem" ? "form" : "confirm", ...extra });
    setDialogError(null);
    setPoints(kind === "redeem" && data.limit?.ok ? String(data.limit.maxPoints) : "");
  };
  const close = () => !busy && setDialog(null);
  const act = async (fn, done) => {
    try {
      setBusy(true);
      setDialogError(null);
      await fn();
      setDialog(null);
      load();
      onChanged?.(done);
    } catch (err) {
      setDialogError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const m = data.member;
  const wanted = Math.trunc(Number(points) || 0);
  const consentText = data.consent ? (data.consent.consent ? `Yes, since ${formatDate(data.consent.at)}` : `No, since ${formatDate(data.consent.at)}`) : "Not asked yet";

  return (
    <section className="flex flex-col gap-3 border-t border-(--accent-2) pt-6">
      <h3 className={sectionTitle}>
        {data.programme_name}
        <Tip id="folios.loyalty" />
      </h3>

      {!data.has_phone && <p className="text-lg text-(--text-color)/68">No phone on file: a member is found by phone.</p>}

      {data.has_phone && !m && (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-xl">Not a member yet.</p>
          {data.can_join && (
            <button type="button" className={btn.rowPrimary} onClick={() => open("join")}>
              Add to {data.programme_name}
            </button>
          )}
        </div>
      )}

      {m && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 text-xl">
            <span>
              <span className="font-semibold">{n(m.balance)} points</span> <span className="text-(--text-color)/68">(worth {money(m.value)})</span>
            </span>
            {m.tier && (
              <span>
                Tier: <span className="font-semibold">{m.tier.name}</span>
                {m.tier.perks && <span className="text-(--text-color)/68"> · {m.tier.perks}</span>}
              </span>
            )}
            {!m.is_active && <span className="text-sm font-bold uppercase px-2.5 py-1 rounded-full bg-gray-200 text-gray-700">Frozen by Head Office</span>}
          </div>
          {!m.confirmed && (
            // A website sign-up (backend phase-112): the desk checks what
            // they gave; they are confirmed when this stay checks out.
            <div className="rounded-xl border border-(--accent-2) bg-(--accent-2)/20 px-4 py-3 text-lg">
              <p className="font-semibold">
                Signed up on a website on {formatDate(m.joined_at)}
                <Tip id="loyalty.signup" />
              </p>
              {m.signup?.name && <p>Name given: {m.signup.name}</p>}
              {m.signup?.birthday && <p>Birthday given: {m.signup.birthday.day} {MONTHS[m.signup.birthday.month - 1]}{m.signup.birthday.year ? ` ${m.signup.birthday.year}` : ""}</p>}
              <p className="text-(--text-color)/68">Check these with the guest. They are confirmed, with any welcome bonus, when this stay checks out.</p>
            </div>
          )}
          {data.folio_open && m.is_active && m.confirmed && (
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className={btn.rowPrimary} disabled={!data.limit?.ok} onClick={() => open("redeem")}>
                Use Points
              </button>
              {!data.limit?.ok && data.limit?.reason && <span className="text-lg text-(--text-color)/68">{data.limit.reason}</span>}
              {data.limit?.ok && (
                <span className="text-lg text-(--text-color)/68">
                  Up to {n(data.limit.maxPoints)} points ({money(data.limit.maxValue)}) on this bill.
                </span>
              )}
            </div>
          )}
          {data.redemptions?.length > 0 && (
            <ul className="flex flex-col gap-2">
              {data.redemptions.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 text-lg">
                  <span>
                    {n(r.points)} points · {money(r.value)} off · {formatDateTime(r.created_at)}
                    {r.by_name ? ` by ${r.by_name}` : ""}
                  </span>
                  {r.undone ? (
                    <span className="text-sm font-bold uppercase px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">Given back</span>
                  ) : (
                    data.folio_open && (
                      <button type="button" className={btn.rowSecondary} onClick={() => open("undo", { redemption: r })}>
                        Give Back
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-xl">
        <span>
          Email offers: <span className="font-semibold">{consentText}</span>
          <Tip id="folios.consent" />
        </span>
        <button type="button" className={btn.rowSecondary} onClick={() => open("consent", { value: !(data.consent?.consent) })}>
          {data.consent?.consent ? "Guest Says No" : "Guest Says Yes"}
        </button>
      </div>

      {dialog && (
        <Modal
          title={dialog.kind === "redeem" ? "Use Points" : dialog.kind === "undo" ? "Give Points Back" : dialog.kind === "join" ? `Add to ${data.programme_name}` : "Email Offers"}
          onClose={close}
          size="sm"
          zIndex={1100}
        >
          {dialog.kind === "redeem" && dialog.step === "form" && (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!(wanted >= data.min_redeem_points)) setDialogError(`Use at least ${n(data.min_redeem_points)} points.`);
                else if (wanted > data.limit.maxPoints) setDialogError(`At most ${n(data.limit.maxPoints)} points can be used on this bill.`);
                else {
                  setDialogError(null);
                  setDialog({ ...dialog, step: "confirm" });
                }
              }}
            >
              {dialogError && <p className={field.error} role="alert">{dialogError}</p>}
              <p className="text-xl">
                {n(m.balance)} points held. Up to {n(data.limit.maxPoints)} can be used on this bill; each is worth {money(data.point_value)}.
              </p>
              <div className="flex flex-col gap-2">
                <label htmlFor="loyalty-redeem-points" className={field.label}>
                  Points to use
                  <Tip id="folios.loyaltyPoints" />
                </label>
                <input
                  id="loyalty-redeem-points"
                  type="number"
                  min={data.min_redeem_points}
                  max={data.limit.maxPoints}
                  step="1"
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                  className={field.input}
                />
                <p className={field.hint}>Takes {money(wanted * data.point_value)} off the Room bill.</p>
              </div>
              <button type="submit" className={`${btn.primary} self-start`}>Review</button>
            </form>
          )}
          {dialog.kind === "redeem" && dialog.step === "confirm" && (
            <ConfirmPanel
              question={`Use ${n(wanted)} points to take ${money(wanted * data.point_value)} off the Room bill?`}
              details={[`${n(m.balance)} → ${n(m.balance - wanted)} points.`, "It shows on the bill as a Loyalty discount. It can be given back while the bill is open."]}
              confirmLabel="Yes, use the points"
              busyLabel="Saving..."
              busy={busy}
              error={dialogError}
              onBack={() => setDialog({ ...dialog, step: "form" })}
              onConfirm={() => act(() => redeemLoyaltyPoints(folio.id, wanted), `Used ${n(wanted)} points: ${money(wanted * data.point_value)} off the Room bill.`)}
            />
          )}
          {dialog.kind === "undo" && (
            <ConfirmPanel
              question={`Give back ${n(dialog.redemption.points)} points?`}
              details={[`The ${money(dialog.redemption.value)} discount comes off the bill, so the Room bill goes up by that much.`, "The points return to the guest."]}
              confirmLabel="Yes, give them back"
              busyLabel="Saving..."
              danger
              busy={busy}
              error={dialogError}
              backLabel="Cancel"
              onBack={close}
              onConfirm={() => act(() => undoLoyaltyRedemption(dialog.redemption.id), `Gave back ${n(dialog.redemption.points)} points.`)}
            />
          )}
          {dialog.kind === "join" && (
            <ConfirmPanel
              question={`Add this guest to ${data.programme_name}?`}
              details={["They earn points on their room nights from this stay on, at every branch, found by their phone number."]}
              confirmLabel="Yes, add them"
              busyLabel="Adding..."
              busy={busy}
              error={dialogError}
              backLabel="Cancel"
              onBack={close}
              onConfirm={() => act(() => joinLoyalty(folio.id), `Added the guest to ${data.programme_name}.`)}
            />
          )}
          {dialog.kind === "consent" && (
            <ConfirmPanel
              question={dialog.value ? "Did the guest agree to receive offers and news by email?" : "Does the guest NOT want offers and news by email?"}
              details={[
                dialog.value ? "Ask them first. Offers go only to guests who said yes." : "They will get no offers by email until they say yes again.",
                "Their answer is kept with the date, for every branch.",
              ]}
              confirmLabel={dialog.value ? "Yes, they agreed" : "Yes, record No"}
              busyLabel="Saving..."
              busy={busy}
              error={dialogError}
              backLabel="Cancel"
              onBack={close}
              onConfirm={() => act(() => setMarketingConsent(folio.id, dialog.value), dialog.value ? "Recorded: the guest wants email offers." : "Recorded: the guest does not want email offers.")}
            />
          )}
        </Modal>
      )}
    </section>
  );
}
