import { allRows, json, requireAdmin } from "../_shared/careers.ts";
import {
  peopleCsv,
  type PortablePerson,
  TEAM_SCHEMA_VERSION,
  TEAM_SKILLS,
  WORK_SHIFT_HOURS,
  workerAvailability,
} from "../_shared/team-schema.ts";
import { type ZipEntry, zipStream } from "../_shared/team-zip.ts";
export async function handleTeamExport(req: Request) {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let db: any;
  try {
    db = (await requireAdmin(req)).db;
  } catch {
    return json({ error: "Admin session required." }, 403);
  }
  try {
    const body = await req.json();
    if (typeof body.include_applicants !== "boolean") {
      return json({ error: "Choose whether to include applicants." }, 400);
    }
    const people = await allRows(db, "people"),
      apps = await allRows(db, "team_applications"),
      skills = await allRows(db, "admin_skills", "id,name");
    const training: any[] = [];
    for (let start = 0;; start += 500) {
      const rows = await db.from("person_skill_tags").select(
        "person_id,skill_id,trained_on",
      ).order("person_id").order("skill_id").range(start, start + 499);
      if (rows.error) throw new Error("Could not read training dates.");
      training.push(...rows.data);
      if (rows.data.length < 500) break;
    }
    const selected = people.filter((p) =>
      p.status !== "applicant" ||
      (body.include_applicants && apps.some((a) =>
        a.person_id === p.id && a.ready_at && !a.processing_action
      ))
    );
    const photos: {
        id: string;
        bucket: string;
        path: string;
        filename: string;
      }[] = [],
      records: PortablePerson[] = [];
    for (const person of selected) {
      const app = apps.find((a) => a.person_id === person.id),
        isApplicant = person.status === "applicant",
        path = isApplicant ? app?.photo_path : person.photo_path;
      let filename: string | null = null;
      if (path) {
        const ext = String(path).split(".").at(-1)?.toLowerCase();
        if (
          !["jpg", "png", "webp"].includes(ext || "") ||
          !String(path).startsWith(person.id + "/")
        ) throw new Error("Invalid private photo path.");
        filename = `photos/${person.id}.${ext}`;
        photos.push({
          id: person.id,
          bucket: isApplicant ? "careers-private" : "admin-people-photos",
          path,
          filename,
        });
      }
      const verified = training.filter((t) => t.person_id === person.id).map(
        (t) => ({
          id: t.skill_id,
          name: skills.find((s) => s.id === t.skill_id)?.name || t.skill_id,
          trained_on: t.trained_on || null,
          verified: !!t.trained_on,
        }),
      );
      records.push({
        id: person.id,
        name: person.name,
        phone: person.phone,
        email: person.email || "",
        city: person.city || "",
        role: person.role,
        status: isApplicant ? "applicant" : "staff",
        source: person.source || "livo_staff",
        active: !!person.active,
        skills: isApplicant
          ? (app?.claimed_skills || []).map((id: string) => ({
            id,
            name: TEAM_SKILLS.find((s) => s.id === id)?.name || id,
            trained_on: null,
            verified: false,
          }))
          : verified,
        available_from: person.available_from || null,
        availability: workerAvailability(person.availability),
        has_vehicle: !!person.has_vehicle,
        has_drivers_license: !!person.has_drivers_license,
        photo_file: filename,
      });
    }
    async function* entries(): AsyncGenerator<ZipEntry> {
      const encode = (value: string) => new TextEncoder().encode(value);
      yield {
        name: "people.json",
        data: encode(
          JSON.stringify(
            {
              schema_version: TEAM_SCHEMA_VERSION,
              exported_at: new Date().toISOString(),
              worker_shift_hours: WORK_SHIFT_HOURS,
              people: records,
            },
            null,
            2,
          ),
        ),
      };
      yield { name: "people.csv", data: encode(peopleCsv(records)) };
      for (const photo of photos) {
        const result = await db.storage.from(photo.bucket).download(photo.path);
        if (result.error) {
          throw new Error(
            "A private photo could not be exported. Retry the export.",
          );
        }
        yield {
          name: photo.filename,
          data: new Uint8Array(await result.data.arrayBuffer()),
        };
      }
    }
    return new Response(zipStream(entries()), {
      headers: {
        ...Object.fromEntries(json({}).headers),
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="livo-team.zip"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Could not export team.",
    }, 500);
  }
}
Deno.serve(handleTeamExport);
