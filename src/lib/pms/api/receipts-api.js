// Printed receipts (owner, 2026-12-04; backend docs/PAYMENT-RECEIPTS-PLAN.md):
// one for any payment, refund or deposit, worked out on the server from the
// records as they stand. `ids` are the ids of one action's splits.
import { http } from "../http";

const list = (ids) => (Array.isArray(ids) ? ids : [ids]).filter(Boolean).join(",");

export const fetchPaymentReceipt = async (ids) => (await http.get(`/api/receipts/payments`, { params: { ids: list(ids) } })).data;

export const fetchNonGuestPaymentReceipt = async (ids) =>
  (await http.get(`/api/receipts/non-guest-payments`, { params: { ids: list(ids) } })).data;

export const fetchDepositReceipt = async (ids, refund = false) =>
  (await http.get(`/api/receipts/deposits`, { params: { ids: list(ids), refund: refund ? 1 : undefined } })).data;
