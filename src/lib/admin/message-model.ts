import {
  customerQuietHours,
  TEXT_MAX,
  textPhone,
} from "../../../supabase/functions/_shared/admin-text-model.ts";
import {
  type Booking,
  bookingServiceName,
  type Data,
  formatAddress,
} from "./model.ts";
import { occupiedSessions, type Roster, sessionOf } from "./roster-model.ts";
export { customerQuietHours, TEXT_MAX, textPhone };
export type TextRecipient = {
  name: string;
  phone: string;
  type: "crew" | "customer";
  person_id?: string;
  customer_id?: string;
  booking_id?: string;
};
export type TextMessage = {
  id: string;
  recipient_name: string;
  phone: string;
  type: "crew" | "customer" | "other";
  body: string;
  status: "pending" | "sent" | "failed";
  error: string | null;
  twilio_sid: string | null;
  provider_status?: string;
  source?: string;
  sent_by?: string | null;
  booking_id?: string | null;
  person_id?: string | null;
  customer_id?: string | null;
  created_at: string;
  sent_at?: string | null;
  template?: string;
};
const times = {
  Morning: "8:00–10:30 am",
  Midday: "11:00 am–2:00 pm",
  Afternoon: "2:30–5:00 pm",
};
export function textSession(b: Booking) {
  const sessions = occupiedSessions(b);
  return sessions.length
    ? sessions.map((s) => s + " " + times[s]).join(" + ")
    : b.visit_time || "Time to confirm";
}
export function textDate(date: string) {
  const parsed = new Date(date + "T12:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) ||
    parsed.toISOString().slice(0, 10) !== date
  ) return "Date to confirm";
  return new Intl.DateTimeFormat("en-CA", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}
export function crewJobText(b: Booking) {
  return `LIVO job: ${bookingServiceName(b)}. ${textDate(b.visit_date)}, ${
    textSession(b)
  }. ${formatAddress(b) || "Address to confirm"}. Customer: ${
    b.customer_name.trim().split(/\s+/)[0] || "Customer"
  }. Notes: ${
    [b.access_notes, b.notes].filter(Boolean).join(" · ") || "None"
  }.`;
}
export function customerText(b: Booking, template: string) {
  const name = b.customer_name.trim().split(/\s+/)[0] || "there",
    when = `${textDate(b.visit_date)}, ${textSession(b)}`;
  return ({
    reminder:
      `Hi ${name}, a reminder from LIVO about your booking on ${when}. We look forward to seeing you.`,
    on_the_way:
      `Hi ${name}, your LIVO crew is on the way for your booking on ${when}.`,
    running_late:
      `Hi ${name}, your LIVO crew is running late for your booking on ${when}. We will update you with our arrival time.`,
    custom: "",
  } as Record<string, string>)[template] || "";
}
export function crewRecipients(jobs: Booking[], roster: Roster, data: Data) {
  const recipients: TextRecipient[] = [],
    skipped: string[] = [],
    seen = new Set<string>();
  for (const b of jobs) {
    const daily = b.team_id &&
      roster.daily.find((t) =>
        t.date === b.visit_date && t.team_id === b.team_id
      );
    const ids = daily
      ? roster.members.filter((m) =>
        m.date === b.visit_date && m.team_id === b.team_id
      ).map((m) => m.person_id)
      : b.crew_lead_id
      ? [b.crew_lead_id]
      : [];
    if (daily && daily.lead_id && !ids.includes(daily.lead_id)) {
      ids.push(daily.lead_id);
    }
    if (!ids.length) skipped.push(`${b.customer_name}: no crew assigned`);
    for (const id of ids) {
      const p = roster.people.find((p) => p.id === id) ||
        data.staff.find((p) => p.id === id);
      if (!p) {
        skipped.push("Crew member not found");
        continue;
      }
      const phone = textPhone(p.phone || "");
      if (!phone) {
        skipped.push(p.name + ": " + (p.phone ? "invalid phone" : "no phone"));
        continue;
      }
      if (seen.has(phone)) continue;
      seen.add(phone);
      recipients.push({
        name: p.name,
        phone,
        type: "crew",
        person_id: roster.people.some((person) => person.id === id)
          ? id
          : undefined,
        booking_id: jobs.length === 1 ? b.id : undefined,
      });
    }
  }
  return { recipients, skipped: [...new Set(skipped)] };
}
export function sessionJobs(
  jobs: Booking[],
  date: string,
  session: string,
  team?: string,
) {
  return jobs.filter((b) =>
    !b.archived_at && b.kind === "booking" && b.status !== "cancelled" &&
    b.visit_date === date && (!team || b.team_id === team) &&
    occupiedSessions(b).includes(
      session as ReturnType<typeof sessionOf> & string,
    )
  );
}
