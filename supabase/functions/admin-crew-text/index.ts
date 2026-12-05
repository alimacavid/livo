import {
  fingerprint,
  json,
  requireAdmin,
  sendClaimed,
} from "../_shared/crew.ts";
import { type CrewJob, crewMessage } from "../_shared/crew-message.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let auth;
  try {
    auth = await requireAdmin(req);
  } catch {
    return json({ error: "Admin session required." }, 403);
  }
  try {
    const body = await req.json();
    if (
      !["preview", "send"].includes(body.action) ||
      !/^[0-9a-f-]{36}$/i.test(body.booking_id || "")
    ) return json({ error: "Choose a booking and action." }, 400);
    const { db } = auth;
    const { data: booking, error } = await db.from("bookings").select("*").eq(
      "id",
      body.booking_id,
    ).single();
    if (
      error || !booking || booking.kind !== "booking" ||
      booking.status === "cancelled" || !booking.crew_lead_id
    ) return json({ error: "Choose an active booking with a crew lead." }, 400);
    const { data: lead, error: staffError } = await db.from("staff").select(
      "id,phone,active",
    ).eq("id", booking.crew_lead_id).single();
    if (staffError || !lead?.active) {
      return json({ error: "Choose an active crew lead." }, 400);
    }
    const message = crewMessage(booking as CrewJob),
      hash = await fingerprint(message, lead.phone, lead.id);
    if (body.action === "preview") {
      return json({ message, phone: lead.phone, fingerprint: hash });
    }
    if (body.fingerprint !== hash) {
      return json({
        error: "Booking or crew details changed. Preview the text again.",
      }, 409);
    }
    if (!/^[0-9a-f-]{36}$/i.test(body.request_id || "")) {
      return json({ error: "A send request ID is required." }, 400);
    }
    const sent_at = await sendClaimed(
      db,
      `job:${booking.id}:${lead.id}:${hash}:${body.request_id}`,
      lead.id,
      booking.id,
      lead.phone,
      message,
    );
    const saved = await db.from("bookings").update({
      crew_notified_at: sent_at,
    }).eq("id", booking.id).select("id").single();
    if (saved.error) {
      return json({
        error:
          "Text accepted, but booking timestamp could not be saved. Retry this same request to repair it.",
      }, 500);
    }
    return json({ sent_at });
  } catch (e) {
    return json({
      error: e instanceof Error ? e.message : "Could not send crew text.",
    }, 500);
  }
});
