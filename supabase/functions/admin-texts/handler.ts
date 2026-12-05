import {
  customerQuietHours,
  providerState,
  validateText,
} from "../_shared/admin-text-model.ts";
export type Recipient = {
  name: string;
  phone: string;
  type: "crew" | "customer";
  booking_id?: string;
  person_id?: string;
  customer_id?: string;
};
export type TextRow = Recipient & {
  id: string;
  status: string;
  body: string;
  twilio_sid?: string;
  error?: string;
};
export type TextPorts = {
  authorize(req: Request): Promise<string>;
  resolve(input: unknown): Promise<Recipient[]>;
  reserve(
    sender: string,
    request: string,
    body: string,
    template: string,
    recipients: Recipient[],
  ): Promise<{ created: boolean; messages: TextRow[] }>;
  dispatch(
    row: TextRow,
  ): Promise<{ sid: string; status: string; error?: string }>;
  finish(row: TextRow, patch: Record<string, unknown>): Promise<void>;
  history(cursor: unknown): Promise<unknown>;
  now?: () => Date;
};
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
export async function handleTexts(req: Request, ports: TextPorts) {
  if (req.method === "OPTIONS") return reply({});
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  let sender: string;
  try {
    sender = await ports.authorize(req);
  } catch {
    return reply({ error: "Admin session required." }, 403);
  }
  try {
    const raw = await req.text();
    if (raw.length > 30000) {
      return reply({ error: "Message request is too large." }, 400);
    }
    let input: any;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply({ error: "Invalid request." }, 400);
    }
    if (input?.action === "history") {
      return reply(await ports.history(input.cursor));
    }
    if (input?.action !== "send") {
      return reply({ error: "Choose a text action." }, 400);
    }
    const body = validateText(input.body);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        .test(input.request_id || "")
    ) return reply({ error: "A send request ID is required." }, 400);
    const recipients = await ports.resolve(input.recipients);
    if (!recipients.length || recipients.length > 30) {
      return reply({ error: "Choose 1 to 30 recipients." }, 400);
    }
    if (
      customerQuietHours(ports.now?.()) && recipients.some((r) =>
        r.type === "customer"
      ) && input.quiet_hours_confirmed !== true
    ) {
      return reply({
        error:
          "It is between 9pm and 8am in Vancouver. Preview and confirm before texting a customer.",
        quiet_hours: true,
      }, 409);
    }
    const claim = await ports.reserve(
      sender,
      input.request_id,
      body,
      String(input.template || "custom").slice(0, 80),
      recipients,
    );
    if (!claim.created) {
      return reply({ messages: claim.messages, reused: true });
    }
    // Reserve the whole group first; each recipient has its own success/failure record.
    const results: TextRow[] = [];
    await Promise.all(claim.messages.map(async (row) => {
      let patch: Record<string, unknown>;
      try {
        const sent = await ports.dispatch(row);
        patch = {
          status: providerState(sent.status),
          twilio_sid: sent.sid,
          provider_status: sent.status,
          error: sent.error || null,
          sent_at: providerState(sent.status) === "failed"
            ? null
            : (ports.now?.() || new Date()).toISOString(),
        };
      } catch (error) {
        patch = {
          status: "failed",
          error: error instanceof Error ? error.message : "Text failed.",
          provider_status: "failed",
        };
      }
      // A persistence error must never cause an automatic second provider send.
      await ports.finish(row, patch);
      results.push({ ...row, ...patch } as TextRow);
    }));
    return reply({ messages: results });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Could not send text.";
    return reply(
      { error: message },
      /30 texts per minute/.test(message)
        ? 429
        : /Choose|Invalid|Write|Keep|phone|not found|recipient/i.test(message)
        ? 400
        : 500,
    );
  }
}
