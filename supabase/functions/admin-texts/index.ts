import { requireAdmin } from "../_shared/crew.ts";
import {
  historyPath,
  providerState,
  textPhone,
} from "../_shared/admin-text-model.ts";
import { handleTexts, type Recipient, type TextRow } from "./handler.ts";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const credentials = () => {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"),
    token = Deno.env.get("TWILIO_AUTH_TOKEN"),
    from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) {
    throw new Error(
      "Texting is not configured. Ask Claude to check the Twilio secrets.",
    );
  }
  return { sid, from, authorization: "Basic " + btoa(sid + ":" + token) };
};
export async function handleAdminTexts(req: Request) {
  let db: any;
  async function one(table: string, id: string, fields = "*") {
    if (!UUID.test(id)) throw new Error("Invalid recipient link.");
    const { data, error } = await db.from(table).select(fields).eq("id", id)
      .single();
    if (error || !data) {
      throw new Error(
        "Recipient or booking not found. Reload and choose again.",
      );
    }
    return data;
  }
  return handleTexts(req, {
    async authorize(request) {
      const auth = await requireAdmin(request);
      db = auth.db;
      return auth.user.id;
    },
    async resolve(input) {
      if (!Array.isArray(input) || input.length < 1 || input.length > 30) {
        throw new Error("Choose 1 to 30 recipients.");
      }
      const recipients: Recipient[] = [];
      for (const item of input) {
        if (!item || !["crew", "customer"].includes(item.type)) {
          throw new Error("Invalid recipient type.");
        }
        let name = String(item.name || "").slice(0, 200),
          phone = String(item.phone || "");
        const recipient: Recipient = { name, phone, type: item.type };
        if (item.booking_id) {
          const b = await one("bookings", item.booking_id);
          recipient.booking_id = b.id;
          if (item.type === "customer") {
            name = b.customer_name;
            phone = b.customer_phone;
            if (b.customer_id) recipient.customer_id = b.customer_id;
          }
        }
        if (item.person_id) {
          if (item.type !== "crew") throw new Error("Invalid crew recipient.");
          const p = await one("people", item.person_id);
          if (p.status === "applicant") {
            throw new Error("Choose a staff member, not an applicant.");
          }
          name = p.name;
          phone = p.phone;
          recipient.person_id = p.id;
        } else if (item.customer_id) {
          if (item.type !== "customer") {
            throw new Error("Invalid customer recipient.");
          }
          const c = await one("customers", item.customer_id);
          name = c.name;
          phone = c.phone;
          recipient.customer_id = c.id;
        }
        const normalized = textPhone(phone);
        if (!normalized) {
          throw new Error(
            `Invalid phone for ${
              name || "recipient"
            }. Use a Canadian/US 10-digit number.`,
          );
        }
        if (item.phone && textPhone(String(item.phone)) !== normalized) {
          throw new Error(
            "Recipient phone changed. Close and preview the message again.",
          );
        }
        recipient.name = name || normalized;
        recipient.phone = normalized;
        if (!recipients.some((r) => r.phone === normalized)) {
          recipients.push(recipient);
        }
      }
      return recipients;
    },
    async reserve(sender, request, body, template, recipients) {
      const { data, error } = await db.rpc("admin_reserve_texts", {
        p_sender: sender,
        p_request: request,
        p_body: body,
        p_template: template,
        p_recipients: recipients,
      });
      if (error) throw new Error(error.message || "Could not reserve texts.");
      return data;
    },
    async dispatch(row: TextRow) {
      const { sid, from, authorization } = credentials();
      let response: Response;
      try {
        response = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: authorization,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
              From: from,
              To: row.phone,
              Body: row.body,
            }),
            signal: AbortSignal.timeout(20000),
          },
        );
      } catch {
        throw new Error(
          "Delivery unconfirmed: provider response timed out. Check Twilio history before trying a new send.",
        );
      }
      const sent = await response.json().catch(() => null);
      if (!response.ok || !sent?.sid) {
        throw new Error(
          "Twilio" + (sent?.code ? " " + sent.code : "") + ": " +
            String(sent?.message || "Text was not accepted.").slice(0, 400),
        );
      }
      return {
        sid: sent.sid,
        status: sent.status || "queued",
        error: sent.error_code
          ? "Twilio " + sent.error_code + ": " +
            String(sent.error_message || "Text failed.").slice(0, 400)
          : undefined,
      };
    },
    async finish(row, patch) {
      const { error } = await db.rpc("admin_finish_text", {
        p_id: row.id,
        p_patch: patch,
      });
      if (error) {
        throw new Error(
          "Provider send finished but its log could not be updated. Refresh Messages; do not start another send.",
        );
      }
      if (patch.status === "sent" && row.booking_id && row.type === "crew") {
        // Compatible with existing booking detail timestamp; never alter the old send function.
        await db.from("bookings").update({ crew_notified_at: patch.sent_at })
          .eq("id", row.booking_id);
      }
    },
    async history(cursor) {
      const { sid, from, authorization } = credentials(),
        path = historyPath(cursor, sid);
      const url = new URL("https://api.twilio.com" + path);
      url.searchParams.set("From", from);
      url.searchParams.set("PageSize", "100");
      const response = await fetch(url, {
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.messages)) {
        throw new Error("Could not load Twilio history. Try again later.");
      }
      const outbound = result.messages.filter((m: any) =>
        String(m.direction || "").startsWith("outbound") && m.from === from
      );
      const phones = [
        ...new Set(outbound.map((m: any) => textPhone(m.to || "") || m.to)),
      ];
      const matches = phones.length
        ? await Promise.all([
          db.from("people").select("id,name,phone").in("phone", phones),
          db.from("customers").select("id,name,phone").in("phone", phones),
          db.from("bookings").select("customer_name,customer_phone").in(
            "customer_phone",
            phones,
          ).order("created_at", { ascending: false }).limit(1000),
        ])
        : [];
      if (matches.some((r) => r.error)) {
        throw new Error("Could not match Twilio history to contacts.");
      }
      const rows = [];
      let skipped = 0;
      for (const m of outbound) {
        const phone = textPhone(m.to || "") || String(m.to || "");
        if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
          skipped++;
          continue;
        }
        const person = matches[0]?.data?.find((p: any) => p.phone === phone),
          customer = matches[1]?.data?.find((c: any) => c.phone === phone),
          booking = matches[2]?.data?.find((b: any) =>
            b.customer_phone === phone
          );
        rows.push({
          recipient_name: person?.name || customer?.name ||
            booking?.customer_name || phone,
          phone,
          person_id: person?.id || null,
          customer_id: customer?.id || null,
          type: person ? "crew" : customer || booking ? "customer" : "other",
          body: String(m.body || "[Media message]").slice(0, 1600),
          status: providerState(m.status),
          twilio_sid: m.sid,
          provider_status: m.status,
          error: m.error_code
            ? "Twilio " + m.error_code +
              (m.error_message
                ? ": " + String(m.error_message).slice(0, 400)
                : "")
            : null,
          created_at: new Date(m.date_created).toISOString(),
          sent_at: m.date_sent ? new Date(m.date_sent).toISOString() : null,
        });
      }
      if (rows.length) {
        const { error } = await db.rpc("admin_import_texts", { p_rows: rows });
        if (error) {
          throw new Error(
            "Could not save Twilio history. Review the Messages migration.",
          );
        }
      }
      return {
        imported: rows.length,
        skipped,
        next_cursor: result.next_page_uri || null,
      };
    },
  });
}
Deno.serve(handleAdminTexts);
