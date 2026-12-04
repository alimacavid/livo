import { careersToday } from "../_shared/careers-start.ts";
import {
  allowedCareersOrigin,
  boundedForm,
  careersResponse,
  notifyApplication,
  rateHash,
  rpc,
  serverDb,
  sha256,
  UUID,
} from "../_shared/careers.ts";
import { validateApplication } from "../_shared/team-schema.ts";
import { uploadExtension, validateMagic } from "../_shared/careers-files.ts";
export async function handleApply(req: Request) {
  if (!allowedCareersOrigin(req.headers.get("origin"))) {
    return careersResponse(req, { error: "Use the LIVO careers page." }, 403);
  }
  if (req.method === "OPTIONS") return careersResponse(req, {});
  if (req.method !== "POST") {
    return careersResponse(req, { error: "Use POST." }, 405);
  }
  try {
    const form = await boundedForm(req);
    if (String(form.get("website") || "")) {
      return careersResponse(req, { accepted: true });
    }
    const id = String(form.get("request_id") || "");
    if (!UUID.test(id)) {
      throw new Error("Reload the application form before submitting.");
    }
    const input = validateApplication(
      JSON.parse(String(form.get("application") || "{}")),
      careersToday(),
    );
    const resume = form.get("resume"), photo = form.get("photo");
    if (!(resume instanceof File)) {
      throw new Error("Attach your PDF or Word resume.");
    }
    const resumeExt = uploadExtension(resume, "resume"),
      photoFile = photo instanceof File && photo.size ? photo : null,
      photoExt = photoFile ? uploadExtension(photoFile, "photo") : null;
    const resumeBytes = new Uint8Array(await resume.arrayBuffer()),
      photoBytes = photoFile
        ? new Uint8Array(await photoFile.arrayBuffer())
        : null;
    validateMagic(resumeBytes, resumeExt);
    if (photoBytes) validateMagic(photoBytes, photoExt!);
    const hash = await sha256(
        JSON.stringify(input) + "|" + await sha256(resumeBytes) + "|" +
          (photoBytes ? await sha256(photoBytes) : ""),
      ),
      db = serverDb();
    const existing = await db.from("team_applications").select(
      "id,payload_hash,ready_at",
    ).eq("id", id).maybeSingle();
    if (existing.error) {
      throw new Error("Careers is not available yet. Please try again later.");
    }
    if (
      existing.data?.payload_hash !== undefined &&
      existing.data.payload_hash !== hash
    ) throw new Error("This submission ID was already used. Reload the form.");
    if (existing.data?.ready_at) {
      return careersResponse(req, {
        accepted: true,
        reference: id.slice(0, 8).toUpperCase(),
      });
    }
    const ip = (req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0] || "").trim();
    if (!ip) throw new Error("Could not verify the request. Please try again.");
    for (
      const [key, limit, seconds] of [["ip:" + await rateHash(ip), 5, 3600], [
        "email:" + await rateHash(input.email),
        2,
        86400,
      ], ["global", 100, 86400]] as [string, number, number][]
    ) {
      if (
        !await rpc(db, "careers_consume_limit", {
          p_key: key,
          p_limit: limit,
          p_seconds: seconds,
        })
      ) {
        return careersResponse(req, {
          error: "Too many applications. Please try again later.",
        }, 429);
      }
    }
    const app = await rpc(db, "careers_create_draft", {
      p_id: id,
      p_hash: hash,
      p_profile: input,
      p_resume_ext: resumeExt,
      p_photo_ext: photoExt,
    });
    if (app.processing_action) {
      throw new Error(
        "This application is being processed. Please try again later.",
      );
    }
    for (
      const [path, bytes, type] of [
        [
          app.resume_path,
          resumeBytes,
          resumeExt === "pdf"
            ? "application/pdf"
            : resumeExt === "doc"
            ? "application/msword"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ],
        ...(photoBytes
          ? [[
            app.photo_path,
            photoBytes,
            photoExt === "jpg"
              ? "image/jpeg"
              : photoExt === "png"
              ? "image/png"
              : "image/webp",
          ]]
          : []),
      ] as [string, Uint8Array, string][]
    ) {
      const upload = await db.storage.from("careers-private").upload(
        path,
        bytes,
        { contentType: type, upsert: false },
      );
      if (
        upload.error && String(upload.error.statusCode) !== "409" &&
        !/already exists/i.test(upload.error.message)
      ) throw new Error("Upload interrupted. Your form is kept; please retry.");
    }
    await rpc(db, "careers_complete_upload", { p_id: id, p_hash: hash });
    // An alert problem never makes an accepted applicant resubmit or creates a second application.
    try {
      await notifyApplication(db, app, input);
    } catch {
      console.error("Careers admin alert pending; maintenance will retry.");
    }
    return careersResponse(req, {
      accepted: true,
      reference: id.slice(0, 8).toUpperCase(),
    });
  } catch (error) {
    return careersResponse(req, {
      error: error instanceof Error
        ? error.message
        : "Could not submit your application.",
    }, 400);
  }
}
Deno.serve(handleApply);
