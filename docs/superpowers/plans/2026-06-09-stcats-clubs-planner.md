# St Cat's Y1/Y2 Clubs Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile-first static site on Cloudflare Pages where parents browse/filter the 23 Year 1–2 clubs and plan per-child picks with clash warnings, cost totals and a weekly view, persisted in localStorage.

**Architecture:** Dependency-free static site, no build step. `clubs.js` holds data, `logic.js` holds pure testable functions (clash/cost/filter/sort/storage), `app.js` does DOM rendering. Tests run with `node --test` against `logic.js` and the data.

**Tech Stack:** Vanilla ES modules, CSS, `node:test`, Cloudflare Pages, repo `zorakenith/stcats-clubs`.

**Spec:** `docs/superpowers/specs/2026-06-09-stcats-clubs-planner-design.md`

**Working directory for all commands:** repo root (`stcats-clubs/`).

---

## File structure

```
index.html          — page shell: banner, view toggle, browse view, children view, footer
assets/styles.css   — mobile-first styling, St Cat's navy/red theme
assets/clubs.js     — 23 club records + GLOBAL_INFO (dates, policies); pure data, no logic
assets/logic.js     — pure functions; no DOM, storage passed in as a parameter
assets/app.js       — state + rendering + event wiring; the only file that touches the DOM
test/data.test.mjs  — data integrity checks on clubs.js
test/logic.test.mjs — unit tests for logic.js
_headers            — CSP + caching for Cloudflare Pages
README.md
```

---

### Task 1: Scaffold

**Files:**
- Create: `README.md`, `.gitignore`, `_headers`

- [ ] **Step 1: Create the three files**

`README.md`:
```markdown
# St Cat's Y1/Y2 Clubs Planner

Unofficial parent helper for St Catherine's British School Lower School
co-curricular clubs 2026–27, Years 1 & 2. Browse and filter clubs, plan
picks per child with clash warnings and cost totals.

- Data transcribed from the official Co-Curricular Programme Booklet 2026–27.
  **Always confirm details and sign up on SchoolsBuddy.**
- All "my children" data is stored in the browser's localStorage only.
  Nothing is sent to any server.

## Develop

No build step. Serve locally:

    python3 -m http.server 8788

## Test

    node --test test/

## Deploy

Cloudflare Pages, static, repo root as output directory. No build command.
```

`.gitignore`:
```
.DS_Store
node_modules/
.wrangler/
```

`_headers`:
```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'
  Cache-Control: public, max-age=300
```

- [ ] **Step 2: Commit**

```bash
git add README.md .gitignore _headers
git commit -m "chore: scaffold repo (README, gitignore, CF Pages headers)"
```

---

### Task 2: Club data (`clubs.js`) + data integrity test

The data below was transcribed from the booklet and verified page-by-page. Enter it **exactly** — costs, days and rules carry real decisions.

**Files:**
- Create: `assets/clubs.js`
- Test: `test/data.test.mjs`

- [ ] **Step 1: Write the failing data-integrity test**

`test/data.test.mjs`:
```js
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
    assert.equal(typeof c.terms.autumn, "boolean", c.id);
    for (const s of c.sessions) {
      assert.ok(DAYS.includes(s.day), c.id);
      assert.match(s.start, TIME, c.id);
      assert.match(s.end, TIME, c.id);
    }
    if (c.sessionRule !== "flexible") assert.ok(c.sessions.length > 0, c.id);
  }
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/data.test.mjs`
Expected: FAIL — cannot find module `../assets/clubs.js`.

- [ ] **Step 3: Write `assets/clubs.js`**

```js
// Data transcribed from the St Catherine's Lower School Co-Curricular
// Programme Booklet 2026-27. Y1/Y2 clubs only. Verify against SchoolsBuddy.

export const CLUBS = [
  // ---------- THE ARTS ----------
  {
    id: "prep-dance-y1", name: "Preparation for Dance", pillar: "Arts",
    years: ["1"], variant: null,
    sessions: [{ day: "Thu", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€200", from: 200, perDay: true }, free: false,
    teacher: "Ms Gibbins",
    description: "Intro to dance for the youngest learners: basic technique, stance, expression and musicality to music from musicals and classical ballet.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Fee is per one day per week; paid directly to the dance teacher.",
  },
  {
    id: "dance-y2", name: "Dance Club", pillar: "Arts",
    years: ["2"], variant: null,
    sessions: [{ day: "Mon", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€200", from: 200, perDay: true }, free: false,
    teacher: "Ms Gibbins",
    description: "Theatre jazz, hip hop and expressive movement on the Ofqual-registered bbo.dance syllabus. Years 2–3 group.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Fee is per one day per week; paid directly to the dance teacher.",
  },
  {
    id: "ballet-y2", name: "Classical Ballet", pillar: "Arts",
    years: ["2"], variant: null,
    sessions: [
      { day: "Fri", start: "15:40", end: "16:40" },
      { day: "Sat", start: "09:30", end: "10:30" },
    ],
    sessionRule: "choose", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€200/day", from: 200, perDay: true }, free: false,
    teacher: "Ms Gibbins",
    description: "Posture, poise, barre and centre work on the Ofqual-registered bbo.dance syllabus. Years 2–3 group: Friday and/or Saturday.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Pick Fri, Sat, or both — €200 per day per week (both days = €400). Paid directly to the dance teacher. Saturday needs own transport.",
  },
  {
    id: "music-y2", name: "After-School Music (instrument/voice)", pillar: "Arts",
    years: ["2"], variant: null,
    sessions: [], sessionRule: "flexible", termLabel: "Full year (30 lessons)",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€690–1,350", from: 690, to: 1350, perDay: false }, free: false,
    teacher: "Specialist instrumental teachers",
    description: "Individual instrument or voice lessons, Mon–Fri after school. Recommended starting points for Year 2: piano, violin, electric guitar, drums. ABRSM/Rock School pathway.",
    signup: "music-form", paidToInstructor: false, medicalId: false,
    notes: "NOT on SchoolsBuddy — contact Mr Evans (patrick.evans@stcatherines.gr). €690 (30-min) / €1,020 (45-min) / €1,350 (60-min) for 30 lessons. Instrument rental possible via PTSA loan scheme.",
  },
  {
    id: "art-y12", name: "Art Club", pillar: "Arts",
    years: ["1", "2"], variant: null,
    sessions: [{ day: "Wed", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€350", from: 350, perDay: false }, free: false,
    teacher: "Ms Richardson",
    description: "Creative exploration of colour, texture and shape; drawing, painting, sculpting and mixed media in fun, sensory-rich projects.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: false,
    notes: "",
  },
  // ---------- DESIGN & INNOVATION ----------
  {
    id: "robotics-y12", name: "Robotics & Engineering", pillar: "Design",
    years: ["1", "2"], variant: null,
    sessions: [
      { day: "Tue", start: "15:40", end: "16:50" },
      { day: "Thu", start: "15:40", end: "16:50" },
    ],
    sessionRule: "choose", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€600", from: 600, perDay: false }, free: false,
    teacher: "STEM Education team (stem.edu.gr)",
    description: "Logical, programmer-like thinking: simple mechanisms through to programming microprocessors and 3D prototypes, by hands-on trial and error.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: false,
    notes: "Sign up for ONE session only (Tue or Thu) — the second weekly session repeats the same material.",
  },
  {
    id: "arch-crafts-y12", name: "Architectural Crafts Workshop", pillar: "Design",
    years: ["1", "2"], variant: null,
    sessions: [{ day: "Mon", start: "15:40", end: "17:10" }],
    sessionRule: "all", termLabel: "Sept–May",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€950", from: 950, perDay: false }, free: false,
    teacher: "Ms Pagona & team",
    description: "Beginner-friendly 3D model building: expressing spatial ideas in models rather than drawings. Years 1–3 group.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Runs Sept–May (not into June). Ends 17:10 — AFTER the 17:00 late bus, own pickup needed. Paid directly to instructor (iropago@hotmail.com).",
  },
  {
    id: "little-arch-draw-y12", name: "Little Architects Drawing & Modelling", pillar: "Design",
    years: ["1", "2"], variant: null,
    sessions: [{ day: "Thu", start: "15:40", end: "17:10" }],
    sessionRule: "all", termLabel: "Sept–May",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€950", from: 950, perDay: false }, free: false,
    teacher: "Ms Pagona & team",
    description: "First step in art/design/architecture education: drawing techniques and lots of model-making (clay, papier-mâché, canvas, plaster fabric). Part I beginners / Part II returners.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Runs Sept–May. Ends 17:10 — AFTER the 17:00 late bus, own pickup needed. Paid directly to instructor. Glue-gun-free for the first two terms.",
  },
  {
    id: "little-arch-design-y2", name: "Little Architect Design Course (Part I)", pillar: "Design",
    years: ["2"], variant: null,
    sessions: [{ day: "Tue", start: "15:40", end: "17:10" }],
    sessionRule: "all", termLabel: "Sept–May",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€950", from: 950, perDay: false }, free: false,
    teacher: "Ms Pagona & team",
    description: "For pupils who finished a beginner arts & crafts course: observation, site analysis, design history and three construction techniques (timber, steel, masonry). Years 2–4 group.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Runs Sept–May. Ends 17:10 — AFTER the 17:00 late bus, own pickup needed. Paid directly to instructor.",
  },
  {
    id: "future-creatives-y12", name: "Future Creatives: Jewellery & Accessories", pillar: "Design",
    years: ["1", "2"], variant: null,
    sessions: [{ day: "Fri", start: "15:40", end: "17:10" }],
    sessionRule: "all", termLabel: "Sept–May",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€950", from: 950, perDay: false }, free: false,
    teacher: "Ms Pagona & team",
    description: "Design your own jewellery and accessories — idea to 2D design to 3D modelling, with papermaking, metal and press-papier techniques. Years 1–3 group.",
    signup: "schoolsbuddy", paidToInstructor: true, medicalId: false,
    notes: "Runs Sept–May. Ends 17:10 — AFTER the 17:00 late bus, own pickup needed. Paid directly to instructor.",
  },
  // ---------- INTELLECTUAL ENRICHMENT ----------
  {
    id: "cooking-y1", name: "Cooking Club", pillar: "Intellectual",
    years: ["1"], variant: null,
    sessions: [{ day: "Mon", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€370", from: 370, perDay: false }, free: false,
    teacher: "Mr Parker",
    description: "Essential cooking skills — sweet treats, savoury dishes and healthy meals — ending the year with a team cooking competition judged by guests.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: false,
    notes: "",
  },
  {
    id: "forest-y1", name: "Forest School", pillar: "Intellectual",
    years: ["1"], variant: null,
    sessions: [{ day: "Fri", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€350", from: 350, perDay: false }, free: false,
    teacher: "Ms Danskin",
    description: "Nature-based outdoor learning: tree climbing, nature walks, wildlife observation, fire lighting and safe tool use.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: false,
    notes: "",
  },
  // ---------- LEADERSHIP, CULTURE & CITIZENSHIP ----------
  {
    id: "greek-myth-y12", name: "Greek Mythology Club", pillar: "Leadership",
    years: ["1", "2"], variant: null,
    sessions: [{ day: "Mon", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€320", from: 320, perDay: false }, free: false,
    teacher: "Ms Kardiakou",
    description: "Gods, goddesses and myths of Ancient Greece through storytelling, games and role play; ends with a speech about a favourite Olympian.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: false,
    notes: "",
  },
  {
    id: "french-singing-y2", name: "French Singing Club", pillar: "Leadership",
    years: ["2"], variant: null,
    sessions: [{ day: "Wed", start: "12:30", end: "13:10" }],
    sessionRule: "all", termLabel: "Sept–June (lunchtime)",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "Free", from: 0, perDay: false }, free: true,
    teacher: "Ms Makarouni",
    description: "Intro to French through traditional songs, rhythm and musical games — phonetic awareness, basic vocabulary and pronunciation.",
    signup: "tell-teacher", paidToInstructor: false, medicalId: false,
    notes: "Lunchtime club during the school day — no online sign-up; the child tells their class teacher in September. Time shown is indicative lunch break.",
  },
  // ---------- SPORT & WELLBEING ----------
  {
    id: "basketball-y2", name: "Basketball", pillar: "Sport",
    years: ["2"], variant: "Boys & Girls",
    sessions: [{ day: "Fri", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355", from: 355, perDay: true }, free: false,
    teacher: "Coaches Bramos, Chitas, Spiliotopoulos, Politi",
    description: "Skills and game play, culminating in small-sided games in training (inter-school matches start from Year 3).",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "PE kit & trainers. Personal match kit purchasable.",
  },
  {
    id: "football-boys-y1", name: "Football (Boys)", pillar: "Sport",
    years: ["1"], variant: "Boys",
    sessions: [
      { day: "Wed", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
    sessionRule: "choose", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355/day", from: 355, perDay: true }, free: false,
    teacher: "Coaching team (Stathakopoulos et al.)",
    description: "Skills and game play; weekend matches against opposition start from Year 2.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "Pick 1 or 2 days; €355 per day per week (both = €710). Football kit, shin pads, Astro Turf boots (moulded soles, no studs). Saturday needs own transport.",
  },
  {
    id: "football-boys-y2", name: "Football (Boys)", pillar: "Sport",
    years: ["2"], variant: "Boys",
    sessions: [
      { day: "Thu", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
    sessionRule: "choose", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355/day", from: 355, perDay: true }, free: false,
    teacher: "Coaching team (Stathakopoulos et al.)",
    description: "Skills and game play, with weekend matches against opposition from Year 2 up.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "Pick 1 or 2 days; €355 per day per week (both = €710). Football kit, shin pads, Astro Turf boots (moulded soles, no studs). Saturday needs own transport.",
  },
  {
    id: "football-girls-y12", name: "Football (Girls)", pillar: "Sport",
    years: ["1", "2"], variant: "Girls",
    sessions: [
      { day: "Thu", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:00" },
    ],
    sessionRule: "choose", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355/day", from: 355, perDay: true }, free: false,
    teacher: "Coaching team (incl. Giakoumaki)",
    description: "Skills and game play, with weekend matches against opposition from Year 2 up.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "Pick 1 or 2 days; €355 per day per week (both = €710). Football kit, shin pads, Astro Turf boots (moulded soles, no studs). Saturday needs own transport.",
  },
  {
    id: "rugby-y1", name: "Rugby", pillar: "Sport",
    years: ["1"], variant: "Boys & Girls",
    sessions: [{ day: "Mon", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355", from: 355, perDay: true }, free: false,
    teacher: "Ioannis Rizos",
    description: "Skill development and small-sided modified games; respect, fair play and sportsmanship.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "PE kit and Astro Turf boots (moulded soles, no studs).",
  },
  {
    id: "rugby-y2", name: "Rugby", pillar: "Sport",
    years: ["2"], variant: "Boys & Girls",
    sessions: [{ day: "Tue", start: "15:40", end: "16:40" }],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€355", from: 355, perDay: true }, free: false,
    teacher: "Ioannis Rizos",
    description: "Skill development and small-sided modified games; respect, fair play and sportsmanship.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "PE kit and Astro Turf boots (moulded soles, no studs).",
  },
  {
    id: "gymnastics-y2", name: "Gymnastics", pillar: "Sport",
    years: ["2"], variant: "Boys & Girls",
    sessions: [
      { day: "Tue", start: "15:40", end: "16:40" },
      { day: "Sat", start: "10:00", end: "11:30" },
    ],
    sessionRule: "all", termLabel: "Sept–June",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€700 (both sessions)", from: 700, perDay: false }, free: false,
    teacher: "Georgia Karfi & The Way of Life coaches",
    description: "Artistic, rhythmic, acrobatics and dance merged into choreographed routines; one session at school, one at OAKA.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "Attendance at BOTH weekly sessions is required; €700 covers both. Saturday session is at OAKA — own transport.",
  },
  {
    id: "swimming", name: "Swimming", pillar: "Sport",
    years: ["1", "2"], variant: null,
    sessions: [], sessionRule: "flexible", termLabel: "Autumn & Summer blocks only",
    terms: { autumn: true, spring: false, summer: true },
    cost: { display: "€75 + €75", from: 75, to: 150, perDay: false }, free: false,
    teacher: "Ioannis Karabelas & the swim team",
    description: "Structured lessons building water confidence and stroke technique. Two 6-week blocks: Autumn (Sept–Oct) and Summer (May–June), Mon–Fri 15:40–16:40.",
    signup: "schoolsbuddy", paidToInstructor: false, medicalId: true,
    notes: "Does NOT run in spring. €75 per 6-week block; both blocks = €150. School swimming kit required. Day arranged at allocation — shown as flexible here.",
  },
  {
    id: "tennis", name: "Tennis", pillar: "Sport",
    years: ["1", "2"], variant: null,
    sessions: [], sessionRule: "flexible", termLabel: "By request",
    terms: { autumn: true, spring: true, summer: true },
    cost: { display: "€390–1,280", from: 390, to: 1280, perDay: false }, free: false,
    teacher: "Tennis coaching team",
    description: "Structured coaching: strokes, match play and self-officiated matches. Day/time arranged individually.",
    signup: "tennis-form", paidToInstructor: false, medicalId: true,
    notes: "NOT on SchoolsBuddy — separate Tennis application form (Mr Nick, nick.moustakas@stcatherines.gr). Group of 4–6: €390 / of 3: €528 / of 2: €768 / private: €1,280. Racket needed.",
  },
];

export const GLOBAL_INFO = {
  signupDates: {
    open: "Mon 8 June 2026",
    close: "Sun 21 June 2026, 23:59",
    allocations: "Fri 26 June 2026",
    reopen: "Mon 20 July 2026 (clubs with places left)",
  },
  clubDates: "Clubs run Mon 14 Sept 2026 – Fri 18 June 2027",
  noClubDates: [
    "October half term: 26–31 Oct",
    "Christmas: 18 Dec – 6 Jan",
    "February half term: 1–6 Mar",
    "Clean Monday: 15 Mar",
    "Greek Independence Day: 25 Mar",
    "INSET day: 26 Mar",
    "Easter: 22 Apr – 8 May",
    "Whit Monday: 21 Jun",
    "Final summer week: 22–25 Jun",
  ],
  ranking: "On SchoolsBuddy use '1' for your top priority per time slot; you can submit up to five preferences per slot. Places are allocated randomly by preference AFTER the window closes — no need to rush.",
  priceNote: "SchoolsBuddy shows the price 'per term/session' — this is wrong; prices are for the whole year (or the club's full duration).",
  medicalId: "Any sports club requires an up-to-date Sports Medical ID signed by a cardiologist — without it the child cannot participate.",
  lateBus: "Late bus departs school at 17:00 daily (hub model; separate registration after allocation). Clubs ending 17:10 finish AFTER it.",
  safeAfterSchool: "Safe After School runs 15:30–17:00 from 14 Sept — usable while waiting for a sibling's club or a 16:40 start.",
  withdrawal: "Withdraw free within the first two weeks (loweradmin@ / sportsadmin@stcatherines.gr). After that the current term is non-refundable. Starting in term 2 costs 70% of annual fee, term 3 costs 35%.",
  viability: "Clubs need minimum numbers and may be withdrawn if not reached — minimums shown on each club's SchoolsBuddy page.",
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/data.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/clubs.js test/data.test.mjs
git commit -m "feat: club data for all 23 Y1/Y2 clubs + integrity tests"
```

---

### Task 3: `logic.js` — time parsing & session overlap

**Files:**
- Create: `assets/logic.js`
- Test: `test/logic.test.mjs`

- [ ] **Step 1: Write the failing tests**

`test/logic.test.mjs`:
```js
import test from "node:test";
import assert from "node:assert/strict";
import { toMinutes, sessionsOverlap } from "../assets/logic.js";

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
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/logic.test.mjs`
Expected: FAIL — cannot find module `../assets/logic.js`.

- [ ] **Step 3: Implement**

`assets/logic.js`:
```js
// Pure logic — no DOM, no direct localStorage. Tested by test/logic.test.mjs.

export const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function toMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function sessionsOverlap(a, b) {
  if (a.day !== b.day) return false;
  return toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);
}
```

- [ ] **Step 4: Run to verify pass**

Run: `node --test test/logic.test.mjs` — Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: time parsing and session overlap detection"
```

---

### Task 4: `logic.js` — clash detection between picked clubs

Semantics (from spec §5.2): `flexible` clubs never clash. If either club's `sessionRule` is `"choose"`, an overlap is a *possible* clash (depends which day the parent picks); `all`×`all` overlaps are definite.

**Files:**
- Modify: `assets/logic.js`
- Test: `test/logic.test.mjs` (append)

- [ ] **Step 1: Append failing tests**

```js
import { clubClash, findClashes } from "../assets/logic.js";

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
```

- [ ] **Step 2: Run to verify failure** — `node --test test/logic.test.mjs` → FAIL (`clubClash` not exported).

- [ ] **Step 3: Implement** (append to `assets/logic.js`)

```js
export function clubClash(a, b) {
  if (a.sessionRule === "flexible" || b.sessionRule === "flexible") return null;
  for (const sa of a.sessions) {
    for (const sb of b.sessions) {
      if (sessionsOverlap(sa, sb)) {
        const possible = a.sessionRule === "choose" || b.sessionRule === "choose";
        return { day: sa.day, possible };
      }
    }
  }
  return null;
}

export function findClashes(clubs) {
  const out = [];
  for (let i = 0; i < clubs.length; i++) {
    for (let j = i + 1; j < clubs.length; j++) {
      const hit = clubClash(clubs[i], clubs[j]);
      if (hit) out.push({ a: clubs[i], b: clubs[j], ...hit });
    }
  }
  return out;
}
```

- [ ] **Step 4: Run to verify pass** — `node --test test/logic.test.mjs` → PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: clash detection (definite, possible, flexible-exempt)"
```

---

### Task 5: `logic.js` — per-child cost summary

**Files:**
- Modify: `assets/logic.js`
- Test: `test/logic.test.mjs` (append)

- [ ] **Step 1: Append failing tests**

```js
import { costSummary } from "../assets/logic.js";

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
```

- [ ] **Step 2: Run to verify failure** — FAIL (`costSummary` not exported).

- [ ] **Step 3: Implement** (append to `assets/logic.js`)

```js
export function costSummary(picks) {
  let from = 0;
  let approx = false;
  for (const c of picks) {
    from += c.cost.from;
    if (c.cost.perDay || c.cost.to != null || c.sessionRule === "choose") approx = true;
  }
  return { from, approx };
}
```

- [ ] **Step 4: Run to verify pass** — `node --test test/logic.test.mjs` → PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: per-child cost summary with approximate flag"
```

---

### Task 6: `logic.js` — filtering & search

**Files:**
- Modify: `assets/logic.js`
- Test: `test/logic.test.mjs` (append)

- [ ] **Step 1: Append failing tests** (these run against the real dataset — import it)

```js
import { filterClubs, defaultFilters } from "../assets/logic.js";
import { CLUBS } from "../assets/clubs.js";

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
```

- [ ] **Step 2: Run to verify failure** — FAIL (`filterClubs` not exported).

- [ ] **Step 3: Implement** (append to `assets/logic.js`)

```js
export function defaultFilters() {
  return { years: ["1", "2"], pillars: [], terms: [], freeOnly: false, query: "" };
}

export function filterClubs(clubs, f) {
  const q = f.query.trim().toLowerCase();
  return clubs.filter((c) => {
    if (!c.years.some((y) => f.years.includes(y))) return false;
    if (f.pillars.length && !f.pillars.includes(c.pillar)) return false;
    if (f.terms.length && !f.terms.some((t) => c.terms[t])) return false;
    if (f.freeOnly && !c.free) return false;
    if (q && !c.name.toLowerCase().includes(q)) return false;
    return true;
  });
}
```

- [ ] **Step 4: Run to verify pass** — `node --test test/logic.test.mjs` → PASS (19 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: club filtering and search"
```

---

### Task 7: `logic.js` — sorting

**Files:**
- Modify: `assets/logic.js`
- Test: `test/logic.test.mjs` (append)

- [ ] **Step 1: Append failing tests**

```js
import { sortClubs } from "../assets/logic.js";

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
  assert.ok(out[0].name.localeCompare(out[1].name) <= 0);
  assert.equal(CLUBS.map((c) => c.id).join(","), before);
});
```

- [ ] **Step 2: Run to verify failure** — FAIL (`sortClubs` not exported).

- [ ] **Step 3: Implement** (append to `assets/logic.js`)

```js
export function sortClubs(clubs, key) {
  const copy = [...clubs];
  const dayRank = (c) =>
    c.sessions.length ? DAY_ORDER.indexOf(c.sessions[0].day) : DAY_ORDER.length;
  const cmp = {
    name: (a, b) => a.name.localeCompare(b.name),
    pillar: (a, b) => a.pillar.localeCompare(b.pillar) || a.name.localeCompare(b.name),
    cost: (a, b) => a.cost.from - b.cost.from || a.name.localeCompare(b.name),
    day: (a, b) => dayRank(a) - dayRank(b) || a.name.localeCompare(b.name),
  }[key] ?? ((a, b) => a.name.localeCompare(b.name));
  return copy.sort(cmp);
}
```

- [ ] **Step 4: Run to verify pass** — `node --test test/logic.test.mjs` → PASS (22 tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: club sorting by name, pillar, cost, day"
```

---

### Task 8: `logic.js` — localStorage state (load/save/migrate/prune)

**Files:**
- Modify: `assets/logic.js`
- Test: `test/logic.test.mjs` (append)

- [ ] **Step 1: Append failing tests** (fake storage object — no browser needed)

```js
import { loadState, saveState, emptyState, STORAGE_KEY } from "../assets/logic.js";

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
```

- [ ] **Step 2: Run to verify failure** — FAIL (`loadState` not exported).

- [ ] **Step 3: Implement** (append to `assets/logic.js`)

```js
export const STORAGE_KEY = "stcats-clubs-v1";

export function emptyState() {
  return { version: 1, children: [] };
}

export function loadState(storage, validClubIds) {
  let raw;
  try {
    raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    return emptyState();
  }
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.children)) return emptyState();
  // version 1 is current; future migrations branch on raw.version here.
  const children = raw.children
    .filter(
      (ch) =>
        ch && typeof ch.id === "string" && typeof ch.name === "string" &&
        ["1", "2"].includes(ch.year) && Array.isArray(ch.picks)
    )
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      year: ch.year,
      picks: ch.picks.filter((p) => validClubIds.has(p)),
    }));
  return { version: 1, children };
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false; // private mode / quota — app keeps working in-memory
  }
}
```

- [ ] **Step 4: Run all tests** — `node --test test/` → PASS (27 logic + 5 data tests).

- [ ] **Step 5: Commit**

```bash
git add assets/logic.js test/logic.test.mjs
git commit -m "feat: localStorage state with validation, pruning and corrupt-data recovery"
```

---

### Task 9: Page shell — `index.html` + `assets/styles.css`

Static structure only; `app.js` (Tasks 10–11) fills the dynamic regions.

**Files:**
- Create: `index.html`, `assets/styles.css`

- [ ] **Step 1: Write `index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>St Cat's Y1 & Y2 Clubs Planner 2026–27</title>
<meta name="description" content="Unofficial parent helper: browse, compare and plan St Catherine's Lower School Year 1 & 2 co-curricular clubs.">
<link rel="stylesheet" href="assets/styles.css">
</head>
<body>
<div class="disclaimer">Unofficial parent helper — always confirm details and sign up on <strong>SchoolsBuddy</strong>. Sign-ups close <strong>Sun 21 June</strong>.</div>

<header>
  <h1>St Catherine's — Year 1 &amp; 2 Clubs 2026–27</h1>
  <p>Browse the clubs, then build each child's plan: clashes, costs and the week at a glance.</p>
</header>

<nav class="tabs" role="tablist">
  <button id="tab-browse" class="tab active" role="tab" aria-selected="true">Browse clubs</button>
  <button id="tab-kids" class="tab" role="tab" aria-selected="false">My children <span id="kid-count"></span></button>
</nav>

<main>
  <section id="view-browse" role="tabpanel">
    <div class="controls">
      <input id="search" type="search" placeholder="Search clubs…" aria-label="Search clubs">
      <div class="chip-row" id="year-chips">
        <label class="chip"><input type="checkbox" value="1" checked> Year 1</label>
        <label class="chip"><input type="checkbox" value="2" checked> Year 2</label>
      </div>
      <div class="chip-row" id="pillar-chips">
        <label class="chip"><input type="checkbox" value="Arts"> Arts</label>
        <label class="chip"><input type="checkbox" value="Design"> Design</label>
        <label class="chip"><input type="checkbox" value="Intellectual"> Intellectual</label>
        <label class="chip"><input type="checkbox" value="Leadership"> Leadership</label>
        <label class="chip"><input type="checkbox" value="Sport"> Sport</label>
      </div>
      <div class="chip-row" id="term-chips">
        <label class="chip"><input type="checkbox" value="autumn"> Autumn</label>
        <label class="chip"><input type="checkbox" value="spring"> Spring</label>
        <label class="chip"><input type="checkbox" value="summer"> Summer</label>
        <label class="chip"><input type="checkbox" id="free-only"> Free only</label>
      </div>
      <div class="sort-row">
        <label for="sort">Sort:</label>
        <select id="sort">
          <option value="name">Name</option>
          <option value="pillar">Pillar</option>
          <option value="cost">Cost (low → high)</option>
          <option value="day">Day of week</option>
        </select>
        <span class="count" id="count"></span>
      </div>
    </div>
    <div id="club-list" class="club-list"></div>
  </section>

  <section id="view-kids" role="tabpanel" hidden>
    <form id="add-child" class="add-child">
      <input id="child-name" type="text" placeholder="Child's name" maxlength="30" required>
      <select id="child-year" aria-label="Year group">
        <option value="1">Year 1</option>
        <option value="2">Year 2</option>
      </select>
      <button type="submit">Add child</button>
    </form>
    <p id="storage-warning" class="warn" hidden>Can't save on this device (private browsing?) — your plan will be lost on reload.</p>
    <div id="children-list"></div>
  </section>
</main>

<footer>
  <section>
    <h2>Key dates</h2>
    <ul id="key-dates"></ul>
  </section>
  <section>
    <h2>Good to know</h2>
    <ul id="good-to-know"></ul>
  </section>
  <section>
    <h2>No clubs on</h2>
    <ul id="no-club-dates"></ul>
  </section>
  <section class="privacy">
    <p>Your children's names and picks are saved only in this browser. Nothing is sent anywhere.</p>
    <button id="clear-data" type="button">Clear my data</button>
    <p class="credit">Unofficial. Data transcribed from the 2026–27 Co-Curricular Programme Booklet.</p>
  </section>
</footer>

<script type="module" src="assets/app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `assets/styles.css`**

```css
:root {
  --navy: #1a2b4a;
  --red: #7a1f2b;
  --bg: #f7f7f5;
  --line: #dcdce0;
  --warn-bg: #fdecea;
  --warn: #b3261e;
  --ok: #137333;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  background: var(--bg);
  color: #1c1c1c;
  -webkit-text-size-adjust: 100%;
}
.disclaimer {
  background: #fbeec1;
  color: #5b4a12;
  font-size: 13px;
  padding: 8px 14px;
  text-align: center;
  position: sticky;
  top: 0;
  z-index: 10;
  border-bottom: 1px solid #e8d99a;
}
header { background: var(--navy); color: #fff; padding: 16px 18px; }
header h1 { font-size: 19px; margin: 0 0 4px; }
header p { font-size: 13px; margin: 0; opacity: .85; }

.tabs { display: flex; background: #fff; border-bottom: 2px solid var(--line); }
.tab {
  flex: 1; padding: 12px 8px; font-size: 15px; border: none; background: none;
  cursor: pointer; color: #555; border-bottom: 3px solid transparent;
}
.tab.active { color: var(--red); border-bottom-color: var(--red); font-weight: 700; }

.controls { padding: 12px 14px; background: #fff; border-bottom: 1px solid var(--line); }
#search { width: 100%; padding: 10px 12px; font-size: 15px; border: 1px solid var(--line); border-radius: 8px; margin-bottom: 10px; }
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.chip {
  display: inline-flex; align-items: center; gap: 5px; font-size: 13px;
  border: 1px solid var(--line); border-radius: 16px; padding: 5px 11px;
  background: #fafafa; cursor: pointer; user-select: none;
}
.chip:has(input:checked) { background: var(--navy); color: #fff; border-color: var(--navy); }
.chip input { margin: 0; accent-color: var(--red); }
.sort-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.count { margin-left: auto; color: #666; font-size: 12px; }

.club-list { padding: 10px 12px 40px; display: grid; gap: 10px; }
@media (min-width: 768px) { .club-list { grid-template-columns: 1fr 1fr; padding: 16px; } }
@media (min-width: 1100px) { .club-list { grid-template-columns: 1fr 1fr 1fr; } }

.club-card { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
.club-card h3 { margin: 0 0 6px; font-size: 16px; color: var(--navy); }
.meta { font-size: 13px; color: #444; display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 8px; }
.pill { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; color: #fff; }
.p-arts { background: #7a1f2b; } .p-design { background: #9a3412; }
.p-intellectual { background: #1a2b4a; } .p-leadership { background: #155e63; }
.p-sport { background: #3b3b6d; }
.yr-badge { font-weight: 700; color: var(--navy); font-size: 12px; }
.card-actions { display: flex; gap: 8px; margin-top: 4px; }
.card-actions button {
  flex: 1; padding: 8px; font-size: 14px; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--line); background: #fafafa;
}
.card-actions .add { background: var(--red); border-color: var(--red); color: #fff; }
.details { font-size: 13px; line-height: 1.5; border-top: 1px dashed var(--line); margin-top: 10px; padding-top: 10px; }
.details dt { font-weight: 700; color: var(--navy); margin-top: 6px; }
.details dd { margin: 0; }
.flag { display: block; margin-top: 6px; font-size: 12.5px; }
.flag.warn { color: var(--warn); font-weight: 600; }

.add-child { display: flex; gap: 8px; padding: 14px; background: #fff; border-bottom: 1px solid var(--line); }
.add-child input[type=text] { flex: 1; padding: 10px; font-size: 15px; border: 1px solid var(--line); border-radius: 8px; min-width: 0; }
.add-child select, .add-child button { padding: 10px; font-size: 14px; border-radius: 8px; border: 1px solid var(--line); }
.add-child button { background: var(--navy); color: #fff; border-color: var(--navy); cursor: pointer; }

.child-card { background: #fff; border: 1px solid var(--line); border-radius: 10px; margin: 12px; padding: 14px; }
.child-card h3 { margin: 0; font-size: 17px; color: var(--navy); display: flex; align-items: center; gap: 8px; }
.child-card h3 .remove { margin-left: auto; font-size: 12px; color: #888; background: none; border: none; cursor: pointer; }
.pick-row { display: flex; align-items: baseline; gap: 8px; padding: 7px 0; border-bottom: 1px solid #f0f0ee; font-size: 14px; }
.pick-row .when { color: #555; font-size: 12.5px; }
.pick-row .cost { margin-left: auto; white-space: nowrap; font-size: 13px; }
.pick-row .unpick { border: none; background: none; color: var(--warn); cursor: pointer; font-size: 13px; }
.clash-banner { background: var(--warn-bg); color: var(--warn); border-radius: 8px; padding: 8px 10px; font-size: 13px; margin: 8px 0; }
.clash-banner.possible { background: #fef7e0; color: #8a6d00; }
.total { font-weight: 700; color: var(--navy); margin-top: 10px; font-size: 15px; }
.empty-note { color: #777; font-size: 14px; padding: 24px 16px; text-align: center; }

.week { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 12px; }
.week .day { background: #fafafa; border: 1px solid var(--line); border-radius: 6px; padding: 4px; min-height: 56px; }
.week .day h4 { margin: 0 0 4px; font-size: 10.5px; text-align: center; color: #666; text-transform: uppercase; }
.week .slot {
  font-size: 9.5px; line-height: 1.25; background: var(--navy); color: #fff;
  border-radius: 4px; padding: 3px 4px; margin-bottom: 3px; overflow-wrap: break-word;
}
.week .slot.clash { background: var(--warn); }
.week .slot.maybe { outline: 2px dashed #c9a227; }
.flex-note { font-size: 12px; color: #555; margin-top: 6px; }

footer { background: var(--navy); color: #e8e8ee; padding: 20px 16px 40px; font-size: 13px; line-height: 1.6; }
footer h2 { font-size: 14px; color: #fff; margin: 18px 0 6px; }
footer ul { margin: 0; padding-left: 18px; }
footer .privacy { margin-top: 22px; border-top: 1px solid #34466b; padding-top: 14px; }
footer .credit { opacity: .7; font-size: 12px; }
#clear-data { background: none; border: 1px solid #5b6c92; color: #cfd6e6; border-radius: 8px; padding: 7px 12px; cursor: pointer; }
.warn { background: var(--warn-bg); color: var(--warn); padding: 8px 14px; font-size: 13px; margin: 0; }
@media (min-width: 768px) {
  footer { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0 24px; }
}
```

- [ ] **Step 3: Smoke check the static shell**

```bash
python3 -m http.server 8788 &
sleep 1
curl -s http://localhost:8788/ | grep -c "view-browse"   # expect 1
kill %1
```

- [ ] **Step 4: Commit**

```bash
git add index.html assets/styles.css
git commit -m "feat: page shell and mobile-first styling"
```

---

### Task 10: `app.js` — browse view (cards, filters, details, add-to-child)

**Files:**
- Create: `assets/app.js`

- [ ] **Step 1: Write `assets/app.js`** (full file; the children-view functions referenced here are added in Task 11 — include their stubs now exactly as shown at the bottom)

```js
import { CLUBS, GLOBAL_INFO } from "./clubs.js";
import {
  DAY_ORDER, defaultFilters, filterClubs, sortClubs,
  findClashes, costSummary, loadState, saveState, emptyState, STORAGE_KEY,
} from "./logic.js";

// ---------- state ----------
const VALID_IDS = new Set(CLUBS.map((c) => c.id));
const CLUB_BY_ID = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
const storage = window.localStorage;
let state = loadState(storage, VALID_IDS);
let filters = defaultFilters();
let sortKey = "name";
const expanded = new Set(); // club ids with open details

function persist() {
  const ok = saveState(storage, state);
  document.getElementById("storage-warning").hidden = ok;
}

// ---------- tiny helpers ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function sessionsLabel(club) {
  if (club.sessionRule === "flexible") return "Day arranged individually";
  const parts = club.sessions.map((s) => `${s.day} ${s.start}–${s.end}`);
  return club.sessionRule === "choose" ? parts.join(" and/or ") : parts.join(" + ");
}

const SIGNUP_LABEL = {
  schoolsbuddy: "SchoolsBuddy (8–21 June)",
  "music-form": "⚠ NOT SchoolsBuddy — email Mr Evans (patrick.evans@stcatherines.gr)",
  "tennis-form": "⚠ NOT SchoolsBuddy — separate Tennis application form",
  "tell-teacher": "No sign-up — child tells their class teacher in September",
};

// ---------- browse view ----------
function clubCard(club) {
  const open = expanded.has(club.id);
  const years = club.years.map((y) => `Y${y}`).join(" · ");
  const flags = [
    club.medicalId ? `<span class="flag warn">🩺 Sports Medical ID required (cardiologist-signed)</span>` : "",
    club.paidToInstructor ? `<span class="flag">💳 Paid directly to the instructor</span>` : "",
    club.signup !== "schoolsbuddy" ? `<span class="flag warn">📋 ${esc(SIGNUP_LABEL[club.signup])}</span>` : "",
  ].join("");
  const details = !open ? "" : `
    <dl class="details">
      <dd>${esc(club.description)}</dd>
      <dt>Teacher</dt><dd>${esc(club.teacher)}</dd>
      <dt>Term</dt><dd>${esc(club.termLabel)}</dd>
      <dt>Sign up</dt><dd>${esc(SIGNUP_LABEL[club.signup])}</dd>
      ${club.notes ? `<dt>Notes</dt><dd>${esc(club.notes)}</dd>` : ""}
      ${flags ? `<dt>Flags</dt><dd>${flags}</dd>` : ""}
    </dl>`;
  return `
    <article class="club-card" data-id="${club.id}">
      <h3>${esc(club.name)}${club.variant ? ` <small>(${esc(club.variant)})</small>` : ""}</h3>
      <div class="meta">
        <span class="pill p-${club.pillar.toLowerCase()}">${club.pillar}</span>
        <span class="yr-badge">${years}</span>
        <span>${esc(sessionsLabel(club))}</span>
        <span><strong>${esc(club.cost.display)}</strong></span>
      </div>
      <div class="card-actions">
        <button class="add" data-act="add" data-id="${club.id}">★ Add to…</button>
        <button data-act="details" data-id="${club.id}">${open ? "▾ Hide" : "▸ Details"}</button>
      </div>
      ${details}
    </article>`;
}

function renderBrowse() {
  const list = sortClubs(filterClubs(CLUBS, filters), sortKey);
  $("#club-list").innerHTML =
    list.map(clubCard).join("") ||
    `<p class="empty-note">No clubs match these filters.</p>`;
  $("#count").textContent = `${list.length} of ${CLUBS.length} clubs`;
}

function pickChildFor(clubId) {
  const club = CLUB_BY_ID[clubId];
  const eligible = state.children.filter((ch) => club.years.includes(ch.year));
  if (state.children.length === 0) {
    alert("Add a child first — switching to the My children tab.");
    showView("kids");
    return;
  }
  if (eligible.length === 0) {
    alert(`${club.name} is for Year ${club.years.join(" & ")} only — none of your children match.`);
    return;
  }
  let child = eligible[0];
  if (eligible.length > 1) {
    const names = eligible.map((ch, i) => `${i + 1}: ${ch.name}`).join("\n");
    const ans = prompt(`Add "${club.name}" to which child?\n${names}\n\nEnter a number:`);
    const idx = Number(ans) - 1;
    if (!Number.isInteger(idx) || !eligible[idx]) return;
    child = eligible[idx];
  }
  if (!child.picks.includes(clubId)) child.picks.push(clubId);
  persist();
  renderKids();
  showView("kids");
}

// ---------- view switching ----------
function showView(which) {
  const browse = which === "browse";
  $("#view-browse").hidden = !browse;
  $("#view-kids").hidden = browse;
  $("#tab-browse").classList.toggle("active", browse);
  $("#tab-kids").classList.toggle("active", !browse);
  $("#tab-browse").setAttribute("aria-selected", browse);
  $("#tab-kids").setAttribute("aria-selected", !browse);
}

// ---------- wiring ----------
function readChips(containerId) {
  return [...document.querySelectorAll(`#${containerId} input:checked`)]
    .map((i) => i.value)
    .filter((v) => v !== "on"); // skip the free-only checkbox inside term-chips
}

function wire() {
  $("#tab-browse").addEventListener("click", () => showView("browse"));
  $("#tab-kids").addEventListener("click", () => showView("kids"));

  $("#search").addEventListener("input", (e) => {
    filters.query = e.target.value;
    renderBrowse();
  });
  for (const id of ["year-chips", "pillar-chips", "term-chips"]) {
    document.getElementById(id).addEventListener("change", () => {
      filters.years = readChips("year-chips");
      if (filters.years.length === 0) filters.years = ["1", "2"]; // never empty
      filters.pillars = readChips("pillar-chips");
      filters.terms = readChips("term-chips").filter((t) =>
        ["autumn", "spring", "summer"].includes(t));
      filters.freeOnly = $("#free-only").checked;
      renderBrowse();
    });
  }
  $("#sort").addEventListener("change", (e) => {
    sortKey = e.target.value;
    renderBrowse();
  });

  $("#club-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "details") {
      expanded.has(btn.dataset.id) ? expanded.delete(btn.dataset.id) : expanded.add(btn.dataset.id);
      renderBrowse();
    } else if (btn.dataset.act === "add") {
      pickChildFor(btn.dataset.id);
    }
  });

  $("#add-child").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#child-name").value.trim();
    if (!name) return;
    state.children.push({
      id: crypto.randomUUID(),
      name,
      year: $("#child-year").value,
      picks: [],
    });
    $("#child-name").value = "";
    persist();
    renderKids();
  });

  $("#children-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const child = state.children.find((c) => c.id === btn.dataset.child);
    if (!child) return;
    if (btn.dataset.act === "remove-child" && confirm(`Remove ${child.name} and their picks?`)) {
      state.children = state.children.filter((c) => c.id !== child.id);
    } else if (btn.dataset.act === "unpick") {
      child.picks = child.picks.filter((p) => p !== btn.dataset.id);
    }
    persist();
    renderKids();
  });

  $("#clear-data").addEventListener("click", () => {
    if (!confirm("Delete all children and picks saved in this browser?")) return;
    storage.removeItem(STORAGE_KEY);
    state = emptyState();
    renderKids();
  });
}

// ---------- footer ----------
function renderFooter() {
  const d = GLOBAL_INFO.signupDates;
  $("#key-dates").innerHTML = [
    `Sign-ups open: <strong>${d.open}</strong>`,
    `Sign-ups close: <strong>${d.close}</strong>`,
    `Allocations: ${d.allocations}`,
    `Join requests re-open: ${d.reopen}`,
    GLOBAL_INFO.clubDates,
  ].map((x) => `<li>${x}</li>`).join("");
  $("#good-to-know").innerHTML = [
    GLOBAL_INFO.ranking, GLOBAL_INFO.priceNote, GLOBAL_INFO.medicalId,
    GLOBAL_INFO.lateBus, GLOBAL_INFO.safeAfterSchool,
    GLOBAL_INFO.withdrawal, GLOBAL_INFO.viability,
  ].map((x) => `<li>${esc(x)}</li>`).join("");
  $("#no-club-dates").innerHTML =
    GLOBAL_INFO.noClubDates.map((x) => `<li>${esc(x)}</li>`).join("");
}

// ---------- children view (Task 11 fills this in) ----------
function renderKids() {
  $("#kid-count").textContent = state.children.length ? `(${state.children.length})` : "";
  $("#children-list").innerHTML =
    `<p class="empty-note">Child planner coming in Task 11.</p>`;
}

// ---------- boot ----------
wire();
renderFooter();
renderBrowse();
renderKids();
persist(); // surfaces the storage warning immediately if saving is impossible
```

- [ ] **Step 2: Manual smoke test**

```bash
python3 -m http.server 8788
```
Open http://localhost:8788 in a browser at iPhone width (DevTools responsive mode):
- 23 clubs shown; "23 of 23 clubs".
- Unticking Year 2 hides Gymnastics/Dance Club; search "robot" leaves 1 card.
- "Free only" leaves French Singing Club. Sort by cost puts it first.
- ▸ Details expands description/teacher/sign-up/flags; Tennis and Music show the NOT-SchoolsBuddy warning.
- ★ Add to… with no children alerts and switches tab.
- Footer shows dates, good-to-know, no-club dates. No console errors.

- [ ] **Step 3: Run all tests still green** — `node --test test/` → PASS.

- [ ] **Step 4: Commit**

```bash
git add assets/app.js
git commit -m "feat: browse view — cards, filters, sort, details, footer"
```

---

### Task 11: `app.js` — children planner (picks, clashes, totals, weekly strip)

**Files:**
- Modify: `assets/app.js` (replace the Task-10 stub `renderKids` with the implementation below)

- [ ] **Step 1: Replace the `renderKids` stub**

Delete the stub `renderKids` function and insert:

```js
function weeklyStrip(picked, clashes) {
  const clashIds = new Set(clashes.flatMap((x) => [x.a.id, x.b.id]));
  const possibleIds = new Set(
    clashes.filter((x) => x.possible).flatMap((x) => [x.a.id, x.b.id]));
  const fixed = picked.filter((c) => c.sessionRule !== "flexible");
  const flex = picked.filter((c) => c.sessionRule === "flexible");
  const cols = DAY_ORDER.map((day) => {
    const slots = fixed
      .flatMap((c) => c.sessions.filter((s) => s.day === day).map((s) => ({ c, s })))
      .sort((a, b) => a.s.start.localeCompare(b.s.start))
      .map(({ c, s }) => {
        const cls = clashIds.has(c.id)
          ? (possibleIds.has(c.id) ? "slot maybe" : "slot clash")
          : "slot";
        return `<div class="${cls}" title="${esc(c.name)} ${s.start}–${s.end}">
          ${esc(s.start)} ${esc(c.name)}</div>`;
      })
      .join("");
    return `<div class="day"><h4>${day}</h4>${slots}</div>`;
  }).join("");
  const flexNote = flex.length
    ? `<p class="flex-note">Flexible day (arrange directly): ${flex.map((c) => esc(c.name)).join(", ")}</p>`
    : "";
  return `<div class="week">${cols}</div>${flexNote}`;
}

function childCard(child) {
  const picked = child.picks.map((id) => CLUB_BY_ID[id]).filter(Boolean);
  const clashes = findClashes(picked);
  const { from, approx } = costSummary(picked);

  const rows = picked.map((c) => `
    <div class="pick-row">
      <span>${esc(c.name)}${c.variant ? ` (${esc(c.variant)})` : ""}</span>
      <span class="when">${esc(sessionsLabel(c))}</span>
      <span class="cost">${esc(c.cost.display)}</span>
      <button class="unpick" data-act="unpick" data-child="${child.id}" data-id="${c.id}">remove</button>
    </div>`).join("");

  const clashBanners = clashes.map((x) => `
    <div class="clash-banner${x.possible ? " possible" : ""}">
      ${x.possible ? "⚠ Possible clash" : "⚠ Clash"} on <strong>${x.day}</strong>:
      ${esc(x.a.name)} and ${esc(x.b.name)}${x.possible ? " — depends which day you choose" : ""}.
    </div>`).join("");

  const total = picked.length
    ? `<p class="total">Total: ${approx ? "from " : ""}€${from.toLocaleString("en")}/year${
        approx ? " <small>(some picks are per-day or range priced)</small>" : ""}</p>`
    : `<p class="empty-note">No picks yet — add clubs from the Browse tab.</p>`;

  return `
    <div class="child-card">
      <h3>${esc(child.name)} · Year ${child.year}
        <button class="remove" data-act="remove-child" data-child="${child.id}">remove child</button>
      </h3>
      ${rows}${clashBanners}${total}
      ${picked.some((c) => c.sessionRule !== "flexible") || picked.length ? weeklyStrip(picked, clashes) : ""}
    </div>`;
}

function renderKids() {
  $("#kid-count").textContent = state.children.length ? `(${state.children.length})` : "";
  $("#children-list").innerHTML = state.children.length
    ? state.children.map(childCard).join("")
    : `<p class="empty-note">Add a child above, then pick clubs from the Browse tab.<br>Everything stays on this device.</p>`;
}
```

- [ ] **Step 2: Manual verification (phone-width viewport)**

1. Add "Sofia / Year 1" and "Leo / Year 2".
2. Browse → add **Rugby (Y1)** and **Greek Mythology** to Sofia → child card shows a red **⚠ Clash on Mon** banner; both Monday chips in the weekly strip are red.
3. Add **Forest School** to Sofia → total reads "from €1,025/year" (355 + 320 + 350; Rugby is per-day → approx).
4. Add **Football (Boys)** Y2 to Leo → Thu+Sat chips dashed-outlined never red on their own; add **Spanish… (not eligible)** — confirm only Y2 clubs offered to Leo via "Add to…" eligibility check (e.g. Cooking Y1 refuses).
5. Add **Swimming** to Leo → appears under "Flexible day", never clashes.
6. Reload the page → both children and all picks still there.
7. Footer "Clear my data" → confirm → children list empties; reload stays empty.

- [ ] **Step 3: Run all tests** — `node --test test/` → PASS.

- [ ] **Step 4: Commit**

```bash
git add assets/app.js
git commit -m "feat: per-child planner — picks, clash warnings, cost totals, weekly strip"
```

---

### Task 12: Final review, push, deploy to Cloudflare Pages

**Files:** none new.

- [ ] **Step 1: Full test run + serve once more**

```bash
node --test test/
```
Expected: all tests pass (0 fail). Then one last phone-width visual pass per Task 11 Step 2.

- [ ] **Step 2: Push to GitHub**

```bash
git push origin main
```

- [ ] **Step 3: Deploy to Cloudflare Pages**

Confirm with the user which Cloudflare account to use, then either:

(a) **Git-connected (preferred, matches GitHub workflow):** in the CF dashboard → Workers & Pages → Create → Pages → connect `zorakenith/stcats-clubs`, no build command, output directory `/`. Subsequent pushes auto-deploy.

(b) **CLI fallback:**
```bash
npx wrangler pages project create stcats-clubs --production-branch main
npx wrangler pages deploy . --project-name stcats-clubs
```

- [ ] **Step 4: Verify production**

Open the `*.pages.dev` URL on a phone (or phone-width viewport): repeat Task 11 Step 2 items 1–2 and 6. Check the `_headers` CSP took effect (no console CSP errors, `curl -sI <url> | grep -i content-security`).

- [ ] **Step 5: Done — report the URL to the user.**

---

## Self-review notes

- Spec coverage: §4 data → Task 2; §5.1 browse → Tasks 9–10; §5.2 planner → Task 11; §5.3 chrome → Tasks 9–10 (footer); §6 storage → Task 8; §7 error handling → Tasks 8 (corrupt JSON, pruning) & 10 (storage warning); §8 tests → Tasks 2–8; §9 deploy → Task 12; §10 criteria → Task 11/12 manual passes.
- The spec's "clubs missing structured sessions are treated as flexible" is enforced by data convention (only `flexible` clubs have empty `sessions`) and guarded by the data test requiring non-flexible clubs to have sessions.
- Type consistency checked: `sessionRule` values, `cost.{display,from,to,perDay}`, state shape `{version, children:[{id,name,year,picks}]}` are identical across Tasks 2, 4–8, 10–11.
