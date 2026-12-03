import { createClient } from "@supabase/supabase-js";
import { adminStorage } from "./session-storage";
import { fixtures } from "./fixtures";
import { isAdmin, type Booking, type Data, type Detail } from "./model";
import type { NewBookingPayload } from "./new-booking";
import type { Staff } from './model';
import { WINDOWS, type SlotRule, type SlotSetting } from './schedule-model';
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
    location.replace("/");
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
export async function saveStaff(staff: Staff) {
  if (demo) {
    await load();
    memory!.staff = memory!.staff.filter(s => s.id !== staff.id);
    memory!.staff.push(staff); saveDemo(); return;
  }
  if (!(await guard())) throw new Error('Admin session required.');
  const { error } = await db.from('staff').upsert({ ...staff, updated_at: new Date().toISOString() }).select('id').single();
  if (error) throw new Error(error.message);
}
export async function loadSchedule(): Promise<{ rules: SlotRule[]; settings: SlotSetting[] }> {
  if (demo) return JSON.parse(sessionStorage.getItem('livo-demo-schedule') || 'null') || { rules: [], settings: WINDOWS.map(time_window => ({ time_window, default_capacity: 2 })) };
  const rows = async (table: string, order: string) => {
    const result: any[] = [];
    for (let start = 0; ; start += 500) {
      let query = db.from(table).select('*');
      for (const column of order.split(',')) query = query.order(column);
      const { data, error } = await query.range(start, start + 499);
      if (error) throw new Error('Could not load schedule. Review the Phase 2 migration. ' + error.message);
      result.push(...data); if (data.length < 500) return result;
    }
  };
  const [rules, settings] = await Promise.all([rows('slot_rules', 'date,time_window'), rows('slot_settings', 'time_window')]);
  return { rules, settings };
}
export async function saveSlotRules(rules: SlotRule[]) {
  if (demo) {
    const state = await loadSchedule();
    for (const rule of rules) state.rules = [...state.rules.filter(r => r.date !== rule.date || r.time_window !== rule.time_window), rule];
    sessionStorage.setItem('livo-demo-schedule', JSON.stringify(state)); return;
  }
  if (!(await guard())) throw new Error('Admin session required.');
  const { error } = await db.from('slot_rules').upsert(rules, { onConflict: 'date,time_window' }).select();
  if (error) throw new Error(error.message);
}
export async function saveSlotSetting(setting: SlotSetting) {
  if (demo) { const state = await loadSchedule(); state.settings = [...state.settings.filter(s => s.time_window !== setting.time_window), setting]; sessionStorage.setItem('livo-demo-schedule', JSON.stringify(state)); return; }
  if (!(await guard())) throw new Error('Admin session required.');
  const { error } = await db.from('slot_settings').update({ default_capacity: setting.default_capacity }).eq('time_window', setting.time_window).select().single();
  if (error) throw new Error(error.message);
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
  if (demo) {
    const b = memory!.bookings.find((b) => b.id === id);
    if (!b) throw new Error("Booking not found.");
    Object.assign(b, patch);
    saveDemo();
    return;
  }
  if (!(await guard())) throw new Error("Admin session required.");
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
