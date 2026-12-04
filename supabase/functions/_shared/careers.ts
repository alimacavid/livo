import { json, requireAdmin, serverDb } from "./crew.ts";
import type { ApplicationInput } from "./team-schema.ts";
export { json, requireAdmin, serverDb };
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function allowedCareersOrigin(origin: string | null) {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.protocol === "https:" &&
      ([
        "livoland.com",
        "www.livoland.com",
        "darling-marigold-ff0def.netlify.app",
      ].includes(u.hostname) ||
        /^deploy-preview-\d+--darling-marigold-ff0def\.netlify\.app$/.test(
          u.hostname,
        ));
  } catch {
    return false;
  }
}
export function careersResponse(req: Request, value: unknown, status = 200) {
  const response = json(value, status);
  const origin = req.headers.get("origin");
  response.headers.set(
    "Access-Control-Allow-Origin",
    allowedCareersOrigin(origin) ? origin! : "https://livoland.com",
  );
  response.headers.set("Vary", "Origin");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export async function boundedForm(req: Request) {
  const max = 11 * 1024 * 1024;
  if (Number(req.headers.get("content-length")) > max) {
    throw new Error(
      "Uploads are too large. Each file must be 5 MB or smaller.",
    );
  }
  const reader = req.body?.getReader();
  if (!reader) throw new Error("Application required.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > max) {
        await reader.cancel();
        throw new Error(
          "Uploads are too large. Each file must be 5 MB or smaller.",
        );
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(
    new Blob(chunks.map((chunk) => new Uint8Array(chunk).buffer)),
    { headers: { "Content-Type": req.headers.get("content-type") || "" } },
  ).formData();
}
export async function sha256(value: string | Uint8Array) {
  const data = typeof value === "string"
    ? new TextEncoder().encode(value)
    : value;
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new Uint8Array(data).buffer,
  );
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function rateHash(value: string) {
  const salt = Deno.env.get("CAREERS_RATE_SALT");
  if (!salt || salt.length < 32) {
    throw new Error("Applications are temporarily unavailable. Please try again later.");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(salt),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return [
    ...new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)),
    ),
  ].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function rpc(
  db: any,
  name: string,
  args: Record<string, unknown>,
) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message || "Application operation failed.");
  return data;
}
export async function allRows(
  db: any,
  table: string,
  columns = "*",
  configure = (q: any) => q,
) {
  const rows: any[] = [];
  for (let start = 0;; start += 500) {
    const { data, error } = await configure(
      db.from(table).select(columns).order("id"),
    ).range(start, start + 499);
    if (error) throw new Error("Could not read " + table);
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export function careersSms(name: string, city: string, id: string) {
  const clean = (v: string, max: number) =>
    v.normalize("NFD").replace(/\p{M}/gu, "").replace(
      /[^a-zA-Z0-9 .,'@/#()-]/g,
      " ",
    ).replace(/\s+/g, " ").trim().slice(0, max);
  return `LIVO careers: ${clean(name, 45)}, ${clean(city, 28)}. Application #${
    id.slice(0, 8).toUpperCase()
  }. Review in Admin - People.`.slice(0, 160);
}
const escape = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]!),
  );
async function sendAlert(channel: string, app: any, profile: any) {
  if (channel === "sms") {
    const sid = Deno.env.get("TWILIO_ACCOUNT_SID"),
      token = Deno.env.get("TWILIO_AUTH_TOKEN"),
      from = Deno.env.get("TWILIO_FROM"),
      to = Deno.env.get("LIVO_ALERT_PHONE");
    if (!sid || !token || !from || !to) throw new Error("not_configured");
    return fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + btoa(sid + ":" + token),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: to,
          From: from,
          Body: careersSms(profile.name, profile.city, app.id),
        }),
        signal: AbortSignal.timeout(12000),
      },
    );
  }
  const key = Deno.env.get("RESEND_API_KEY"),
    from = Deno.env.get("RESEND_FROM"),
    to = Deno.env.get("LIVO_ALERT_EMAIL");
  if (!key || !from || !to) throw new Error("not_configured");
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      "Idempotency-Key": "careers-" + app.id,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "LIVO careers application #" + app.id.slice(0, 8).toUpperCase(),
      html: `<h1>New careers application</h1><p>${escape(profile.name)} · ${
        escape(profile.city)
      }</p><p>${escape(profile.email)} · ${
        escape(profile.phone)
      }</p><p>Claimed skills: ${
        escape((app.claimed_skills || []).join(", ") || "Training requested")
      }</p><p><a href="https://livoland.com/admin/people?application=${app.id}">Review privately in People</a></p>`,
    }),
    signal: AbortSignal.timeout(12000),
  });
}
export async function notifyApplication(db: any, app: any, profile: any) {
  for (const channel of ["sms", "email"]) {
    const claim = await db.from("careers_alert_events").insert({
      application_id: app.id,
      channel,
      state: "sending",
    }).select("channel").maybeSingle();
    if (claim.error) {
      if (claim.error.code !== "23505") {
        throw new Error("Could not record admin alert.");
      }
      const retry = await db.from("careers_alert_events").update({
        state: "sending",
        attempted_at: new Date().toISOString(),
      }).eq("application_id", app.id).eq("channel", channel).eq(
        "state",
        "failed",
      ).select("channel").maybeSingle();
      if (retry.error || !retry.data) continue;
    }
    let state = "unknown", errorCode: string | null = null;
    try {
      const response = await sendAlert(channel, app, profile);
      state = response.ok ? "sent" : "failed";
      errorCode = response.ok ? null : "provider_" + response.status;
    } catch (error) {
      state = error instanceof Error && error.message === "not_configured"
        ? "failed"
        : "unknown";
      errorCode = state === "failed" ? "not_configured" : "delivery_unknown";
    }
    const saved = await db.from("careers_alert_events").update({
      state,
      error_code: errorCode,
      sent_at: state === "sent" ? new Date().toISOString() : null,
    }).eq("application_id", app.id).eq("channel", channel);
    if (saved.error) throw new Error("Could not record admin alert result.");
  }
}
export async function removeApplication(
  db: any,
  id: string,
  token: string,
  reason: string,
) {
  const app = await rpc(db, "careers_claim_action", {
    p_id: id,
    p_action: "delete",
    p_token: token,
    p_reason: reason,
  });
  if (!app) return;
  const files = [app.resume_path, app.photo_path].filter(Boolean);
  if (files.length) {
    const result = await db.storage.from("careers-private").remove(files);
    if (result.error) {
      throw new Error(
        "Private files could not be removed. Deletion is pending; retry.",
      );
    }
  }
  const { data: person, error } = await db.from("people").select("photo_path")
    .eq("id", app.person_id).single();
  if (error) throw new Error("Could not read applicant photo.");
  const profilePhotos = [
    ...new Set([person.photo_path, app.promotion_photo_path].filter(Boolean)),
  ];
  if (profilePhotos.length) {
    const result = await db.storage.from("admin-people-photos").remove(
      profilePhotos,
    );
    if (result.error) {
      throw new Error("Person photo could not be removed. Retry deletion.");
    }
  }
  await rpc(db, "careers_finish_deletion", { p_id: id, p_token: token });
}
