import { bookingServiceName, type Booking } from "./model.ts";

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

// Quote every cell and neutralize spreadsheet formulas in customer-controlled text.
export function archiveCsv(rows: Booking[]) {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [["date", "customer", "service", "total", "status", "paid"], ...rows.map(b =>
    [b.visit_date, b.customer_name, bookingServiceName(b), b.total, b.status,
     b.is_paid === true ? "Paid" : b.is_paid === false ? "Unpaid" : "Unknown"])]
    .map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
