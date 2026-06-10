import test from "node:test";
import assert from "node:assert/strict";
import { toMinutes, sessionsOverlap, effectiveSessions, newPick } from "../assets/logic.js";
import { clubClash, findClashes } from "../assets/logic.js";
import { costSummary, pickCost, termNote } from "../assets/logic.js";
import { filterClubs, defaultFilters } from "../assets/logic.js";
import { sortClubs } from "../assets/logic.js";
import { loadState, saveState, emptyState, STORAGE_KEY } from "../assets/logic.js";
import { CLUBS } from "../assets/clubs.js";

test("toMinutes parses HH:MM", () => {
  assert.equal(toMinutes("15:40"), 940);
  assert.equal(toMinutes("09:30"), 570);
});

test("sessionsOverlap: same day, overlapping times", () => {
  const a = { day: "Mon", start: "15:40", end: "16:40" };
  const b = { day: "Mon", start: "16:00", end: "17:10" };
  assert.equal(sessionsOverlap(a, b), true);
});

test("sessionsOverlap: back-to-back is NOT an overlap", () => {
  const a = { day: "Mon", start: "15:40", end: "16:40" };
  const b = { day: "Mon", start: "16:40", end: "17:40" };
  assert.equal(sessionsOverlap(a, b), false);
});

test("sessionsOverlap: different days never overlap", () => {
  const a = { day: "Mon", start: "15:40", end: "16:40" };
  const b = { day: "Tue", start: "15:40", end: "16:40" };
  assert.equal(sessionsOverlap(a, b), false);
});

test("sessionsOverlap: identical Saturday slots overlap", () => {
  const a = { day: "Sat", start: "10:00", end: "11:00" };
  const b = { day: "Sat", start: "10:00", end: "11:00" };
  assert.equal(sessionsOverlap(a, b), true);
});

const fixed = (id, sessions) => ({ id, name: id, sessions, sessionRule: "all" });

test("clubClash: two fixed Monday 15:40 clubs clash definitely", () => {
  const a = fixed("rugby-y1", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("greek-myth", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.deepEqual(clubClash(a, b), { day: "Mon", possible: false });
});

test("clubClash: flexible never clashes", () => {
  const a = { id: "swimming", name: "Swimming", sessions: [], sessionRule: "flexible" };
  const b = fixed("rugby", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.equal(clubClash(a, b), null);
});

test("clubClash: choose-rule overlap is a possible clash", () => {
  const football = {
    id: "football", name: "Football", sessionRule: "choose",
    sessions: [
      { day: "Wed", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
  };
  const art = fixed("art", [{ day: "Wed", start: "15:40", end: "16:40" }]);
  assert.deepEqual(clubClash(football, art), { day: "Wed", possible: true });
});

test("clubClash: no shared day, no clash", () => {
  const a = fixed("a", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("b", [{ day: "Tue", start: "15:40", end: "16:40" }]);
  assert.equal(clubClash(a, b), null);
});

const entry = (club, pick) => ({ club, pick: pick ?? newPick(club.id) });

test("clubClash: choose club resolved onto a non-overlapping day → no clash", () => {
  const football = {
    id: "football", name: "Football", sessionRule: "choose",
    sessions: [
      { day: "Wed", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
  };
  const art = fixed("art", [{ day: "Wed", start: "15:40", end: "16:40" }]);
  const satPick = { ...newPick("football"), days: ["Sat"] };
  assert.equal(clubClash(football, art, satPick, newPick("art")), null);
});

test("clubClash: choose club resolved onto the overlapping day → definite clash", () => {
  const football = {
    id: "football", name: "Football", sessionRule: "choose",
    sessions: [
      { day: "Wed", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
  };
  const art = fixed("art", [{ day: "Wed", start: "15:40", end: "16:40" }]);
  const wedPick = { ...newPick("football"), days: ["Wed"] };
  assert.deepEqual(clubClash(football, art, wedPick, newPick("art")), { day: "Wed", possible: false });
});

test("effectiveSessions: choose with decided days filters; undecided keeps all", () => {
  const club = {
    id: "x", sessionRule: "choose",
    sessions: [{ day: "Fri", start: "15:40", end: "16:40" }, { day: "Sat", start: "09:30", end: "10:30" }],
  };
  assert.equal(effectiveSessions(club, newPick("x")).length, 2);
  const out = effectiveSessions(club, { ...newPick("x"), days: ["Sat"] });
  assert.deepEqual(out.map((s) => s.day), ["Sat"]);
});

test("findClashes: returns every clashing pair once", () => {
  const a = fixed("a", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("b", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const c = fixed("c", [{ day: "Fri", start: "15:40", end: "16:40" }]);
  const out = findClashes([entry(a), entry(b), entry(c)]);
  assert.equal(out.length, 1);
  assert.equal(out[0].a.id, "a");
  assert.equal(out[0].b.id, "b");
  assert.equal(out[0].day, "Mon");
});

test("costSummary: plain clubs sum exactly", () => {
  const picked = [
    entry({ id: "p", name: "P", cost: { from: 350, perDay: false }, sessionRule: "all" }),
    entry({ id: "q", name: "Q", cost: { from: 320, perDay: false }, sessionRule: "all" }),
  ];
  assert.deepEqual(costSummary(picked), { total: 670, approx: false, medianClubs: [] });
});

test("costSummary: undecided per-day choose club is approximate at single-day price", () => {
  const picked = [
    entry({ id: "f", name: "F", cost: { from: 355, perDay: true }, sessionRule: "choose" }),
    entry({ id: "a", name: "A", cost: { from: 350, perDay: false }, sessionRule: "all" }),
  ];
  assert.deepEqual(costSummary(picked), { total: 705, approx: true, medianClubs: [] });
});

test("pickCost: per-day club with two chosen days doubles and becomes exact", () => {
  const club = { id: "b", name: "Ballet", cost: { from: 200, perDay: true }, sessionRule: "choose" };
  const both = pickCost(club, { ...newPick("b"), days: ["Fri", "Sat"] });
  assert.deepEqual(both, { amount: 400, exact: true, medianUsed: false });
  const one = pickCost(club, { ...newPick("b"), days: ["Sat"] });
  assert.deepEqual(one, { amount: 200, exact: true, medianUsed: false });
});

const tennisLike = {
  id: "tennis", name: "Tennis", sessionRule: "flexible",
  cost: {
    from: 390, to: 1280, perDay: false,
    options: [
      { key: "group4-6", label: "Group of 4–6", amount: 390 },
      { key: "group3", label: "Group of 3", amount: 528 },
      { key: "group2", label: "Group of 2", amount: 768 },
      { key: "private", label: "Private", amount: 1280 },
    ],
  },
};

test("pickCost: option clubs use the median when undecided (and say so)", () => {
  // median of 390/528/768/1280 = (528+768)/2 = 648
  assert.deepEqual(pickCost(tennisLike, newPick("tennis")),
    { amount: 648, exact: false, medianUsed: true });
});

test("pickCost: chosen option is exact", () => {
  const pick = { ...newPick("tennis"), option: "group3" };
  assert.deepEqual(pickCost(tennisLike, pick), { amount: 528, exact: true, medianUsed: false });
});

test("costSummary: undecided option club is noted as median in the total", () => {
  const out = costSummary([entry(tennisLike)]);
  assert.deepEqual(out, { total: 648, approx: true, medianClubs: ["Tennis"] });
});

test("costSummary: free clubs add zero", () => {
  const picked = [entry({ id: "z", name: "Z", cost: { from: 0, perDay: false }, sessionRule: "all" })];
  assert.deepEqual(costSummary(picked), { total: 0, approx: false, medianClubs: [] });
});

test("termNote: all-terms clubs show nothing, partial-terms clubs are named", () => {
  assert.equal(termNote({ terms: { autumn: true, spring: true, summer: true } }), "");
  assert.equal(termNote({ terms: { autumn: true, spring: false, summer: true } }), "Autumn & Summer only");
  const swimming = CLUBS.find((c) => c.id === "swimming");
  assert.equal(termNote(swimming), "Autumn & Summer only");
});

test("defaultFilters matches all 23 clubs", () => {
  assert.equal(filterClubs(CLUBS, defaultFilters()).length, 23);
});

test("filter by year 1 only", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), years: ["1"] });
  assert.ok(out.every((c) => c.years.includes("1")));
  assert.ok(out.some((c) => c.id === "cooking-y1"));
  assert.ok(!out.some((c) => c.id === "gymnastics-y2"));
});

test("filter by pillar", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), pillars: ["Sport"] });
  assert.ok(out.length >= 8 && out.every((c) => c.pillar === "Sport"));
});

test("filter by spring term excludes swimming", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), terms: ["spring"] });
  assert.ok(!out.some((c) => c.id === "swimming"));
});

test("free only", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), freeOnly: true });
  assert.deepEqual(out.map((c) => c.id), ["french-singing-y2"]);
});

test("search is case-insensitive on name", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), query: "ROBOT" });
  assert.deepEqual(out.map((c) => c.id), ["robotics-y12"]);
});

test("sort by cost low to high, free first", () => {
  const out = sortClubs(CLUBS, "cost");
  assert.equal(out[0].id, "french-singing-y2");
  for (let i = 1; i < out.length; i++) {
    assert.ok(out[i - 1].cost.from <= out[i].cost.from);
  }
});

test("sort by day puts Monday clubs before Friday, flexible last", () => {
  const out = sortClubs(CLUBS, "day");
  const idx = (id) => out.findIndex((c) => c.id === id);
  assert.ok(idx("greek-myth-y12") < idx("basketball-y2")); // Mon before Fri
  assert.ok(idx("swimming") > idx("basketball-y2"));       // flexible last
});

test("sort by name is alphabetical and does not mutate input", () => {
  const before = CLUBS.map((c) => c.id).join(",");
  const out = sortClubs(CLUBS, "name");
  for (let i = 1; i < out.length; i++) {
    assert.ok(out[i - 1].name.localeCompare(out[i].name) <= 0);
  }
  assert.equal(CLUBS.map((c) => c.id).join(","), before);
});

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

// Minimal club stubs for existing loadState tests.
// Each stub carries only the fields normalizePick touches: id, sessionRule, sessions, cost.
const cookingStub = { id: "cooking-y1", sessionRule: "all", sessions: [{ day: "Mon", start: "15:40", end: "16:40" }], cost: { from: 370 } };
const swimmingStub = {
  id: "swimming", sessionRule: "flexible", sessions: [], cost: {
    from: 75,
    options: [
      { key: "autumn", label: "Autumn only", amount: 75 },
      { key: "summer", label: "Summer only", amount: 75 },
      { key: "both", label: "Both blocks", amount: 150 },
    ],
  },
};
const balletStub = {
  id: "ballet-y2", sessionRule: "choose",
  sessions: [{ day: "Fri", start: "15:40", end: "16:40" }, { day: "Sat", start: "09:30", end: "10:30" }],
  cost: { from: 200, perDay: true },
};
const artStub = { id: "art-y12", sessionRule: "all", sessions: [{ day: "Wed", start: "15:40", end: "16:40" }], cost: { from: 350 } };

test("loadState: empty storage gives empty state", () => {
  assert.deepEqual(loadState(fakeStorage(), {}), emptyState());
});

test("save then load round-trips", () => {
  const s = fakeStorage();
  const state = {
    version: 2,
    children: [{
      id: "c1", name: "Sofia", year: "1",
      picks: [{ id: "cooking-y1", days: [], option: null }],
    }],
  };
  saveState(s, state);
  assert.deepEqual(loadState(s, makeClubById([cookingStub])), state);
});

test("loadState: migrates version-1 string picks to pick objects", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      children: [{ id: "c1", name: "Sofia", year: "1", picks: ["cooking-y1", "swimming"] }],
    }),
  });
  const out = loadState(s, makeClubById([cookingStub, swimmingStub]));
  assert.equal(out.version, 2);
  assert.deepEqual(out.children[0].picks, [
    { id: "cooking-y1", days: [], option: null },
    { id: "swimming", days: [], option: null },
  ]);
});

test("loadState: keeps chosen days/option, prunes invalid days and option types", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Leo", year: "2",
        picks: [
          { id: "swimming", days: ["Tue", "Funday", "Tue"], option: "both" },
          { id: "ballet-y2", days: "Sat", option: 7 },
        ],
      }],
    }),
  });
  const out = loadState(s, makeClubById([swimmingStub, balletStub]));
  assert.deepEqual(out.children[0].picks, [
    { id: "swimming", days: ["Tue"], option: "both" },
    { id: "ballet-y2", days: [], option: null },
  ]);
});

test("loadState: corrupt JSON resets to empty state", () => {
  const s = fakeStorage({ [STORAGE_KEY]: "{not json" });
  assert.deepEqual(loadState(s, {}), emptyState());
});

test("loadState: unknown club ids are pruned", () => {
  const s = fakeStorage();
  saveState(s, {
    version: 1,
    children: [{ id: "c1", name: "Leo", year: "2", picks: ["gone-club", "art-y12"] }],
  });
  const out = loadState(s, makeClubById([artStub]));
  assert.deepEqual(out.children[0].picks, [{ id: "art-y12", days: [], option: null }]);
});

test("loadState: malformed children entries are dropped", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, children: [{ bogus: true }, null] }),
  });
  assert.deepEqual(loadState(s, {}).children, []);
});

test("loadState: duplicate picks are deduped", () => {
  const s = fakeStorage();
  saveState(s, {
    version: 1,
    children: [{ id: "c1", name: "Ann", year: "1", picks: ["art-y12", "art-y12"] }],
  });
  const out = loadState(s, makeClubById([artStub]));
  assert.deepEqual(out.children[0].picks, [{ id: "art-y12", days: [], option: null }]);
});

test("loadState: unexpected version still loads validated children as v2", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 9,
      children: [{ id: "c1", name: "Ann", year: "1", picks: ["art-y12"] }],
    }),
  });
  const out = loadState(s, makeClubById([artStub]));
  assert.equal(out.version, 2);
  assert.equal(out.children.length, 1);
});

test("empty filter arrays mean no constraint", () => {
  const out = filterClubs(CLUBS, { ...defaultFilters(), years: [] });
  assert.equal(out.length, CLUBS.length);
});

test("combined filters: year + pillar + freeOnly", () => {
  const out = filterClubs(CLUBS, {
    ...defaultFilters(), years: ["2"], pillars: ["Leadership"], freeOnly: true,
  });
  assert.deepEqual(out.map((c) => c.id), ["french-singing-y2"]);
});

// ---------- club-aware loadState (findings 1+2) ----------

// Minimal club fixtures used by the new loadState tests.
// clubById is a plain object: id -> club record.
function makeClubById(clubs) {
  return Object.fromEntries(clubs.map((c) => [c.id, c]));
}

const balletClub = {
  id: "ballet-y2",
  sessionRule: "choose",
  sessions: [{ day: "Fri", start: "15:40", end: "16:40" }, { day: "Sat", start: "09:30", end: "10:30" }],
  cost: { from: 200, perDay: true },
  terms: { autumn: true, spring: true, summer: true },
};

const swimClub = {
  id: "swimming",
  sessionRule: "flexible",
  sessions: [],
  cost: {
    from: 75,
    options: [
      { key: "autumn", label: "Autumn only", amount: 75 },
      { key: "both", label: "Both blocks", amount: 150 },
    ],
  },
  terms: { autumn: true, spring: false, summer: true },
};

const roboticsClub = {
  id: "robotics-y12",
  sessionRule: "choose",
  sessions: [
    { day: "Tue", start: "15:40", end: "16:50" },
    { day: "Thu", start: "15:40", end: "16:50" },
  ],
  cost: { from: 600, perDay: false },
  terms: { autumn: true, spring: true, summer: true },
};

const artClub = {
  id: "art-y12",
  sessionRule: "all",
  sessions: [{ day: "Wed", start: "15:40", end: "16:40" }],
  cost: { from: 350, perDay: false },
  terms: { autumn: true, spring: true, summer: true },
};

const tennisClub = {
  id: "tennis",
  sessionRule: "flexible",
  sessions: [],
  cost: {
    from: 390,
    options: [
      { key: "group4-6", label: "Group of 4–6", amount: 390 },
      { key: "group3", label: "Group of 3", amount: 528 },
    ],
  },
  terms: { autumn: true, spring: true, summer: true },
};

test("loadState: choose-club days pruned to real session days and reordered", () => {
  // ballet-y2 has sessions Fri then Sat; stored days ["Sat","Mon","Fri"] → ["Fri","Sat"]
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Leo", year: "2",
        picks: [{ id: "ballet-y2", days: ["Sat", "Mon", "Fri"], option: null }],
      }],
    }),
  });
  const clubById = makeClubById([balletClub]);
  const out = loadState(s, clubById);
  assert.deepEqual(out.children[0].picks[0].days, ["Fri", "Sat"]);
});

test("loadState: days cleared for all-rule clubs", () => {
  // art-y12 is "all" rule; any stored days are meaningless and should be dropped
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Ann", year: "1",
        picks: [{ id: "art-y12", days: ["Wed", "Fri"], option: null }],
      }],
    }),
  });
  const clubById = makeClubById([artClub]);
  const out = loadState(s, clubById);
  assert.deepEqual(out.children[0].picks[0].days, []);
});

test("loadState: stale option key nulled when not in club cost options", () => {
  // tennis previously had key "group3"; now stored but still valid — swap to test a gone key
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Mia", year: "1",
        picks: [{ id: "tennis", days: [], option: "gone-key" }],
      }],
    }),
  });
  const clubById = makeClubById([tennisClub]);
  const out = loadState(s, clubById);
  assert.equal(out.children[0].picks[0].option, null);
});

test("loadState: valid option key survives", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Mia", year: "1",
        picks: [{ id: "tennis", days: [], option: "group3" }],
      }],
    }),
  });
  const clubById = makeClubById([tennisClub]);
  const out = loadState(s, clubById);
  assert.equal(out.children[0].picks[0].option, "group3");
});

// ---------- termNote endsEarly (finding 4) ----------

test("termNote: all-terms club with endsEarly returns 'Ends in <month>'", () => {
  const club = { terms: { autumn: true, spring: true, summer: true }, endsEarly: "May" };
  assert.equal(termNote(club), "Ends in May");
});

test("termNote: partial-terms club with endsEarly appends ', ends in <month>'", () => {
  const club = { terms: { autumn: true, spring: false, summer: true }, endsEarly: "May" };
  assert.equal(termNote(club), "Autumn & Summer only, ends in May");
});

// ---------- data checks: four Sept–May clubs have endsEarly (finding 4) ----------

test("Sept–May clubs carry endsEarly:'May'", () => {
  const byId = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
  for (const id of ["arch-crafts-y12", "little-arch-draw-y12", "little-arch-design-y2", "future-creatives-y12"]) {
    assert.equal(byId[id].endsEarly, "May", `${id} should have endsEarly:'May'`);
  }
});
