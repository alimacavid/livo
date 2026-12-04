import { db, demo, guard } from "./data";
import {
  peopleCsv,
  TEAM_SCHEMA_VERSION,
  TEAM_SKILLS,
  WORK_SHIFT_HOURS,
  workerAvailability,
} from "../../../supabase/functions/_shared/team-schema";
import { zipStream } from "../../../supabase/functions/_shared/team-zip";
import type { Person, Roster } from "./roster-model";
export type Application = {
  id: string;
  person_id: string;
  claimed_skills: string[];
  note: string;
  created_at: string;
  consent_at?: string;
  ready_at: string | null;
  approved_at: string | null;
  processing_action?: string | null;
  resume_path: string;
  photo_path: string | null;
};
const DEMO_APPS = "livo-demo-applications";
export async function applications(): Promise<Application[]> {
  if (demo) return JSON.parse(sessionStorage.getItem(DEMO_APPS) || "[]");
  await guard();
  const all: Application[] = [];
  for (let start = 0;; start += 500) {
    const result = await db.from("team_applications").select("*").order(
      "created_at",
      { ascending: false },
    ).range(start, start + 499);
    if (result.error) {
      throw new Error(
        "Applications need the reviewed careers migration before they can load.",
      );
    }
    all.push(...result.data);
    if (result.data.length < 500) return all;
  }
}
async function invoke(name: string, body: unknown) {
  await guard();
  const result = await db.functions.invoke(name, { body });
  if (result.error) {
    let message = result.error.message;
    try {
      message = (await result.error.context.json()).error || message;
    } catch {}
    throw new Error(message);
  }
  return result.data;
}
export async function applicationAction(
  app: Application,
  action: string,
  requestId: string,
) {
  if (!demo) {
    return invoke("admin-careers", {
      application_id: app.id,
      action,
      request_id: requestId,
    });
  }
  if (action === "view") {
    return { links: { resume: null, photo: null }, demo: true };
  }
  const state = JSON.parse(
      sessionStorage.getItem("livo-admin-roster-v2") || "{}",
    ),
    person = state.people.find((p: Person) => p.id === app.person_id),
    all = await applications();
  if (action === "approve") {
    person.status = "staff";
    person.role = "Crew";
    person.active = false;
    person.skills = [];
    person.training_dates = {};
    const row = all.find((a) => a.id === app.id)!;
    row.approved_at = new Date().toISOString();
  } else {
    state.people = state.people.filter((p: Person) => p.id !== app.person_id);
    all.splice(all.findIndex((a) => a.id === app.id), 1);
  }
  sessionStorage.setItem("livo-admin-roster-v2", JSON.stringify(state));
  sessionStorage.setItem(DEMO_APPS, JSON.stringify(all));
  return { approved: action === "approve", deleted: action !== "approve" };
}
export function applicantSkills(app: Application | undefined) {
  return (app?.claimed_skills || []).map((id) =>
    TEAM_SKILLS.find((s) => s.id === id)?.name || id
  ).join(", ");
}
export async function exportTeam(state: Roster, includeApplicants: boolean) {
  let blob: Blob;
  if (!demo) {
    blob = await invoke("admin-team-export", {
      include_applicants: includeApplicants,
    });
    if (!(blob instanceof Blob)) {
      throw new Error("The team export did not return a ZIP.");
    }
  } else {
    const apps = await applications();
    const people = state.people.filter((p) =>
      p.status !== "applicant" || includeApplicants
    ).map((p) => ({
      id: p.id,
      name: p.name,
      phone: p.phone,
      role: p.role,
      active: p.active,
      status: p.status || "staff",
      source: p.source || "livo_staff",
      email: p.email || "",
      city: p.city || "",
      available_from: p.available_from || null,
      availability: workerAvailability(p.availability),
      has_vehicle: !!p.has_vehicle,
      has_drivers_license: !!p.has_drivers_license,
      photo_file: p.photo_url?.startsWith("data:image/")
        ? "photos/" + p.id + ".jpg"
        : null,
      skills: (p.status === "applicant"
        ? apps.find((a) =>
          a.person_id === p.id
        )?.claimed_skills || []
        : p.skills).map((id) => ({
          id,
          name: state.skills?.find((s) => s.id === id)?.name || id,
          trained_on: p.training_dates?.[id] || null,
          verified: !!p.training_dates?.[id],
        })),
    }));
    const encode = (s: string) => new TextEncoder().encode(s);
    const photos = people.filter((p) => p.photo_file).map((p) => {
      const url = state.people.find((person) => person.id === p.id)!.photo_url!,
        raw = atob(url.split(",")[1]);
      return {
        name: p.photo_file!,
        data: Uint8Array.from(raw, (c) => c.charCodeAt(0)),
      };
    });
    blob = await new Response(
      zipStream([
        {
          name: "people.json",
          data: encode(
            JSON.stringify(
              {
                schema_version: TEAM_SCHEMA_VERSION,
                worker_shift_hours: WORK_SHIFT_HOURS,
                people,
              },
              null,
              2,
            ),
          ),
        },
        { name: "people.csv", data: encode(peopleCsv(people as any)) },
        ...photos,
      ]),
    ).blob();
  }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url;
  a.download = "livo-team.zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
