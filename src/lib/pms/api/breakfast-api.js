import { http } from "../http";

// The breakfast lines posted by the front office for a day, with the
// in-room service charge collected or not (owner, 2026-12-10).
export const fetchBreakfastServiceList = async (date) => {
  const response = await http.get("/api/breakfast/service-charges", { params: { date } });
  return response.data;
};

export const collectBreakfastService = async (folioItemId, roomNumber) => {
  const response = await http.post(
    `/api/breakfast/service-charges/${folioItemId}/rooms/${encodeURIComponent(roomNumber)}/collect`,
  );
  return response.data;
};

export const uncollectBreakfastService = async (folioItemId, roomNumber) => {
  const response = await http.delete(
    `/api/breakfast/service-charges/${folioItemId}/rooms/${encodeURIComponent(roomNumber)}/collect`,
  );
  return response.data;
};
