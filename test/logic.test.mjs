import test from "node:test";
import assert from "node:assert/strict";
import { toMinutes, sessionsOverlap, effectiveSessions, projectedSessions, newPick } from "../assets/logic.js";
import { clubClash, findClashes, sessionClashMap } from "../assets/logic.js";
import { costSummary, pickCost, termNote } from "../assets/logic.js";
import { filterClubs, defaultFilters } from "../assets/logic.js";
import { sortClubs } from "../assets/logic.js";
import { loadState, saveState, emptyState, STORAGE_KEY, LEGACY_STORAGE_KEY } from "../assets/logic.js";
import { CLUBS } from "../assets/clubs.js";

// ---------- shared fixtures (one canonical record per club) ----------

const fixed = (id, sessions) => ({ id, name: id, sessions, sessionRule: "all" });
const entry = (club, pick) => ({ club, pick: pick ?? newPick(club.id) });
const pickOf = (club, days = [], option = null) => ({ ...newPick(club.id), days, option });

// clubById for loadState: plain object of id → club record.
function makeClubById(clubs) {
  return Object.fromEntries(clubs.map((c) => [c.id, c]));
}

const cookingClub = {
  id: "cooking-y1", name: "Cooking", sessionRule: "all",
  sessions: [{ day: "Mon", start: "15:40", end: "16:40" }],
  cost: { from: 370, perDay: false },
};

const artClub = {
  id: "art-y12", name: "Art", sessionRule: "all",
  sessions: [{ day: "Wed", start: "15:40", end: "16:40" }],
  cost: { from: 350, perDay: false },
};

const balletClub = {
  id: "ballet-y2", name: "Ballet", sessionRule: "choose",
  sessions: [
    { day: "Fri", start: "15:40", end: "16:40" },
    { day: "Sat", start: "09:30", end: "10:30" },
  ],
  cost: { from: 200, perDay: true },
};

const roboticsClub = {
  id: "robotics-y12", name: "Robotics", sessionRule: "choose", chooseMax: 1,
  sessions: [
    { day: "Tue", start: "15:40", end: "16:50" },
    { day: "Thu", start: "15:40", end: "16:50" },
  ],
  cost: { from: 600, perDay: false },
};

const footballClub = {
  id: "football", name: "Football", sessionRule: "choose",
  sessions: [
    { day: "Wed", start: "15:40", end: "16:40" },
    { day: "Sat", start: "10:00", end: "11:00" },
  ],
  cost: { from: 355, perDay: true },
};

const swimmingClub = {
  id: "swimming", name: "Swimming", sessionRule: "flexible", sessions: [],
  flexDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  flexTime: { start: "15:40", end: "16:40" },
  cost: {
    from: 75, to: 150,
    options: [
      { key: "autumn", label: "Autumn block only", amount: 75 },
      { key: "summer", label: "Summer block only", amount: 75 },
      { key: "both", label: "Both blocks", amount: 150 },
    ],
  },
};

const musicClub = {
  id: "music-y2", name: "Music", sessionRule: "flexible", sessions: [],
  flexDays: ["Mon", "Tue", "Wed", "Thu", "Fri"], flexTime: null,
  cost: {
    from: 690, to: 1350,
    options: [
      { key: "30min", label: "30-min lessons", amount: 690 },
      { key: "60min", label: "60-min lessons", amount: 1350 },
    ],
  },
};

const tennisClub = {
  id: "tennis", name: "Tennis", sessionRule: "flexible", sessions: [],
  flexDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], flexTime: null,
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

// ---------- time / overlap ----------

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

// ---------- projected sessions / clash detection ----------

test("projectedSessions: non-flexible clubs project their effective sessions", () => {
  assert.deepEqual(projectedSessions(artClub, newPick("art-y12")), artClub.sessions);
  assert.deepEqual(
    projectedSessions(footballClub, pickOf(footballClub, ["Sat"])).map((s) => s.day),
    ["Sat"]);
});

test("projectedSessions: placed flexible club projects its chosen day with flexTime", () => {
  assert.deepEqual(projectedSessions(swimmingClub, pickOf(swimmingClub, ["Mon"])),
    [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.deepEqual(projectedSessions(musicClub, pickOf(musicClub, ["Thu"])),
    [{ day: "Thu", start: null, end: null }]);
  assert.deepEqual(projectedSessions(swimmingClub, newPick("swimming")), []);
});

test("clubClash: two fixed Monday 15:40 clubs clash definitely", () => {
  const a = fixed("rugby-y1", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("greek-myth", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.deepEqual(clubClash(a, b, newPick(a.id), newPick(b.id)),
    { day: "Mon", severity: "definite", reason: null, possible: false });
});

test("clubClash: unplaced flexible never clashes", () => {
  const b = fixed("rugby", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.equal(clubClash(swimmingClub, b, newPick("swimming"), newPick("rugby")), null);
  assert.equal(clubClash(musicClub, b, newPick("music-y2"), newPick("rugby")), null);
});

test("clubClash: placed timed flexible vs overlapping fixed club is definite", () => {
  const rugby = fixed("rugby", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const hit = clubClash(swimmingClub, rugby, pickOf(swimmingClub, ["Mon"]), newPick("rugby"));
  assert.deepEqual(hit, { day: "Mon", severity: "definite", reason: null, possible: false });
});

test("clubClash: placed untimed flexible on a shared day is possible (unknown-time)", () => {
  const lego = fixed("lego", [{ day: "Thu", start: "15:40", end: "16:40" }]);
  const hit = clubClash(musicClub, lego, pickOf(musicClub, ["Thu"]), newPick("lego"));
  assert.deepEqual(hit, { day: "Thu", severity: "possible", reason: "unknown-time", possible: true });
});

test("clubClash: flexible placed on a non-colliding day → null", () => {
  const rugby = fixed("rugby", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  assert.equal(clubClash(swimmingClub, rugby, pickOf(swimmingClub, ["Tue"]), newPick("rugby")), null);
  assert.equal(clubClash(musicClub, rugby, pickOf(musicClub, ["Fri"]), newPick("rugby")), null);
});

test("clubClash: choose-rule overlap is a possible clash (undecided)", () => {
  assert.deepEqual(clubClash(footballClub, artClub, newPick("football"), newPick("art-y12")),
    { day: "Wed", severity: "possible", reason: "undecided", possible: true });
});

test("clubClash: no shared day, no clash", () => {
  const a = fixed("a", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("b", [{ day: "Tue", start: "15:40", end: "16:40" }]);
  assert.equal(clubClash(a, b, newPick("a"), newPick("b")), null);
});

test("clubClash: choose club resolved onto a non-overlapping day → no clash", () => {
  assert.equal(clubClash(footballClub, artClub, pickOf(footballClub, ["Sat"]), newPick("art-y12")), null);
});

test("clubClash: choose club resolved onto the overlapping day → definite clash", () => {
  assert.deepEqual(clubClash(footballClub, artClub, pickOf(footballClub, ["Wed"]), newPick("art-y12")),
    { day: "Wed", severity: "definite", reason: null, possible: false });
});

test("effectiveSessions: choose with decided days filters; undecided keeps all", () => {
  assert.equal(effectiveSessions(balletClub, newPick("ballet-y2")).length, 2);
  const out = effectiveSessions(balletClub, pickOf(balletClub, ["Sat"]));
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
  assert.equal(out[0].severity, "definite");
});

test("sessionClashMap: marks only the colliding day of a decided choose club", () => {
  const jewellery = fixed("future-creatives-y12", [{ day: "Fri", start: "15:40", end: "17:10" }]);
  const map = sessionClashMap([
    entry(balletClub, pickOf(balletClub, ["Fri", "Sat"])),
    entry(jewellery),
  ]);
  assert.equal(map.get("ballet-y2|Fri"), "definite");
  assert.equal(map.get("future-creatives-y12|Fri"), "definite");
  assert.equal(map.has("ballet-y2|Sat"), false);
});

test("sessionClashMap: undecided choose pair is possible on colliding days only", () => {
  const map = sessionClashMap([entry(footballClub), entry(artClub)]);
  assert.equal(map.get("football|Wed"), "possible");
  assert.equal(map.get("art-y12|Wed"), "possible");
  assert.equal(map.has("football|Sat"), false);
});

test("sessionClashMap: definite wins over possible for the same key", () => {
  const rugby = fixed("rugby", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const cooking = fixed("cooking", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const mondayChoose = {
    id: "mon-choose", name: "MonChoose", sessionRule: "choose",
    sessions: [
      { day: "Mon", start: "15:40", end: "16:40" },
      { day: "Tue", start: "15:40", end: "16:40" },
    ],
  };
  const map = sessionClashMap([entry(rugby), entry(cooking), entry(mondayChoose)]);
  assert.equal(map.get("rugby|Mon"), "definite"); // vs cooking, despite possible vs mon-choose
  assert.equal(map.get("mon-choose|Mon"), "possible");
});

// ---------- pricing ----------

test("costSummary: plain clubs sum exactly", () => {
  const picked = [
    entry({ id: "p", name: "P", cost: { from: 350, perDay: false }, sessionRule: "all" }),
    entry({ id: "q", name: "Q", cost: { from: 320, perDay: false }, sessionRule: "all" }),
  ];
  assert.deepEqual(costSummary(picked), { total: 670, floor: false, reasons: [] });
});

test("costSummary: undecided per-day choose club is a floor at single-day price", () => {
  const picked = [
    entry({ id: "f", name: "F", cost: { from: 355, perDay: true }, sessionRule: "choose" }),
    entry({ id: "a", name: "A", cost: { from: 350, perDay: false }, sessionRule: "all" }),
  ];
  assert.deepEqual(costSummary(picked), { total: 705, floor: true, reasons: ["days-undecided"] });
});

test("costSummary: reasons are deduped across picks", () => {
  const out = costSummary([entry(footballClub), entry(balletClub), entry(tennisClub)]);
  assert.deepEqual(out.reasons, ["days-undecided", "options-undecided"]);
  assert.equal(out.floor, true);
});

test("pickCost: per-day club with two chosen days doubles and becomes exact", () => {
  const both = pickCost(balletClub, pickOf(balletClub, ["Fri", "Sat"]));
  assert.deepEqual(both, { amount: 400, exact: true, reason: null });
  const one = pickCost(balletClub, pickOf(balletClub, ["Sat"]));
  assert.deepEqual(one, { amount: 200, exact: true, reason: null });
});

test("pickCost: undecided per-day choose club reports days-undecided", () => {
  assert.deepEqual(pickCost(balletClub, newPick("ballet-y2")),
    { amount: 200, exact: false, reason: "days-undecided" });
});

test("pickCost: cost range without options is a floor with reason 'range'", () => {
  const club = { id: "r", name: "R", cost: { from: 690, to: 1350, perDay: false }, sessionRule: "flexible" };
  assert.deepEqual(pickCost(club, newPick("r")), { amount: 690, exact: false, reason: "range" });
});

test("pickCost: option clubs floor at the cheapest option when undecided (and say so)", () => {
  assert.deepEqual(pickCost(tennisClub, newPick("tennis")),
    { amount: 390, exact: false, reason: "options-undecided" });
});

test("pickCost: chosen option is exact", () => {
  const pick = pickOf(tennisClub, [], "group3");
  assert.deepEqual(pickCost(tennisClub, pick), { amount: 528, exact: true, reason: null });
});

test("costSummary: undecided option club is a floor with options-undecided reason", () => {
  const out = costSummary([entry(tennisClub)]);
  assert.deepEqual(out, { total: 390, floor: true, reasons: ["options-undecided"] });
});

test("costSummary: free clubs add zero", () => {
  const picked = [entry({ id: "z", name: "Z", cost: { from: 0, perDay: false }, sessionRule: "all" })];
  assert.deepEqual(costSummary(picked), { total: 0, floor: false, reasons: [] });
});

// ---------- term notes ----------

test("termNote: all-terms clubs show nothing, partial-terms clubs are named", () => {
  assert.equal(termNote({ terms: { autumn: true, spring: true, summer: true } }), "");
  assert.equal(termNote({ terms: { autumn: true, spring: false, summer: true } }), "Autumn & Summer only");
  const swimming = CLUBS.find((c) => c.id === "swimming");
  assert.equal(termNote(swimming), "Autumn & Summer only");
});

test("termNote: all-terms club with endsEarly returns 'Ends in <month>'", () => {
  const club = { terms: { autumn: true, spring: true, summer: true }, endsEarly: "May" };
  assert.equal(termNote(club), "Ends in May");
});

test("termNote: partial-terms club with endsEarly appends ', ends in <month>'", () => {
  const club = { terms: { autumn: true, spring: false, summer: true }, endsEarly: "May" };
  assert.equal(termNote(club), "Autumn & Summer only, ends in May");
});

test("Sept–May clubs carry endsEarly:'May'", () => {
  const byId = makeClubById(CLUBS);
  for (const id of ["arch-crafts-y12", "little-arch-draw-y12", "little-arch-design-y2", "future-creatives-y12"]) {
    assert.equal(byId[id].endsEarly, "May", `${id} should have endsEarly:'May'`);
  }
});

// ---------- filter / sort ----------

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

// ---------- storage ----------

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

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
  assert.deepEqual(loadState(s, makeClubById([cookingClub])), state);
});

test("loadState: migrates version-1 string picks to pick objects", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      children: [{ id: "c1", name: "Sofia", year: "1", picks: ["cooking-y1", "swimming"] }],
    }),
  });
  const out = loadState(s, makeClubById([cookingClub, swimmingClub]));
  assert.equal(out.version, 2);
  assert.deepEqual(out.children[0].picks, [
    { id: "cooking-y1", days: [], option: null },
    { id: "swimming", days: [], option: null },
  ]);
});

test("loadState: legacy v1 key is read when the v2 key is absent (and normalized)", () => {
  const s = fakeStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify({
      version: 1,
      children: [{ id: "c1", name: "Sofia", year: "1", picks: ["cooking-y1", "swimming"] }],
    }),
  });
  const out = loadState(s, makeClubById([cookingClub, swimmingClub]));
  assert.deepEqual(out.children[0].picks, [
    { id: "cooking-y1", days: [], option: null },
    { id: "swimming", days: [], option: null },
  ]);
  // rollback safety: migration must not delete or overwrite the legacy key
  assert.ok(s.getItem(LEGACY_STORAGE_KEY));
  assert.equal(s.getItem(STORAGE_KEY), null);
});

test("loadState: v2 key takes precedence when both keys exist", () => {
  const s = fakeStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify({
      version: 1,
      children: [{ id: "old", name: "Old", year: "1", picks: [] }],
    }),
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{ id: "new", name: "New", year: "2", picks: [] }],
    }),
  });
  const out = loadState(s, {});
  assert.deepEqual(out.children.map((c) => c.id), ["new"]);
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
  const out = loadState(s, makeClubById([swimmingClub, balletClub]));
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
  const out = loadState(s, makeClubById([artClub]));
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
  const out = loadState(s, makeClubById([artClub]));
  assert.deepEqual(out.children[0].picks, [{ id: "art-y12", days: [], option: null }]);
});

test("loadState: unexpected version still loads validated children as v2", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 9,
      children: [{ id: "c1", name: "Ann", year: "1", picks: ["art-y12"] }],
    }),
  });
  const out = loadState(s, makeClubById([artClub]));
  assert.equal(out.version, 2);
  assert.equal(out.children.length, 1);
});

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
  const out = loadState(s, makeClubById([balletClub]));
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
  const out = loadState(s, makeClubById([artClub]));
  assert.deepEqual(out.children[0].picks[0].days, []);
});

test("loadState: flexible days are validated against the club's flexDays", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Leo", year: "2",
        picks: [{ id: "swimming", days: ["Sat", "Tue"], option: null }],
      }],
    }),
  });
  const out = loadState(s, makeClubById([swimmingClub]));
  assert.deepEqual(out.children[0].picks[0].days, ["Tue"]); // Sat not in flexDays
});

test("loadState: choose days are capped at the club's chooseMax in session order", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Leo", year: "2",
        picks: [{ id: "robotics-y12", days: ["Thu", "Tue"], option: null }],
      }],
    }),
  });
  const out = loadState(s, makeClubById([roboticsClub]));
  assert.deepEqual(out.children[0].picks[0].days, ["Tue"]); // first chooseMax in session order
});

test("loadState: option is nulled when the club has no cost options list", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Ann", year: "1",
        picks: [{ id: "cooking-y1", days: [], option: "stale-key" }],
      }],
    }),
  });
  const out = loadState(s, makeClubById([cookingClub]));
  assert.equal(out.children[0].picks[0].option, null);
});

test("loadState: stale option key nulled when not in club cost options", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{
        id: "c1", name: "Mia", year: "1",
        picks: [{ id: "tennis", days: [], option: "gone-key" }],
      }],
    }),
  });
  const out = loadState(s, makeClubById([tennisClub]));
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
  const out = loadState(s, makeClubById([tennisClub]));
  assert.equal(out.children[0].picks[0].option, "group3");
});
