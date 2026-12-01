// The Loyalty Program at the desk (backend phase-108): on a guest's folio,
// the member, joining, spending points on the Room bill, and the guest's
// answer to "Send me offers and news". Through lib/pms/http, so changes play
// the success and failure sounds like every other desk change.
import { http } from "../http";

export const fetchFolioLoyalty = async (folioId) => (await http.get(`/api/loyalty/folios/${folioId}`)).data;
export const joinLoyalty = async (folioId) => (await http.post(`/api/loyalty/folios/${folioId}/join`, {})).data;
export const redeemLoyaltyPoints = async (folioId, points) => (await http.post(`/api/loyalty/folios/${folioId}/redeem`, { points })).data;
export const undoLoyaltyRedemption = async (ledgerId) => (await http.post(`/api/loyalty/redemptions/${ledgerId}/undo`, {})).data;
export const setMarketingConsent = async (folioId, consent) => (await http.post(`/api/loyalty/folios/${folioId}/consent`, { consent })).data;
