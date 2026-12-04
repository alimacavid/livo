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
export const db = demo
  ? null!
  : createClient(
      "https://dlzmkkmnmrbvxoazzbpi.supabase.co",
      "sb_publishable_N2r6vtxFsDM-SMLNX3D7kg_f01dhskT",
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
    location.replace(!data.user || error ? adminLoginPath(location.pathname + location.search) : "/");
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
  if (demo) throw new Error('Fixture mode uses a local preview only.');
  if (!(await guard())) throw new Error('Admin session required.');
  const { data, error } = await db.functions.invoke('admin-crew-text', { body });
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
  if (demo) {
    const b = memory!.bookings.find((b) => b.id === id);
    if (!b || b.status !== "cancelled")
      throw new Error("Only cancelled bookings can be deleted.");
    memory!.bookings = memory!.bookings.filter((b) => b.id !== id);
    saveDemo();
    return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  const { data, error } = await db
    .from("bookings")
    .delete()
    .eq("id", id)
    .eq("status", "cancelled")
    .select("id")
    .single();
  if (error || !data)
    throw new Error(
      "Booking was not deleted. It must still be cancelled and the reviewed admin DELETE policy must be applied. " +
        (error?.message || "No row was deleted."),
    );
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
