import {formatAddress} from './address.ts';
export type CrewJob = {
  id: string;
  kind: string;
  status: string;
  crew_lead_id: string | null;
  customer_name: string;
  visit_date: string;
  visit_time: string;
  session?: string | null;
  session_length?: number;
  address: string | null;
  unit?: string | null;
  city?: string | null;
  access_notes: string | null;
  items: unknown;
  sub_service?: string;
  division?: string;
  crew_notified_at?: string | null;
};
const clean = (s: unknown) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "";
export function crewWindow(job: CrewJob) {
  if (
    job.session === "Evening" || (!job.session && job.visit_time === "Evening")
  ) return "Evening (old)";
  if (job.session === null) return "Time to confirm";
  const current = ["Morning", "Midday", "Afternoon"],
    start = current.indexOf(job.session || job.visit_time),
    length = job.session_length ?? 1;
  if (start >= 0 && start + length <= 3) {
    return current.slice(start, start + length).join(" + ");
  }
  return clean(job.session) || clean(job.visit_time);
}
export function service(job: CrewJob) {
  const items = Array.isArray(job.items) ? job.items : [job.items];
  const item = items.find((i) =>
    i && typeof i === "object" && clean(i.svcName || i.name) &&
    !["Travel fee", "Admin price adjustment"].includes(
      clean(i.svcName || i.name),
    )
  );
  return clean(item?.svcName || item?.name) || clean(job.sub_service) ||
    clean(job.division) || "Service";
}
export function dayDate(date: string) {
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-CA", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function crewMessage(job: CrewJob) {
  const names = clean(job.customer_name).split(" ");
  const customer = names[0] +
    (names.length > 1 ? " " + names[names.length - 1][0] : "");
  return `LIVO job: ${service(job)}, ${dayDate(job.visit_date)}, ${
    crewWindow(job)
  }. ${
    clean(formatAddress(job)) || "Address not provided"
  }. Customer: ${customer}. Access: ${
    clean(job.access_notes) || "None"
  }. Reply OK to confirm.`;
}
export function vancouverParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
  };
}
export function nextDate(date: string) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export function area(address: string | null) {
  const cities = [
    "Port Coquitlam",
    "Coquitlam",
    "Port Moody",
    "Burnaby",
    "New Westminster",
    "Maple Ridge",
    "Pitt Meadows",
    "North Vancouver",
    "West Vancouver",
    "Vancouver",
    "Surrey",
    "Richmond",
    "Delta",
    "Langley",
    "Abbotsford",
    "Mission",
    "White Rock",
    "Tsawwassen",
    "Chilliwack",
    "Bowen Island",
    "Lions Bay",
    "Anmore",
    "Belcarra",
  ];
  return cities.sort((a, b) => b.length - a.length).find((city) =>
    new RegExp(`(?:^|[,\\s])${city}(?:$|[,\\s])`, "i").test(address || "")
  ) || "Area not provided";
}
export function nightlyMessage(date: string, jobs: CrewJob[]) {
  const order = [
    "Morning",
    "Early Turnover",
    "Standard Turnover",
    "Midday",
    "Late Turnover",
    "Afternoon",
    "Evening (old)",
    "Agree a visit time",
  ];
  return `LIVO jobs for ${dayDate(date)}:\n` +
    [...jobs].sort((a, b) =>
      (order.includes(crewWindow(a).split(" + ")[0])
          ? order.indexOf(crewWindow(a).split(" + ")[0])
          : 99) -
        (order.includes(crewWindow(b).split(" + ")[0])
          ? order.indexOf(crewWindow(b).split(" + ")[0])
          : 99) ||
      a.id.localeCompare(b.id)
    ).map((j) => `${crewWindow(j)} · ${service(j)} · ${j.city || area(j.address)}`)
      .join("\n");
}
