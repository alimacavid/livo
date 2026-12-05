import { removable } from "./booking-cleanup";
import { localParts } from "./model";
import { adminLoginPath } from "./auth-routing";
import { createClient } from "@supabase/supabase-js";
import { adminStorage } from "./session-storage";
import { fixtures } from "./fixtures";
import { isAdmin, type Booking, type Data, type Detail } from "./model";
import { validateBookingDate, type NewBookingPayload } from "./new-booking";
const production = ["livoland.com", "www.livoland.com"].includes(
  location.hostname,
);
export const demo =
  !production && new URLSearchParams(location.search).get("demo") === "1";
// Fixture mode never instantiates the client (including automatic session refresh).
// Only the public project key. Authorization is enforced by RLS, never this key.
const projectUrl = "https://dlzmkkmnmrbvxoazzbpi.supabase.co";
const publicKey = "sb_publishable_N2r6vtxFsDM-SMLNX3D7kg_f01dhskT";
// Recovery tokens never replace the normal admin session or persist to disk.
export const createRecoveryClient = () => createClient(projectUrl, publicKey, {
  auth: {storageKey: 'livo-admin-recovery', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
});
export const db = demo
  ? null!
  : createClient(
      projectUrl,
      publicKey,
      {
        auth: {
          storageKey: "livo-admin-auth",
          storage: adminStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      },
    );
export const adminHref = (path: string) =>
  demo ? `${path}${path.includes("?") ? "&" : "?"}demo=1` : path;
let memory: Data | undefined;
export async function guard() {
  if (demo) return true;
  const { data, error } = await db.auth.getUser();
  if (error || !isAdmin(data.user)) {
    location.replace(
      !data.user || error
        ? adminLoginPath(location.pathname + location.search)
        : "/",
    );
    return false;
  }
  return true;
}
export async function load(): Promise<Data> {
  if (demo) {
    if (!memory) {
      try {
        memory =
          JSON.parse(sessionStorage.getItem("livo-admin-demo") || "null") ||
          fixtures();
      } catch {
        memory = fixtures();
      }
    }
    return memory!;
  }
  const all = async (table: string, order: string) => {
    const rows: any[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await db
        .from(table)
        .select("*")
        .order(order)
        .range(start, start + 499);
      if (error)
        throw new Error(
          `Could not load ${table}. Check the reviewed Phase 1 migrations and admin policies. ${error.message}`,
        );
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  };
  const [bookings, staff, customers, places, details] = await Promise.all([
    all("bookings", "id"),
    all("staff", "id"),
    all("customers", "id"),
    all("places", "id"),
    all("admin_customer_details", "phone"),
  ]);
  bookings.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { bookings, staff, customers, places, details };
}
function saveDemo() {
  sessionStorage.setItem("livo-admin-demo", JSON.stringify(memory));
}
export async function crewText(body: Record<string, unknown>) {
  if (demo) throw new Error("Fixture mode uses a local preview only.");
  if (!(await guard())) throw new Error("Admin session required.");
  const { data, error } = await db.functions.invoke("admin-crew-text", {
    body,
  });
  if (error) {
    const payload = await error.context?.json?.().catch(() => null);
    throw new Error(payload?.error || error.message);
  }
  if (data.error) throw new Error(data.error);
  return data;
}
export async function updateBooking(id: string, patch: Partial<Booking>) {
  const validateEdit=()=>{
    if(patch.visit_date!==undefined){
      validateBookingDate(patch.visit_date);
      if(!patch.admin_service_id?.trim())throw new Error("Choose a service before saving this booking.");
    }
  };
  validateEdit();
  if (demo) {
    const b = memory!.bookings.find((b) => b.id === id);
    if (!b) throw new Error("Booking not found.");
    Object.assign(b, patch);
    saveDemo();
    return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  validateEdit();
  const { data, error } = await db
    .from("bookings")
    .update(patch)
    .eq("id", id)
    .select("id")
    .single();
  if (error || !data)
    throw new Error(error?.message || "No booking was updated.");
}
export async function saveDetails(detail: Detail) {
  if (demo) {
    memory!.details = memory!.details.filter((d) => d.phone !== detail.phone);
    memory!.details.push(detail);
    saveDemo();
    return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  const { error } = await db
    .from("admin_customer_details")
    .upsert({ ...detail, updated_at: new Date().toISOString() })
    .select("phone")
    .single();
  if (error) throw new Error(error.message);
}

export async function deleteBooking(id: string) {
  await removeBookings([id], false);
}
// Explicit IDs and eligibility filters are mandatory. No notification function is called.
export async function removeBookings(ids: string[], pastOnly = true) {
  if (!ids.length || ids.some((id) => !id?.trim()))
    throw new Error("Select a booking to remove.");
  const unique = [...new Set(ids)],
    today = localParts().date;
  if (demo) {
    const selected = unique.map((id) =>
      memory!.bookings.find((b) => b.id === id),
    );
    if (
      selected.some(
        (b) =>
          !b ||
          (pastOnly
            ? !b.visit_date || b.visit_date >= today
            : !removable(b, today)),
      )
    )
      throw new Error(
        "Only past or cancelled bookings can be removed. Refresh and try again.",
      );
    memory!.bookings = memory!.bookings.filter((b) => !unique.includes(b.id));
    saveDemo();
    return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  let removed = 0;
  for (let start = 0; start < unique.length; start += 100) {
    const batch = unique.slice(start, start + 100);
    let query = db.from("bookings").delete().in("id", batch);
    query = pastOnly
      ? query.lt("visit_date", today)
      : query.or(`status.eq.cancelled,visit_date.lt.${today}`);
    const { data, error } = await query.select("id");
    removed += data?.length || 0;
    if (error || data?.length !== batch.length)
      throw new Error(
        `${removed} removed. Some bookings could not be removed. Refresh before retrying; they may have changed or the reviewed DELETE policy may need applying. ${error?.message || ""}`,
      );
  }
}

export async function createBooking(
  id: string,
  payload: NewBookingPayload,
): Promise<string> {
  validateBookingDate(payload.visit_date);
  if(!payload.admin_service_id?.trim())throw new Error("Choose a service and service option before saving.");
  // Keep a stable UUID across retries so a lost response cannot create two jobs.
  const row = { ...payload, id, kind: "booking", status: "confirmed" };
  if (demo) {
    const snapshot = await load();
    if (!snapshot.bookings.some((b) => b.id === id))
      snapshot.bookings.unshift({
        ...row,
        created_at: new Date().toISOString(),
      });
    saveDemo();
    return id;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  validateBookingDate(payload.visit_date);
  const { data, error } = await db
    .from("bookings")
    .insert(row)
    .select("id")
    .single();
  if (error?.code === "23505") {
    const existing = await db
      .from("bookings")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (!existing.error && existing.data) return existing.data.id;
  }
  if (error?.code === "42501")
    throw new Error(
      "Booking creation was denied. Review and apply the separate admin INSERT policy migration, then sign in as an admin.",
    );
  if (error || !data)
    throw new Error(error?.message || "No booking was created.");
  return data.id;
}

// Archive/restore never cancels a booking or invokes email/SMS functions.
export async function archiveBookings(ids: string[], archived: boolean) {
  if (!ids.length || ids.some(id => !id?.trim())) throw new Error("Select a booking.");
  const unique = [...new Set(ids)], today = localParts().date;
  const timestamp = archived ? new Date().toISOString() : null;
  if (demo) {
    const selected = unique.map(id => memory!.bookings.find(b => b.id === id));
    if (selected.some(b => !b || (archived ? !!b.archived_at || !removable(b, today) : !b.archived_at)))
      throw new Error("Only past or cancelled bookings can be archived. Refresh and try again.");
    selected.forEach(b => b!.archived_at = timestamp); saveDemo(); return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  let changed = 0;
  for (let start = 0; start < unique.length; start += 100) {
    let query = db.from("bookings").update({archived_at: timestamp}).in("id", unique.slice(start, start + 100));
    query = archived ? query.is("archived_at", null).or(`status.eq.cancelled,visit_date.lt.${today}`)
      : query.not("archived_at", "is", null);
    const {data, error} = await query.select("id"); changed += data?.length || 0;
    if (error || data?.length !== Math.min(100, unique.length - start))
      throw new Error(`${changed} ${archived ? "archived" : "restored"}. Some bookings could not be updated. Refresh before retrying. ${error?.message || "The booking changed or the archive migration needs applying."}`);
  }
}
