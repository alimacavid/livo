import { DIVISIONS } from "../../data/services";
import { type Service, type ServiceNeeds, SESSIONS } from "./roster-model";
export const ROSTER_SERVICES: Service[] = DIVISIONS.flatMap((d) =>
  d.subs.filter((s) => !s.draft).map((s) => ({
    id: `${d.id}/${s.slug}`,
    name: s.name,
    division: d.id,
    division_name: d.name,
    slug: s.slug,
  }))
);
export const DEFAULT_SKILLS = [
  { id: 'house', name: 'House cleaning', divisions: ['house-cleaning', 'move-cleaning', 'detail-cleaning'] },
  { id: 'airbnb', name: 'Airbnb turnover', divisions: ['airbnb-cleaning'] },
  { id: 'junk', name: 'Junk removal', divisions: ['junk-removal'] },
  { id: 'construction', name: 'Post-construction cleaning', divisions: ['construction-cleaning'] },
  { id: 'office', name: 'Office & strata cleaning', divisions: ['commercial-cleaning'] },
  { id: 'kitchen', name: 'Restaurant & kitchen', divisions: ['restaurant-kitchen-cleaning'] },
  { id: 'driver', name: 'Driver', divisions: [] },
].map(s => ({ id: s.id, name: s.name, services: ROSTER_SERVICES.filter(v => s.divisions.includes(v.division)).map(v => v.id) }));
// Admin operating sessions. Public catalogue hours are intentionally untouched.
export const DEFAULT_NEEDS: Record<string, ServiceNeeds> = Object.fromEntries(ROSTER_SERVICES.map(s => {
  const skill = DEFAULT_SKILLS.find(k => k.services.includes(s.id))!;
  return [s.id, {crew_size: s.division === 'detail-cleaning' ? 1 : ['move-cleaning','construction-cleaning'].includes(s.division) ? 3 : 2,
    required_skills: [skill.id, ...(s.division === 'junk-removal' ? ['driver'] : [])],
    equipment_notes: s.division === 'junk-removal' ? 'Sprinter' : ['detail-cleaning','restaurant-kitchen-cleaning'].includes(s.division) ? 'Steamer' : 'Minivan'}];
}));
export const SESSION_HOURS = {
  Morning: "8:00–10:30 am",
  Midday: "11:00 am–2:00 pm",
  Afternoon: "2:30–5:00 pm",
} as Record<typeof SESSIONS[number], string>;
