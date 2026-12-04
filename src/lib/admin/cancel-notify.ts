import { db, demo } from "./data";

export async function notifyCancellation(
  id: string,
  enabled: boolean,
): Promise<string> {
  if (demo) return "Cancelled · no notices sent (example data)";
  if (!enabled) return "Cancelled · customer not notified";
  try {
    const { data, error } = await db.functions.invoke("admin-cancel-notify", {
      body: { booking_id: id },
      timeout: 20000,
    });
    if (error || !data) throw new Error("Notification service unavailable");
    if (data.already_notified)
      return "Cancelled · customer notices already recorded; not sent again";
    const label = (channel: unknown, name: string) => {
      const result = channel as { status?: string } | null;
      if (result?.status === "sent") return `${name} sent`;
      if (result?.status === "failed") return `${name} failed`;
      if (result?.status === "skipped")
        return `${name} skipped (no ${name === "text" ? "phone" : "email"})`;
      throw new Error("Invalid notification response");
    };
    return `Cancelled · ${label(data.sms, "text")} · ${label(data.email, "email")}${data.log_error ? " · notification log failed" : ""}`;
  } catch {
    // Cancellation is already saved. Never retry a provider request automatically.
    return "Cancelled · text failed · email failed (notification service unavailable)";
  }
}
