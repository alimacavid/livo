import {
  json,
  removeApplication,
  requireAdmin,
  rpc,
  UUID,
} from "../_shared/careers.ts";
export async function handleAdminCareers(req: Request) {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let auth;
  try {
    auth = await requireAdmin(req);
  } catch {
    return json({ error: "Admin session required." }, 403);
  }
  try {
    const body = await req.json(),
      id = String(body.application_id || ""),
      token = String(body.request_id || "");
    if (
      !UUID.test(id) || !UUID.test(token) ||
      !["view", "approve", "reject", "delete_requested"].includes(body.action)
    ) return json({ error: "Choose an application and action." }, 400);
    const { db } = auth;
    const { data: app, error } = await db.from("team_applications").select("*")
      .eq("id", id).single();
    if (error || !app) return json({ error: "Application not found." }, 404);
    if (body.action === "view") {
      const links: Record<string, string | null> = {
        resume: null,
        photo: null,
      };
      for (
        const [key, path] of [["resume", app.resume_path], [
          "photo",
          app.photo_path,
        ]]
      ) {
        if (path) {
          const signed = await db.storage.from("careers-private")
            .createSignedUrl(path, 300, { download: key === "resume" });
          if (signed.error) {
            throw new Error("Private file could not be opened.");
          }
          links[key] = signed.data.signedUrl;
        }
      }
      return json({ links, expires_in: 300 });
    }
    if (body.action === "approve") {
      const claim = await rpc(db, "careers_claim_action", {
        p_id: id,
        p_action: "approve",
        p_token: token,
      });
      if (!claim) throw new Error("Application not found.");
      if (claim.approved_at) {
        return json({ person_id: claim.person_id, approved: true });
      }
      let path: string | null = null;
      if (claim.photo_path) {
        const photo = await db.storage.from("careers-private").download(
          claim.photo_path,
        );
        if (photo.error) {
          throw new Error("Applicant photo could not be copied.");
        }
        const ext = claim.photo_path.split(".").at(-1);
        if (!["jpg", "png", "webp"].includes(ext!)) {
          throw new Error("Invalid photo path.");
        }
        path = claim.promotion_photo_path;
        const copy = await db.storage.from("admin-people-photos").upload(
          path,
          photo.data,
          { contentType: photo.data.type, upsert: true },
        );
        if (copy.error) {
          throw new Error("Applicant photo could not be saved privately.");
        }
      }
      const person = await rpc(db, "careers_finish_approval", {
        p_id: id,
        p_token: token,
        p_photo_path: path,
      });
      return json({
        person_id: person,
        approved: true,
        message:
          "Crew profile created, inactive until LIVO training is recorded.",
      });
    }
    await removeApplication(
      db,
      id,
      token,
      body.action === "reject" ? "rejected" : "requested",
    );
    return json({ deleted: true });
  } catch (error) {
    return json({
      error: error instanceof Error
        ? error.message
        : "Could not process application.",
    }, 409);
  }
}
Deno.serve(handleAdminCareers);
