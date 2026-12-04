// Shared date-only contract: Vancouver calendar dates, with a clamped six-month limit.
export function careersToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"].map((type) =>
    parts.find((part) => part.type === type)!.value
  ).join("-");
}
export function careersDatePlus(today: string, days: number) {
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function careersStartMax(today: string) {
  const [year, month, day] = today.split("-").map(Number),
    first = new Date(Date.UTC(year, month - 1 + 6, 1, 12)),
    last = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12),
    );
  first.setUTCDate(Math.min(day, last.getUTCDate()));
  return first.toISOString().slice(0, 10);
}
export function validateAvailableFrom(
  value: unknown,
  today = careersToday(),
): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Choose a complete start date.");
  }
  const date = new Date(value + "T12:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) throw new Error("Choose a real start date.");
  if (value < today || value > careersStartMax(today)) {
    throw new Error("Choose a start date from today to six months from today.");
  }
  return value;
}
