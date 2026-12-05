import {
  json,
  notifyApplication,
  removeApplication,
  requireAdmin,
  rpc,
  serverDb,
  sha256,
} from "../_shared/careers.ts";
export async function handleCareersMaintenance(req: Request) {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let db;
  try {
    const secret = Deno.env.get("CAREERS_RETENTION_SECRET"),
      token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
    if (
      secret && secret.length >= 32 && token &&
      await sha256(token) === await sha256(secret)
    ) {
      db = serverDb();
    } else db = (await requireAdmin(req)).db;
  } catch {
    return json({ error: "Admin or maintenance authorization required." }, 403);
  }
  try {
    const now = Date.now(),
      deadline = now + 90000,
      cutoff = await db.rpc("careers_retention_candidates");
    if (cutoff.error) throw new Error("Could not read retention candidates.");
    let deleted = 0, failed = 0, photos = 0;
    for (const app of cutoff.data || []) {
      if (Date.now() > deadline) break;
      try {
        const token = app.processing_token || crypto.randomUUID();
        await removeApplication(
          db,
          app.id,
          token,
          app.deletion_reason || (!app.ready_at ? "upload_failed" : "expired"),
        );
        deleted++;
      } catch {
        failed++;
      }
    }
    const alerts = await db.rpc("careers_alert_candidates");
    if (alerts.error) throw new Error("Could not read pending alerts.");
    for (const app of (alerts.data || []).slice(0, 3)) {
      if (Date.now() > deadline) break;
      const profile = await db.from("people").select("name,city,email,phone")
        .eq("id", app.person_id).single();
      if (profile.data) {
        try {
          await notifyApplication(db, app, profile.data);
        } catch {
          failed++;
        }
      }
    }

    const queue = await db.from("team_photo_cleanup").select("path").lt(
      "queued_at",
      new Date(Date.now() - 3600000).toISOString(),
    ).order(
      "queued_at",
    ).limit(100);
    if (queue.error) throw new Error("Could not read photo cleanup.");
    for (const row of queue.data || []) {
      if (Date.now() > deadline) break;
      const used = await db.from("people").select("id").eq(
        "photo_path",
        row.path,
      ).limit(1);
      if (used.error) {
        failed++;
        continue;
      }
      if (used.data?.length) {
        await db.from("team_photo_cleanup").delete().eq("path", row.path);
        continue;
      }
      const removed = await db.storage.from("admin-people-photos").remove([
        row.path,
      ]);
      if (removed.error) {
        failed++;
        continue;
      }
      const saved = await db.from("team_photo_cleanup").delete().eq(
        "path",
        row.path,
      );
      if (saved.error) failed++;
      else photos++;
    }
    await rpc(db, "careers_cleanup_limits", {});
    return json({ deleted, photos, failed, elapsed_ms: Date.now() - now });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Maintenance failed.",
    }, 500);
  }
}
Deno.serve(handleCareersMaintenance);
