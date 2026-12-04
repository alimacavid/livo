import { json, requireAdmin, sendClaimed } from "../_shared/crew.ts";
import {
  type CrewJob,
  nextDate,
  nightlyMessage,
  vancouverParts,
} from "../_shared/crew-message.ts";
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
    // Only the dedicated scheduler admin may invoke this bulk sender.
    if (auth.user.id !== Deno.env.get("CREW_SCHEDULER_USER_ID")) {
      return json({ error: "Scheduler admin required." }, 403);
    }
    const local = vancouverParts();
    if (local.hour !== 19) return json({ skipped: true });
    const date = nextDate(local.date), { db } = auth;
    const all = async (
      table: string,
      select: string,
      filter: (query: any) => any,
    ) => {
      const rows: any[] = [];
      for (let start = 0;; start += 500) {
        const { data, error } = await filter(db.from(table).select(select))
          .order("id").range(start, start + 499);
        if (error) throw new Error("Could not load next-day schedule.");
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    };
    const [staff, jobs] = await Promise.all([
      all("staff", "id,phone", (q) => q.eq("active", true)),
      all(
        "bookings",
        "id,kind,status,crew_lead_id,customer_name,visit_date,visit_time,session,session_length,address,unit,city,access_notes,items,sub_service,division",
        (q) =>
          q.eq("kind", "booking").neq("status", "cancelled").eq(
            "visit_date",
            date,
          ).not("crew_lead_id", "is", null),
      ),
    ]);
    let sent = 0;
    const failed: string[] = [];
    for (const lead of staff) {
      const assigned = jobs.filter((j) =>
        j.crew_lead_id === lead.id
      ) as CrewJob[];
      if (!assigned.length) continue; // Being assigned as a lead defines crew leads; role remains manager/supervisor/crew.
      try {
        await sendClaimed(
          db,
          `nightly:${date}:${lead.id}`,
          lead.id,
          null,
          lead.phone,
          nightlyMessage(date, assigned),
        );
        sent++;
      } catch {
        failed.push(lead.id);
      }
    }
    return json({ date, sent, failed }, failed.length ? 500 : 200);
  } catch {
    return json({ error: "Could not process next-day crew texts." }, 500);
  }
});
