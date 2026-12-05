export const TEXT_MAX = 1600;
export function textPhone(value: string) {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  const national = digits.length === 11 && digits[0] === "1"
    ? digits.slice(1)
    : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return null;
  return "+1" + national;
}
export function customerQuietHours(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Vancouver",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  return hour >= 21 || hour < 8;
}
export function providerState(status: string) {
  return ["failed", "undelivered", "canceled"].includes(status) ? "failed" : [
      "queued",
      "accepted",
      "sending",
      "sent",
      "delivered",
      "scheduled",
      "receiving",
      "received",
      "read",
    ].includes(status)
    ? "sent"
    : "pending";
}
export function validateText(body: unknown) {
  if (typeof body !== "string" || !body.trim()) {
    throw new Error("Write a message first.");
  }
  if (body.length > TEXT_MAX) {
    throw new Error("Keep the message to 1,600 characters or fewer.");
  }
  return body.trim();
}
export function historyPath(value: unknown, sid: string) {
  const initial = `/2010-04-01/Accounts/${sid}/Messages.json`;
  if (value == null || value === "") return initial;
  if (typeof value !== "string" || value.length > 2048) {
    throw new Error("Invalid history page.");
  }
  const url = new URL(value, "https://api.twilio.com");
  if (
    url.origin !== "https://api.twilio.com" || url.pathname !== initial ||
    url.username || url.password || url.hash
  ) throw new Error("Invalid history page.");
  return url.pathname + url.search;
}
