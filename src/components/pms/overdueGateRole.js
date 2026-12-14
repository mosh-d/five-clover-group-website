// The 4pm check-out lock belongs to the receptionist's own desk. Managers,
// Head Office and the developer must never be locked out of the system by it.
export const shouldShowOverdueCheckoutsGate = (realRole) => realRole === "receptionist";
