// Affiliates (backend phase-110; docs/AFFILIATES-PLAN.md): Head Office's
// Marketing > Affiliates tab, the desk's referral code, and the Accounting
// page's Affiliate Commissions tab. Reads through pmsRequest; changes
// through http, which plays the success and failure sounds.
import { pmsRequest } from "../client";
import { http } from "../http";

const change = async (method, url, body) => (await http[method](url, body)).data;

// Head Office.
export const fetchAffiliateSettings = () => pmsRequest("/api/hq/affiliates/settings");
export const updateAffiliateSettings = (payload) => change("patch", "/api/hq/affiliates/settings", payload);
export const fetchAffiliates = () => pmsRequest("/api/hq/affiliates");
export const fetchAffiliate = (id) => pmsRequest(`/api/hq/affiliates/${id}`);
export const createAffiliate = (payload) => change("post", "/api/hq/affiliates", payload);
export const updateAffiliate = (id, payload) => change("put", `/api/hq/affiliates/${id}`, payload);
export const fetchAffiliateReport = (query) => pmsRequest("/api/hq/affiliates/report", { query });
export const fetchAllAffiliateCommissions = (status) => pmsRequest("/api/hq/affiliates/commissions", { query: status ? { status } : undefined });

// The desk.
export const checkReferralCode = (code) => pmsRequest("/api/affiliates/reservations/check", { query: { code } });
export const setReservationReferralCode = (reservationId, code, reason) =>
  change("put", `/api/affiliates/reservations/${reservationId}/code`, { code: code || null, ...(reason ? { reason } : {}) });

// The branch accountant.
export const fetchCommissions = (status) => pmsRequest("/api/affiliates/commissions", { query: status ? { status } : undefined });
export const fetchCommission = (id) => pmsRequest(`/api/affiliates/commissions/${id}`);
export const approveCommission = (id) => change("post", `/api/affiliates/commissions/${id}/approve`, {});
export const voidCommission = (id, reason) => change("post", `/api/affiliates/commissions/${id}/void`, { reason });
export const fetchPayouts = () => pmsRequest("/api/affiliates/payouts");
export const recordPayout = (payload) => change("post", "/api/affiliates/payouts", payload);
export const undoPayout = (id) => change("post", `/api/affiliates/payouts/${id}/undo`, {});
