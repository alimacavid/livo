import { db, demo, guard } from "./data";
import { type TextMessage, type TextRecipient } from "./message-model";
const KEY = "livo-demo-text-messages";
export async function textLogs() {
  if (demo) {
    const stored = sessionStorage.getItem(KEY);
    if (stored) return JSON.parse(stored) as TextMessage[];
    return [{
      id: "demo-text-1",
      recipient_name: "Sam Example",
      phone: "+16045550111",
      type: "crew",
      body: "LIVO example job text. No real text was sent.",
      status: "sent",
      error: null,
      twilio_sid: null,
      created_at: new Date().toISOString(),
      source: "admin",
    }, {
      id: "demo-text-2",
      recipient_name: "Alex Example",
      phone: "+16045550101",
      type: "customer",
      body: "LIVO example reminder. No real text was sent.",
      status: "failed",
      error: "Example delivery failure. No text was sent.",
      twilio_sid: null,
      created_at: new Date(Date.now() - 60000).toISOString(),
      source: "admin",
    }] as TextMessage[];
  }
  if (!(await guard())) throw new Error("Admin session required.");
  const all: TextMessage[] = [];
  for (let start = 0;; start += 500) {
    const { data, error } = await db.from("text_messages").select("*").order(
      "created_at",
      { ascending: false },
    ).order("id", { ascending: false }).range(start, start + 499);
    if (error) {
      throw new Error(
        "Messages are not available yet. Please try again after setup.",
      );
    }
    all.push(...data);
    if (data.length < 500) return all;
  }
}
export async function textAction(body: Record<string, unknown>) {
  if (demo) {
    if (body.action === "history") return { imported: 0, next_cursor: null };
    const existing = await textLogs();
    const rows = (body.recipients as TextRecipient[]).map((r, i) => ({
      id: crypto.randomUUID(),
      recipient_name: r.name,
      ...r,
      body: body.body,
      status: sessionStorage.getItem("livo-demo-text-fail") === "1" && i === 0
        ? "failed"
        : "sent",
      error: sessionStorage.getItem("livo-demo-text-fail") === "1" && i === 0
        ? "Example provider failure. No text sent."
        : null,
      twilio_sid: null,
      booking_id: r.booking_id,
      source: "admin",
      created_at: new Date().toISOString(),
    })) as TextMessage[];
    sessionStorage.setItem(KEY, JSON.stringify([...rows, ...existing]));
    return { messages: rows };
  }
  if (!(await guard())) throw new Error("Admin session required.");
  const { data, error } = await db.functions.invoke("admin-texts", { body });
  if (error) {
    const payload = await error.context?.json?.().catch(() => null);
    throw new Error(
      payload?.error ||
        "Texting is unavailable. Check the connection and backend rollout.",
    );
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
