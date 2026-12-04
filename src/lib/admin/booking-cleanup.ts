import type { Booking } from "./model";

export function removable(
  booking: Pick<Booking, "status" | "visit_date">,
  today: string,
) {
  return (
    booking.status === "cancelled" ||
    (!!booking.visit_date && booking.visit_date < today)
  );
}
export function sortBookings(rows: Booking[], tab: string, order: string) {
  const key = (b: Booking) => (tab === "quotes" ? b.created_at : b.visit_date);
  return [...rows].sort(
    (a, b) =>
      (order === "oldest" ? 1 : -1) *
      (key(a).localeCompare(key(b)) ||
        a.visit_time.localeCompare(b.visit_time) ||
        a.id.localeCompare(b.id)),
  );
}
