import { careersToday, validateAvailableFrom } from "./careers-start.ts";
// Portable team contract. Preserve person UUIDs and skill IDs when moving to VORX.
export const TEAM_SCHEMA_VERSION = "team.v1";
export const TEAM_SOURCES = {
  livo_staff: "LIVO staff",
  careers_page: "Careers page",
  vorx: "VORX (later)",
} as const;
export const TEAM_SKILLS = [
  { id: "house", name: "House cleaning" },
  { id: "airbnb", name: "Airbnb turnover" },
  { id: "junk", name: "Junk removal" },
  { id: "construction", name: "Post-construction cleaning" },
  { id: "office", name: "Office & strata cleaning" },
  { id: "kitchen", name: "Restaurant & kitchen" },
  { id: "driver", name: "Driver" },
] as const;
export const WORK_DAYS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
// Worker availability only. Customer booking sessions stay in public-sessions/roster-model.
export const WORK_SESSIONS = [
  "Morning",
  "Afternoon",
  "Evening",
  "Overnight",
] as const;
export const WORK_SHIFT_HOURS: Record<typeof WORK_SESSIONS[number], string> = {
  Morning: "6 am–12 pm",
  Afternoon: "12–5 pm",
  Evening: "5–10 pm",
  Overnight: "10 pm–6 am",
};
export const WORK_SHIFT_HINT =
  "Kitchen, restaurant and office cleaning often happens in the evening or overnight.";
export function workerAvailability(value?: Availability | null): Availability {
  return {
    days: [...(value?.days || [])],
    sessions: [
      ...new Set(
        (value?.sessions || []).map((session) =>
          session === "Midday" ? "Afternoon" : session
        ),
      ),
    ],
  };
}
export function workerShiftLabel(session: string) {
  const name = session === "Midday" ? "Afternoon" : session;
  return name in WORK_SHIFT_HOURS
    ? name + " · " + WORK_SHIFT_HOURS[name as keyof typeof WORK_SHIFT_HOURS]
    : name;
}
export const APPLICATION_CONSENT =
  "LIVO will store your application, resume and photo to review your application. We delete it on request or if you're not hired within 12 months.";
export const CONSENT_VERSION = "careers-2026-12-v1";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export type Availability = { days: string[]; sessions: string[] };
export type PortablePerson = {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  role: "Lead" | "Crew";
  status: "staff" | "applicant";
  source: keyof typeof TEAM_SOURCES;
  active: boolean;
  skills: {
    id: string;
    name: string;
    trained_on: string | null;
    verified: boolean;
  }[];
  available_from?: string | null;
  availability: Availability;
  has_vehicle: boolean;
  has_drivers_license: boolean;
  photo_file: string | null;
};
export type ApplicationInput = {
  name: string;
  phone: string;
  email: string;
  city: string;
  skills: string[];
  available_from?: string | null;
  availability: Availability;
  has_vehicle: boolean;
  has_drivers_license: boolean;
  note: string;
  consent: boolean;
};
export function applicationPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10
    ? "+1" + digits
    : digits.length === 11 && digits.startsWith("1")
    ? "+" + digits
    : value.trim().startsWith("+")
    ? "+" + digits
    : digits;
}
export function validAvailability(
  value: unknown,
  required = false,
): value is Availability {
  if (!value || typeof value !== "object") return false;
  const a = value as Availability;
  return Array.isArray(a.days) && Array.isArray(a.sessions) &&
    a.days.length <= 7 && a.sessions.length <= WORK_SESSIONS.length &&
    a.days.every((d) => WORK_DAYS.includes(d as any)) &&
    a.sessions.every((s) => WORK_SESSIONS.includes(s as any)) &&
    (!required || (a.days.length > 0 && a.sessions.length > 0));
}
export function validateApplication(
  input: ApplicationInput,
  today = careersToday(),
) {
  if (!input.name?.trim() || input.name.trim().length > 120) {
    throw new Error("Enter your name (up to 120 characters).");
  }
  if (!/^\+[1-9]\d{7,14}$/.test(applicationPhone(input.phone || ""))) {
    throw new Error("Enter a valid phone number.");
  }
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email || "") ||
    input.email.length > 200
  ) throw new Error("Enter a valid email address.");
  if (!input.city?.trim() || input.city.trim().length > 120) {
    throw new Error("Enter your city.");
  }
  if (
    !Array.isArray(input.skills) || input.skills.length > 7 ||
    input.skills.some((id) => !TEAM_SKILLS.some((s) => s.id === id))
  ) throw new Error("Choose valid LIVO skills.");
  if (!validAvailability(input.availability, true)) {
    throw new Error("Choose at least one day and one worker shift.");
  }
  if (
    typeof input.has_vehicle !== "boolean" ||
    typeof input.has_drivers_license !== "boolean"
  ) {
    throw new Error(
      "Please choose Yes or No for vehicle and driver’s licence.",
    );
  }
  if (typeof input.note !== "string" || input.note.length > 2000) {
    throw new Error("Keep your note under 2,000 characters.");
  }
  if (input.consent !== true) {
    throw new Error("Consent is required to submit your application.");
  }
  return {
    ...input,
    // Preserve legacy payload shape so unchanged retries keep their existing hash.
    ...(input.available_from === undefined
      ? {}
      : { available_from: validateAvailableFrom(input.available_from, today) }),
    name: input.name.trim(),
    phone: applicationPhone(input.phone),
    email: input.email.trim().toLowerCase(),
    city: input.city.trim(),
    skills: [...new Set(input.skills)],
    availability: {
      days: [...new Set(input.availability.days)],
      sessions: [...new Set(input.availability.sessions)],
    },
  };
}
export function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function peopleCsv(people: PortablePerson[]) {
  const fields = [
    "id",
    "name",
    "phone",
    "email",
    "role",
    "status",
    "source",
    "active",
    "skills",
    "availability",
    "available_from",
  ];
  return "\uFEFF" + [
    fields,
    ...people.map((p) =>
      fields.map((key) =>
        ["skills", "availability"].includes(key)
          ? JSON.stringify((p as any)[key])
          : (p as any)[key]
      )
    ),
  ].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
