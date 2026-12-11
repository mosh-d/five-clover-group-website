// The front desk's log book (backend phase-99): notes for the next shift.
import { http } from "../http";

// { today, entries: [{ id, business_date, note, created_at, written_by, written_by_name, written_by_role, read_at, read_by, read_by_name }] }
// - the last 30 business days, newest first.
export const fetchLogBook = async (department) =>
  (await http.get(`/api/log-book`, { params: department ? { department } : undefined })).data;

// The sidebar badge: { unread } - notes someone else left that no one has read.
export const fetchLogBookCounts = async (department) =>
  (await http.get(`/api/log-book/counts`, { params: department ? { department } : undefined })).data;

export const writeLogBookNote = async (note, department) =>
  (await http.post(`/api/log-book`, { note, ...(department ? { department } : {}) })).data;

export const markLogBookNoteRead = async (id) => (await http.post(`/api/log-book/${id}/read`, {})).data;
