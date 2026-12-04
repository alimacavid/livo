import type { Data } from "./model";
import { db, demo, guard, load } from "./data";
import { bookingSearchItem, customerSearchItems } from "./search-records";
import type { SearchItem } from "./search-model";
import type { Person, Skill } from "./roster-model";
let knownPeople: SearchItem[] | undefined,
  pending: Promise<SearchItem[]> | undefined;
export function cacheSearchPeople(people: Person[], skills: Skill[]) {
  knownPeople = people.map((p) => ({
    id: p.id,
    label: p.name,
    detail: [
      p.phone,
      p.role,
      p.active ? "Active" : "Off",
      ...p.skills.map((id) => skills.find((s) => s.id === id)?.name || id),
    ].join(" · "),
    group: "People",
    href: "/admin/people?person=" + encodeURIComponent(p.id),
  }));
  return knownPeople;
}
async function readRows(table: string, columns: string, order: string[]) {
  const result: any[] = [];
  for (let start = 0; ; start += 500) {
    let query = db.from(table).select(columns);
    for (const key of order) query = query.order(key);
    const { data, error } = await query.range(start, start + 499);
    if (error) throw new Error("People search unavailable.");
    result.push(...data);
    if (data.length < 500) return result;
  }
}
export async function searchPeople() {
  if (knownPeople) return knownPeople;
  if (!pending)
    pending = (async () => {
      if (demo) {
        const saved = JSON.parse(
          sessionStorage.getItem("livo-admin-roster-v2") || "null",
        );
        if (saved) return cacheSearchPeople(saved.people, saved.skills || []);
        const data = await load();
        return cacheSearchPeople(
          data.staff.map((p) => ({
            ...p,
            role: p.role === "Lead" ? "Lead" : "Crew",
            skills: [],
            photo_path: null,
          })),
          [],
        );
      }
      if (!(await guard())) throw new Error("Admin session required.");
      const [people, tags, skills] = await Promise.all([
        readRows("people", "id,name,phone,role,active", ["id"]),
        readRows("person_skill_tags", "person_id,skill_id", [
          "person_id",
          "skill_id",
        ]),
        readRows("admin_skills", "id,name", ["id"]),
      ]);
      return cacheSearchPeople(
        people.map((p) => ({
          ...p,
          skills: tags
            .filter((t) => t.person_id === p.id)
            .map((t) => t.skill_id),
        })),
        skills,
      );
    })().catch((error) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
export async function globalSearchItems(data: Data) {
  const people = await searchPeople();
  return [
    ...customerSearchItems(data),
    ...data.bookings.map(bookingSearchItem),
    ...people,
  ];
}
