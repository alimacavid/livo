import test from "node:test";
import assert from "node:assert/strict";
import {
  datePlus,
  daysWorked,
  eligibleTeam,
  mappedSession,
  monday,
  type Roster,
  type Service,
  serviceOf,
  sessionOf,
  SESSIONS,
  teamBlocked,
  teamSkills,
} from "../src/lib/admin/roster-model.ts";
import type { Booking } from "../src/lib/admin/model.ts";
import {
  bookingWindow,
  lateMinutes,
  localParts,
  timeKnown,
} from "../src/lib/admin/model.ts";
const catalog: Service[] = [
  {
    id: "house/standard",
    name: "House cleaning",
    division: "house",
    division_name: "House",
    slug: "standard",
  },
  {
    id: "junk/single",
    name: "Single item",
    division: "junk",
    division_name: "Junk",
    slug: "single",
  },
  {
    id: "junk/load",
    name: "Load",
    division: "junk",
    division_name: "Junk",
    slug: "load",
  },
];
const date = "2026-12-04";
const team = {
  date,
  team_id: "team",
  name: "Team 1",
  vehicle: "Minivan",
  lead_id: "lead",
};
const make = (): Roster => ({
  people: [{
    id: "lead",
    name: "Lead",
    phone: "+16045550100",
    role: "Lead",
    active: true,
    photo_path: null,
    skills: ["house/standard"],
  }, {
    id: "crew",
    name: "Crew",
    phone: "+16045550101",
    role: "Crew",
    active: true,
    photo_path: null,
    skills: ["junk/single"],
  }, {
    id: "off",
    name: "Off",
    phone: "+16045550102",
    role: "Crew",
    active: false,
    photo_path: null,
    skills: ["junk/load"],
  }],
  teams: [{
    id: "team",
    name: "Team 1",
    vehicle: "Minivan",
    max_jobs_per_session: 1,
  }],
  daily: [{ ...team }],
  members: ["lead", "crew", "off"].map((person_id) => ({
    date,
    team_id: "team",
    person_id,
  })),
  blocks: [],
});
const job = (patch: Partial<Booking> = {}): Booking => ({
  id: "job",
  created_at: "",
  customer_name: "Example",
  customer_phone: "",
  customer_email: "",
  visit_date: date,
  visit_time: "Morning",
  items: [],
  total: 0,
  status: "confirmed",
  kind: "booking",
  team_id: "team",
  session: "Morning",
  admin_service_id: "house/standard",
  ...patch,
});
test("exactly four sessions and all legacy windows map conservatively", () => {
  assert.deepEqual(SESSIONS, ["Morning", "Midday", "Afternoon", "Evening"]);
  for (
    const [window, session] of [["Early Turnover", "Morning"], [
      "Standard Turnover",
      "Midday",
    ], ["Late Turnover", "Afternoon"]]
  ) assert.equal(mappedSession(window), session);
  assert.equal(mappedSession("Agree a visit time"), null);
  assert.equal(mappedSession("Unknown"), null);
  assert.equal(sessionOf(job({ session: null })), null);
  assert.equal(
    sessionOf(job({ session: undefined, visit_time: "Early Turnover" })),
    "Morning",
  );
});
test("Today uses the assigned session for display/lateness and keeps un-timed jobs un-timed", () => {
  const b = job({
    visit_date: "2026-12-04",
    session: "Evening",
    visit_time: "Morning",
  });
  assert.equal(bookingWindow(b), "Evening");
  const seven = new Date("2026-12-05T00:00:00Z");
  seven.setTime(+seven + (19 * 60 - localParts(seven).minutes) * 60000);
  assert.equal(lateMinutes(b, seven), 0);
  assert.equal(lateMinutes(b, new Date(+seven + 70 * 60000)), 10);
  assert.equal(timeKnown({ ...b, session: null }), false);
});
test("service resolution uses explicit identities, unique legacy names, and refuses ambiguity", () => {
  assert.equal(serviceOf(job(), catalog), "house/standard");
  assert.equal(
    serviceOf(
      job({ admin_service_id: null, division: "junk", sub_service: "single" }),
      catalog,
    ),
    "junk/single",
  );
  assert.equal(
    serviceOf(
      job({ admin_service_id: null, items: [{ svcName: "House", price: 0 }] }),
      catalog,
    ),
    "house/standard",
  );
  assert.equal(
    serviceOf(job({ admin_service_id: null, division: "junk" }), catalog),
    null,
  );
});
test("team skills are the union of active dated members only", () => {
  const s = make();
  assert.deepEqual(teamSkills(s, team).sort(), [
    "house/standard",
    "junk/single",
  ]);
  s.members[1].date = "2026-12-05";
  assert.deepEqual(teamSkills(s, team), ["house/standard"]);
});
test("eligibility requires active Lead membership, skill and unblocked capacity", () => {
  const s = make();
  assert(eligibleTeam(s, team, "Morning", "house/standard", []));
  assert(!eligibleTeam(s, team, "Morning", "junk/load", []));
  assert(!eligibleTeam(s, team, "Morning", null, []));
  assert(
    !eligibleTeam(
      s,
      { ...team, lead_id: "crew" },
      "Morning",
      "house/standard",
      [],
    ),
  );
  s.people[0].active = false;
  assert(!eligibleTeam(s, team, "Morning", "house/standard", []));
});
test("one job fills a team session; cancelled jobs and other sessions/dates do not", () => {
  const s = make();
  assert(!eligibleTeam(s, team, "Morning", "house/standard", [job()]));
  assert(
    eligibleTeam(s, team, "Morning", "house/standard", [
      job({ status: "cancelled" }),
    ]),
  );
  assert(eligibleTeam(s, team, "Afternoon", "house/standard", [job()]));
  assert(
    eligibleTeam(s, team, "Morning", "house/standard", [
      job({ visit_date: "2026-12-05" }),
    ]),
  );
  assert(
    !eligibleTeam(s, team, "Morning", "house/standard", [
      job({ status: "completed" }),
    ]),
  );
  assert(eligibleTeam(s, team, "Morning", "house/standard", [job()], "job"));
  s.teams[0].max_jobs_per_session = 2;
  assert(eligibleTeam(s, team, "Morning", "house/standard", [job()]));
});
test("global blocks also cover later teams; local unblock cannot bypass a global block", () => {
  const s = make();
  s.blocks.push({
    date,
    scope: "all",
    team_id: null,
    session: "Evening",
    blocked: true,
    internal_note: "private",
  });
  s.blocks.push({
    date,
    scope: "team",
    team_id: "team",
    session: "Evening",
    blocked: false,
    internal_note: "",
  });
  assert(teamBlocked(s, date, "team", "Evening"));
  assert(teamBlocked(s, date, "new-team", "Evening"));
  assert(!teamBlocked(s, date, "team", "Morning"));
  assert(!eligibleTeam(s, team, "Evening", "house/standard", []));
});
test("days worked counts distinct roster dates through today, and date arithmetic crosses year boundaries", () => {
  const s = make();
  s.members.push({ date: "2026-12-03", team_id: "other", person_id: "lead" }, {
    date: "2026-12-03",
    team_id: "team",
    person_id: "lead",
  }, { date: "2026-12-05", team_id: "team", person_id: "lead" });
  assert.equal(daysWorked(s, "lead", date), 2);
  assert.equal(daysWorked(s, "off", "2026-12-03"), 0);
  assert.equal(datePlus("2026-12-31", 1), "2027-01-01");
  assert.equal(monday("2026-12-06"), "2026-11-30");
});
