// Head Office's calls (2026-10-01: Head Office moved into the PMS from its
// own admin at /hq, and with it these, from lib/hq-api.js). Through the PMS
// session like every other call (pmsRequest): its token, renewal while
// someone is working, the "session has ended" prompt, and refusals as a
// PmsApiError carrying the server's own words.
import { pmsRequest } from "../client";
import { http } from "../http";

// Changes go through http, which plays the success and failure sounds, as
// every branch page's do (2026-11-12: Head Office was silent). Reads stay
// on pmsRequest.
const change = async (method, url, body) => (await http[method](url, body)).data;

export const fetchBranches = () => pmsRequest("/api/branches");

// Web Analytics (backend phase-96): one page of website bookings with the
// range's totals, and every booking in the range for the CSV.
export const fetchWebBookings = (query) => pmsRequest("/api/hq/web-analytics/bookings", { query });
export const fetchWebBookingsExport = (query) => pmsRequest("/api/hq/web-analytics/bookings/export", { query });

// Marketing: the Loyalty Program (backend phase-108).
export const fetchLoyaltySummary = () => pmsRequest("/api/hq/loyalty/summary");
export const fetchLoyaltySettings = () => pmsRequest("/api/hq/loyalty/settings");
export const updateLoyaltySettings = (payload) => change("patch", "/api/hq/loyalty/settings", payload);
export const createLoyaltyTier = (payload) => change("post", "/api/hq/loyalty/tiers", payload);
export const updateLoyaltyTier = (id, payload) => change("patch", `/api/hq/loyalty/tiers/${id}`, payload);
export const deleteLoyaltyTier = async (id) => (await http.delete(`/api/hq/loyalty/tiers/${id}`)).data;
export const fetchLoyaltyMembers = (query) => pmsRequest("/api/hq/loyalty/members", { query });
export const fetchLoyaltyMember = (id) => pmsRequest(`/api/hq/loyalty/members/${id}`);
export const adjustLoyaltyPoints = (id, payload) => change("post", `/api/hq/loyalty/members/${id}/adjust`, payload);
export const setLoyaltyMemberActive = (id, active) => change("post", `/api/hq/loyalty/members/${id}/active`, { active });

// Marketing: Email Marketing (backend phase-109).
export const fetchEmailOverview = () => pmsRequest("/api/hq/email/overview");
export const fetchEmailSettings = () => pmsRequest("/api/hq/email/settings");
export const updateEmailSettings = (payload) => change("patch", "/api/hq/email/settings", payload);
export const fetchEmailTemplates = () => pmsRequest("/api/hq/email/templates");
export const createEmailTemplate = (payload) => change("post", "/api/hq/email/templates", payload);
export const updateEmailTemplate = (id, payload) => change("put", `/api/hq/email/templates/${id}`, payload);
export const deleteEmailTemplate = async (id) => (await http.delete(`/api/hq/email/templates/${id}`)).data;
// A preview changes nothing, so it stays quiet (no success sound).
export const previewEmail = (payload) => pmsRequest("/api/hq/email/preview", { method: "POST", body: payload });
export const sendTestEmail = (payload) => change("post", "/api/hq/email/test", payload);
export const fetchEmailAudiences = () => pmsRequest("/api/hq/email/audiences");
export const previewEmailAudience = (filters) => pmsRequest("/api/hq/email/audiences/preview", { method: "POST", body: { filters } });
export const createEmailAudience = (payload) => change("post", "/api/hq/email/audiences", payload);
export const updateEmailAudience = (id, payload) => change("put", `/api/hq/email/audiences/${id}`, payload);
export const deleteEmailAudience = async (id) => (await http.delete(`/api/hq/email/audiences/${id}`)).data;
export const fetchEmailCampaigns = () => pmsRequest("/api/hq/email/campaigns");
export const fetchEmailCampaignRecipients = (id) => pmsRequest(`/api/hq/email/campaigns/${id}/recipients`);
export const createEmailCampaign = (payload) => change("post", "/api/hq/email/campaigns", payload);
export const updateEmailCampaign = (id, payload) => change("put", `/api/hq/email/campaigns/${id}`, payload);
export const scheduleEmailCampaign = (id, at) => change("post", `/api/hq/email/campaigns/${id}/schedule`, at ? { at } : {});
export const cancelEmailCampaign = (id) => change("post", `/api/hq/email/campaigns/${id}/cancel`, {});
export const deleteEmailCampaign = async (id) => (await http.delete(`/api/hq/email/campaigns/${id}`)).data;
export const fetchEmailAutomations = () => pmsRequest("/api/hq/email/automations");
export const saveEmailAutomation = (kind, payload) => change("put", `/api/hq/email/automations/${kind}`, payload);

export const fetchHqStaff = (branchId) => pmsRequest("/api/hq/staff", { query: { branch_id: branchId } });
export const createHqStaff = (payload) => change("post", "/api/hq/staff", payload);
export const updateHqStaff = (id, payload) => change("patch", `/api/hq/staff/${id}`, payload);
export const deactivateHqStaff = (id) => change("post", `/api/hq/staff/${id}/deactivate`, {});
export const reactivateHqStaff = (id) => change("post", `/api/hq/staff/${id}/reactivate`, {});
// Whether a username is free (one name, one account - owner, 2026-12-01).
export const checkHqStaffName = (username, excludeId) =>
  pmsRequest("/api/hq/staff/name-check", { query: { username, ...(excludeId ? { exclude_id: excludeId } : {}) } });

// Any branch's audit trail, or Head Office's own (branch_id "head_office").
export const fetchHqAuditLogs = (branchId, params = {}) => pmsRequest("/api/hq/audit-logs", { query: { branch_id: branchId, ...params } });
export const fetchHqAuditStaffOptions = (branchId) => pmsRequest("/api/hq/audit-logs/staff", { query: { branch_id: branchId } });
export const fetchHqAuditActionLabels = () => pmsRequest("/api/hq/audit-logs/actions");

// Critical (2026-10-01): every room out of order, at every branch.
export const fetchOutOfOrderRooms = () => pmsRequest("/api/hq/critical/out-of-order-rooms");
// Decision Support: the same rooms, ranked by the bookings they may have cost.
export const fetchOutOfOrderRanking = () => pmsRequest("/api/hq/decision-support/out-of-order-rooms");

// Metrics: one metric, every branch side by side.
export const fetchHqMetric = (metric, params = {}) => pmsRequest(`/api/hq/metrics/${encodeURIComponent(metric)}`, { query: params });
