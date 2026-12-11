import LogBookPage from "@/components/pms/logbook/LogBookPage";

// The F&B log book (owner, 2026-12-11): the waitrons' own notes, separate
// from the front desk's. The server decides the book from the sign-in role.
export default function PmsFnbLogBookRoute() {
  return <LogBookPage title="F&B Log Book" department="fnb" />;
}
