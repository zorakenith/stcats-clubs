import test from "node:test";
import assert from "node:assert/strict";
import { CLUBS, GLOBAL_INFO } from "../assets/clubs.js";

const PILLARS = ["Arts", "Design", "Intellectual", "Leadership", "Sport"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const RULES = ["all", "choose", "flexible"];
const SIGNUPS = ["schoolsbuddy", "music-form", "tennis-form", "tell-teacher"];
const TIME = /^\d{2}:\d{2}$/;

test("23 clubs, unique ids", () => {
  assert.equal(CLUBS.length, 23);
  assert.equal(new Set(CLUBS.map((c) => c.id)).size, 23);
});

test("every club record is well-formed", () => {
  for (const c of CLUBS) {
    assert.ok(c.name.length > 0, c.id);
    assert.ok(PILLARS.includes(c.pillar), c.id);
    assert.ok(c.years.length > 0 && c.years.every((y) => ["1", "2"].includes(y)), c.id);
    assert.ok(RULES.includes(c.sessionRule), c.id);
    assert.ok(SIGNUPS.includes(c.signup), c.id);
    assert.equal(typeof c.teacher, "string", c.id);
    assert.ok(c.description.length > 0, c.id);
    assert.equal(typeof c.cost.display, "string", c.id);
    assert.equal(typeof c.cost.from, "number", c.id);
    assert.equal(typeof c.free, "boolean", c.id);
    assert.equal(typeof c.medicalId, "boolean", c.id);
    assert.equal(typeof c.paidToInstructor, "boolean", c.id);
    assert.equal(typeof c.terms.autumn, "boolean", c.id);
    for (const s of c.sessions) {
      assert.ok(DAYS.includes(s.day), c.id);
      assert.match(s.start, TIME, c.id);
      assert.match(s.end, TIME, c.id);
    }
    if (c.sessionRule !== "flexible") assert.ok(c.sessions.length > 0, c.id);
  }
});

test("per-day pricing only appears on choose-rule clubs (fee = €from × chosen days)", () => {
  for (const c of CLUBS) {
    if (c.cost.perDay) assert.equal(c.sessionRule, "choose", c.id);
  }
});

test("cost options are well-formed and consistent with from/to", () => {
  for (const c of CLUBS) {
    if (!c.cost.options) continue;
    const amounts = c.cost.options.map((o) => o.amount);
    assert.ok(c.cost.options.length >= 2, c.id);
    assert.equal(new Set(c.cost.options.map((o) => o.key)).size, c.cost.options.length, c.id);
    for (const o of c.cost.options) {
      assert.equal(typeof o.key, "string", c.id);
      assert.ok(o.label.length > 0, c.id);
      assert.ok(Number.isFinite(o.amount) && o.amount > 0, c.id);
    }
    assert.equal(Math.min(...amounts), c.cost.from, c.id);
    assert.equal(Math.max(...amounts), c.cost.to, c.id);
  }
});

test("flexible clubs declare valid flexDays and a null or HH:MM flexTime", () => {
  for (const c of CLUBS) {
    if (c.sessionRule !== "flexible") continue;
    assert.ok(Array.isArray(c.flexDays) && c.flexDays.length > 0, c.id);
    for (const d of c.flexDays) assert.ok(DAYS.includes(d), `${c.id}: ${d}`);
    if (c.flexTime !== null) {
      assert.match(c.flexTime.start, TIME, c.id);
      assert.match(c.flexTime.end, TIME, c.id);
    }
  }
});

test("robotics-y12 caps choose days at one session", () => {
  const robotics = CLUBS.find((c) => c.id === "robotics-y12");
  assert.equal(robotics.chooseMax, 1);
});

test("sport clubs require medical id; free clubs cost 0", () => {
  for (const c of CLUBS) {
    if (c.pillar === "Sport") assert.equal(c.medicalId, true, c.id);
    if (c.free) assert.equal(c.cost.from, 0, c.id);
  }
});

test("booklet spot-checks", () => {
  const byId = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
  assert.equal(byId["gymnastics-y2"].sessionRule, "all");
  assert.equal(byId["gymnastics-y2"].cost.from, 700);
  assert.equal(byId["robotics-y12"].sessionRule, "choose");
  assert.equal(byId["swimming"].terms.spring, false);
  assert.equal(byId["swimming"].sessionRule, "flexible");
  assert.equal(byId["football-boys-y1"].sessions[0].day, "Wed");
  assert.equal(byId["football-boys-y2"].sessions[0].day, "Thu");
  assert.equal(byId["french-singing-y2"].free, true);
  assert.equal(byId["tennis"].signup, "tennis-form");
  assert.equal(byId["music-y2"].signup, "music-form");
});

test("global info present", () => {
  assert.ok(GLOBAL_INFO.signupDates.close.includes("21 June"));
  assert.ok(GLOBAL_INFO.noClubDates.length >= 8);
});
