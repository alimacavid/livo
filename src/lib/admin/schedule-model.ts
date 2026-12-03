import { DIVISIONS } from "../../data/services";
import type { Booking } from "./model";
export const WINDOWS = [
  ...new Set(DIVISIONS.flatMap((d) => d.times.map((t) => t.id))),
];
export type SlotRule = {
  date: string;
  time_window: string;
  capacity: number | null;
  blocked: boolean;
  internal_note: string;
};
export type SlotSetting = { teams_available: number };
export function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function weekStart(date: string) {
  return addDays(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7));
}
export function slotState(
  date: string,
  window: string,
  bookings: Booking[],
  rules: SlotRule[],
  settings: SlotSetting,
) {
  const rule = rules.find((r) => r.date === date && r.time_window === window);
  const capacity = rule?.capacity ??
    settings.teams_available ?? 1;
  const jobs = bookings.filter((b) =>
    b.kind === "booking" && b.status !== "cancelled" && b.visit_date === date &&
    b.visit_time === window
  );
  const left = Math.max(0, capacity - jobs.length);
  return {
    rule,
    capacity,
    jobs,
    left,
    color: rule?.blocked
      ? "blocked"
      : !left
      ? "full"
      : left === 1
      ? "last"
      : "open",
  };
}

export type BlockPeriod = "morning" | "afternoon" | "day";
export function blockWindows(period: BlockPeriod) {
  return period === "day"
    ? WINDOWS
    : [period === "morning" ? "Morning" : "Afternoon"];
}
