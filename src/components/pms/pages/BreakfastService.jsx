"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/pms/Modal";
import ConfirmPanel from "@/components/pms/ConfirmPanel";
import TableScroll from "@/components/pms/TableScroll";
import { field, table } from "@/components/pms/ui";
import { addDaysISO, businessDateISO } from "@/lib/pms/dates";
import {
  collectBreakfastService,
  fetchBreakfastServiceList,
  uncollectBreakfastService,
} from "@/lib/pms/api/breakfast-api";

const money = (v) => `₦${Number(v || 0).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;
const day = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }) : "";

// F&B Sales' Breakfast tab (owner, 2026-12-10): the breakfast the front office
// posted for a day, per room. The waitron ticks that the in-room service
// charge was collected; a guest who came down to the restaurant is left
// unticked. A tick is never automatic — it opens a confirm step first.
export default function BreakfastService() {
  // Breakfast is charged against the NIGHT, and served the next morning:
  // the morning list is last night's breakfast, so that is the default.
  const [date, setDate] = useState(addDaysISO(businessDateISO(), -1));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(null); // { row, collect: boolean }
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setData(await fetchBreakfastServiceList(date));
    } catch (err) {
      setError(err.response?.data?.message || "Could not load breakfast.");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const ask = (row) => {
    setConfirmError(null);
    setPending({ row, collect: !row.collected });
  };

  const confirm = async () => {
    if (!pending) return;
    const { row, collect } = pending;
    try {
      setBusy(true);
      setConfirmError(null);
      if (collect) await collectBreakfastService(row.folio_item_id, row.room_number);
      else await uncollectBreakfastService(row.folio_item_id, row.room_number);
      setToast(
        collect
          ? `Recorded the ${money(data?.service_charge)} service charge for Room ${row.room_number || "—"}.`
          : `Removed the service charge tick for Room ${row.room_number || "—"}.`,
      );
      setPending(null);
      await load();
    } catch (err) {
      setConfirmError(err.response?.data?.message || "Could not save that tick.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full flex flex-col items-start gap-6">
      <div className="flex items-end gap-4 flex-wrap w-full">
        <label className="flex flex-col gap-1">
          <span className={field.label}>Night</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field.input} />
        </label>
        {data && (
          <p className="text-lg text-[color:var(--text-color)]/68 pb-3">
            Breakfast service charge: <strong>{money(data.service_charge)}</strong> a room
            {data.total_count > 0 ? ` · ${data.collected_count} of ${data.total_count} collected` : ""}
          </p>
        )}
      </div>

      {error && <div className="w-full rounded-xl border border-red-200 bg-red-50 p-4 text-xl text-red-700">{error}</div>}
      {toast && (
        <div className="w-full rounded-xl border border-green-200 bg-green-50 p-4 text-xl text-green-800" role="status">
          {toast}
        </div>
      )}

      <section className={table.card}>
        <div className="border-b border-(--accent-2) px-6 py-5">
          <h2 className="text-2xl font-semibold">Breakfast for the night of {day(date)}</h2>
          <p className="mt-1 text-lg text-[color:var(--text-color)]/68">
            This is the breakfast served the next morning. Tick a room when you collected the service charge for breakfast
            served in the room. A guest who came down to the restaurant is left unticked.
          </p>
        </div>
        {loading ? (
          <p className="px-6 py-10 text-center text-xl text-[color:var(--text-color)]/68">Loading…</p>
        ) : !data?.rows?.length ? (
          <p className="px-6 py-10 text-center text-xl text-[color:var(--text-color)]/68">No breakfast was charged for this night.</p>
        ) : (
          <TableScroll>
            <table className={table.el}>
              <thead>
                <tr className={table.headRow}>
                  <th className={`${table.th} ${table.stickyTh}`}>Room</th>
                  <th className={table.th}>Guest</th>
                  <th className={table.th}>Breakfast</th>
                  <th className={`${table.th} text-right`}>Service Charge</th>
                  <th className={table.th}>Collected</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={`${row.folio_item_id}-${row.room_number}`} className={table.row}>
                    <td className={`${table.td} ${table.stickyTd} font-semibold`}>{row.room_number || "—"}</td>
                    <td className={table.td}>{row.guest_name}</td>
                    <td className={`${table.td} text-[color:var(--text-color)]/68`}>{row.description}</td>
                    <td className={`${table.td} text-right font-semibold`}>
                      {money(row.collected ? (row.collected_amount ?? row.service_charge) : row.service_charge)}
                    </td>
                    <td className={table.td}>
                      <label className="inline-flex items-center gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.collected}
                          onChange={() => ask(row)}
                          className="h-5 w-5 accent-[color:var(--emphasis)]"
                        />
                        <span className="text-lg text-[color:var(--text-color)]/76">
                          {row.collected ? "Collected" : "Not collected"}
                        </span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>

      {pending && (
        <Modal onClose={busy ? undefined : () => setPending(null)} title="Confirm service charge" size="md">
          <ConfirmPanel
            question={
              pending.collect
                ? `Collect ${money(data?.service_charge)} from Room ${pending.row.room_number || "—"}?`
                : `Remove the tick for Room ${pending.row.room_number || "—"}?`
            }
            summary={[
              { label: "Guest", value: pending.row.guest_name },
              { label: "Room", value: pending.row.room_number || "—" },
              { label: "Service charge", value: money(pending.collect ? data?.service_charge : (pending.row.collected_amount ?? data?.service_charge)) },
            ]}
            details={[
              "Tick only when the money has actually been collected for breakfast served in the room.",
              "A guest who came down to the restaurant pays no service charge: leave them unticked.",
              "This is recorded in the Audit Trail; it is not added to the guest's bill.",
            ]}
            confirmLabel={pending.collect ? "Yes, I collected it" : "Yes, remove the tick"}
            busyLabel="Saving..."
            busy={busy}
            error={confirmError}
            onBack={() => setPending(null)}
            onConfirm={confirm}
          />
        </Modal>
      )}
    </div>
  );
}
