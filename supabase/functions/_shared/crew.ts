import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
export function serverDb() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export async function requireAdmin(req: Request) {
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Error("Admin session required.");
  const db = serverDb();
  const { data, error } = await db.auth.getUser(token);
  if (error || data.user?.app_metadata?.role !== "admin") {
    throw new Error("Admin session required.");
  }
  return { db, user: data.user };
}
export async function fingerprint(
  message: string,
  phone: string,
  lead: string,
) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([message, phone, lead])),
  );
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function sendClaimed(
  db: ReturnType<typeof serverDb>,
  key: string,
  staffId: string,
  bookingId: string | null,
  to: string,
  body: string,
) {
  if (!/^\+[1-9]\d{7,14}$/.test(to)) throw new Error("Crew phone is invalid.");
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"),
    token = Deno.env.get("TWILIO_AUTH_TOKEN"),
    from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) {
    throw new Error("Crew texting is not configured.");
  }
  const { data: claim, error } = await db.from("crew_sms_log").insert({
    dedupe_key: key,
    staff_id: staffId,
    booking_id: bookingId,
  }).select("id").single();
  if (error?.code === "23505") {
    const { data: existing, error: readError } = await db.from("crew_sms_log")
      .select("state,sent_at").eq("dedupe_key", key).single();
    if (!readError && existing?.state === "sent") {
      return existing.sent_at as string;
    }
    throw new Error(
      "This send is already processing or needs review. Check the SMS log before sending again.",
    );
  }
  if (error || !claim) throw new Error("Could not reserve crew text.");
  let response: Response;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + btoa(`${sid}:${token}`),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ From: from, To: to, Body: body }),
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch {
    await db.from("crew_sms_log").update({ state: "unknown" }).eq(
      "id",
      claim.id,
    );
    throw new Error(
      "Provider response was uncertain. Check the SMS log before trying another send.",
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.sid) {
    await db.from("crew_sms_log").update({
      state: response.status >= 500 || response.ok ? "unknown" : "failed",
    }).eq("id", claim.id);
    throw new Error(
      "Crew text was not confirmed. Check the SMS log and provider before retrying.",
    );
  }
  const sent_at = new Date().toISOString();
  const saved = await db.from("crew_sms_log").update({
    state: "sent",
    sent_at,
    provider_sid: result.sid,
  }).eq("id", claim.id).select("id").single();
  if (saved.error) {
    throw new Error(
      "Text accepted, but logging failed. Check the provider before sending again.",
    );
  }
  return sent_at;
}
