import test from "node:test";
import assert from "node:assert/strict";
import { toMinutes, sessionsOverlap } from "../assets/logic.js";
import { clubClash, findClashes } from "../assets/logic.js";
import { costSummary } from "../assets/logic.js";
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

test("findClashes: returns every clashing pair once", () => {
  const a = fixed("a", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const b = fixed("b", [{ day: "Mon", start: "15:40", end: "16:40" }]);
  const c = fixed("c", [{ day: "Fri", start: "15:40", end: "16:40" }]);
  const out = findClashes([a, b, c]);
  assert.equal(out.length, 1);
  assert.equal(out[0].a.id, "a");
  assert.equal(out[0].b.id, "b");
  assert.equal(out[0].day, "Mon");
});

test("costSummary: plain clubs sum exactly", () => {
  const picks = [
    { cost: { from: 350, perDay: false }, sessionRule: "all" },
    { cost: { from: 320, perDay: false }, sessionRule: "all" },
  ];
  assert.deepEqual(costSummary(picks), { from: 670, approx: false });
});

test("costSummary: perDay or range or choose makes it approximate", () => {
  const picks = [
    { cost: { from: 355, perDay: true }, sessionRule: "choose" },
    { cost: { from: 350, perDay: false }, sessionRule: "all" },
  ];
  assert.deepEqual(costSummary(picks), { from: 705, approx: true });
  const range = [{ cost: { from: 690, to: 1350, perDay: false }, sessionRule: "flexible" }];
  assert.equal(costSummary(range).approx, true);
});

test("costSummary: free clubs add zero", () => {
  const picks = [{ cost: { from: 0, perDay: false }, sessionRule: "all" }];
  assert.deepEqual(costSummary(picks), { from: 0, approx: false });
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

test("loadState: empty storage gives empty state", () => {
  assert.deepEqual(loadState(fakeStorage(), new Set()), emptyState());
});

test("save then load round-trips", () => {
  const s = fakeStorage();
  const state = {
    version: 1,
    children: [{ id: "c1", name: "Sofia", year: "1", picks: ["cooking-y1"] }],
  };
  saveState(s, state);
  assert.deepEqual(loadState(s, new Set(["cooking-y1"])), state);
});

test("loadState: corrupt JSON resets to empty state", () => {
  const s = fakeStorage({ [STORAGE_KEY]: "{not json" });
  assert.deepEqual(loadState(s, new Set()), emptyState());
});

test("loadState: unknown club ids are pruned", () => {
  const s = fakeStorage();
  saveState(s, {
    version: 1,
    children: [{ id: "c1", name: "Leo", year: "2", picks: ["gone-club", "art-y12"] }],
  });
  const out = loadState(s, new Set(["art-y12"]));
  assert.deepEqual(out.children[0].picks, ["art-y12"]);
});

test("loadState: malformed children entries are dropped", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, children: [{ bogus: true }, null] }),
  });
  assert.deepEqual(loadState(s, new Set()).children, []);
});

test("loadState: duplicate picks are deduped", () => {
  const s = fakeStorage();
  saveState(s, {
    version: 1,
    children: [{ id: "c1", name: "Ann", year: "1", picks: ["art-y12", "art-y12"] }],
  });
  const out = loadState(s, new Set(["art-y12"]));
  assert.deepEqual(out.children[0].picks, ["art-y12"]);
});

test("loadState: unexpected version still loads validated children as v1", () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 2,
      children: [{ id: "c1", name: "Ann", year: "1", picks: ["art-y12"] }],
    }),
  });
  const out = loadState(s, new Set(["art-y12"]));
  assert.equal(out.version, 1);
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
