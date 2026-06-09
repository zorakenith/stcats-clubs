# St Cat's Year 1 & 2 Clubs Planner — Design Spec

**Date:** 2026-06-09
**Status:** Approved pending user review
**Source of truth:** *2026-27 St Catherine's Lower School Co-Curricular Programme Booklet* (47-page PDF), cross-checked against the existing `stcats_year1_year2_clubs.html` prototype.

## 1. Purpose — a decision tool, not a directory

Parents of Year 1 / Year 2 children must submit ranked club preferences on SchoolsBuddy between **Mon 8 June and Sun 21 June 2026** (allocations Fri 26 June). The booklet is 47 pages; the decision actually requires answering, per child:

1. Which clubs is my child eligible for, and what are they?
2. Do my tentative picks **clash** (same day, overlapping time)?
3. What will it **cost** in total (including per-day-per-week pricing)?
4. What does my child's **week look like** with these picks?
5. What else must I do (Sports Medical ID, separate sign-up forms, late bus)?

The site exists to answer those five questions on a phone, in minutes. Every feature below must serve the decision; anything that doesn't is out of scope.

It is an **unofficial parent helper, shared publicly** on a `*.pages.dev` URL, with a persistent disclaimer to confirm everything on SchoolsBuddy. No personal data ever leaves the device.

## 2. Scope

**In scope**
- All 23 club offerings available to Year 1 and/or Year 2 (verified complete against the booklet — all five pillars, the day-by-day schedules pp.34–44, and the breaktime schedule p.45).
- Browse: search, filter, sort, mobile-first cards / desktop table.
- Plan: per-child shortlists with clash detection, cost totals, weekly strip.
- Persistence: `localStorage` only.
- Static deploy to Cloudflare Pages.

**Out of scope**
- Reception/Nursery and Years 3–6 clubs (data model must not preclude adding them later).
- Any backend, accounts, analytics, or sync between devices.
- Actual sign-up integration — the site links/points to SchoolsBuddy and the separate forms, nothing more.
- Remembering filter state across visits (only children + picks persist).

## 3. Architecture

Dependency-free static site, no build step:

```
stcats-clubs/
  index.html
  assets/styles.css        # mobile-first, St Cat's navy/red theme
  assets/clubs.js          # data: 23 club records + global notes/dates (pure data)
  assets/logic.js          # pure functions: filter, sort, overlap, clash, cost, storage
  assets/app.js            # DOM rendering, event wiring, view switching
  test/logic.test.mjs      # node:test unit tests for logic.js (zero deps)
  _headers                 # CSP + caching for CF Pages
  README.md
docs/superpowers/specs/    # this document
```

`logic.js` must work in Node (for tests) and the browser: plain ESM, no DOM access, `localStorage` passed in as a parameter (storage adapter), so every decision-critical computation (clash, cost, filter) is unit-tested.

## 4. Data model

Each club is one record in `clubs.js`:

```js
{
  id: "football-boys-y1",
  name: "Football (Boys)",
  pillar: "Sport",            // Arts | Design | Intellectual | Leadership | Sport
  years: ["1"],               // eligibility
  variant: "Boys",            // Boys | Girls | null — display + dedup hint
  sessions: [                 // structured for clash detection + weekly strip
    { day: "Wed", start: "15:40", end: "16:40" },
    { day: "Sat", start: "10:00", end: "11:00" }
  ],
  sessionRule: "all",         // "all" = attend every session listed (price covers all)
                              // "choose" = pick day(s); price is per day per week
                              // "flexible" = day arranged individually (Swimming, Music, Tennis)
  termLabel: "Sept–June",
  terms: { autumn: true, spring: true, summer: true },
  cost: { display: "€355", from: 355, perDay: true },  // perDay → multi-day multiplies
  free: false,
  teacher: "Coaching team (Stathakopoulos et al.)",
  description: "Skills and game play; matches against opposition at weekends from Year 2.",
  signup: "schoolsbuddy",     // schoolsbuddy | music-form | tennis-form | tell-teacher
  paidToInstructor: false,    // Dance, Ballet, all €950 design courses
  medicalId: true,            // every Sport-pillar club
  notes: "Late bus departs 17:00 — Saturday session needs own transport."
}
```

Eligibility subtlety the model must carry: clubs that differ by year (Football Boys: Y1 = Wed+Sat, Y2 = Thu+Sat) are **separate records**; the year filter and the child's year pick the right one automatically.

`clubs.js` also exports the **global facts** used in the UI chrome: sign-up dates, club run dates (14 Sep 2026 – 18 Jun 2027), no-club dates (half terms/holidays from p.47), Safe After School, late bus (17:00 daily, separate registration), the multi-day pricing rule, withdrawal policy (2 weeks free withdrawal), and the minimum-numbers viability caveat.

### Data accuracy notes (booklet → records)
- **Robotics Y1–2:** Tue & Thu listed, but children sign up for **one session only** (material repeats) → `sessionRule: "choose"`, prominent note.
- **Swimming:** Autumn (Sept–Oct) + Summer (May–June) blocks only, €75 each, Mon–Fri flexible → `sessionRule: "flexible"`, `terms.spring: false`.
- **Gymnastics (Y2):** Tue **and** Sat both required → `sessionRule: "all"`, €700 covers both.
- **"Sept–May" design clubs** (€950, Ms Pagona): run into summer term but end in May; paid directly to instructor.
- **Classical Ballet (Y2):** Fri and/or Sat, €200 per day per week → `sessionRule: "choose"`, `perDay: true`.
- **After-School Music (Y2+):** €690–€1,350 by lesson length; sign-up via Mr Evans, not SchoolsBuddy.
- **Tennis:** day/time by request; group-size pricing €390–€1,280; separate form.
- **French Singing Club (Y2):** free, Wednesday lunchtime, no online sign-up — child tells the class teacher in September.

## 5. UI — two views, one toggle

Segmented control in the header: **[ Browse clubs | My children (n) ]**. Sticky disclaimer banner above it: *“Unofficial parent helper — always confirm details and sign up on SchoolsBuddy. Sign-ups close Sun 21 June.”*

### 5.1 Browse view
- **Controls:** text search (club name); Year 1 / Year 2 toggles; pillar chips (×5); term chips (Autumn/Spring/Summer); “Free only”; sort menu (Name, Pillar, Cost low→high, Day of week). Live count (“14 of 23 clubs”).
- **Cards (mobile, <768px):** name + pillar pill + year badge(s) · day/time summary · cost · two actions: **★ Add to…** (child picker; if no children yet, prompts to add one) and **▸ Details**.
- **Details (expand in place):** description, teacher, term + dates, sign-up route (with explicit warning when not SchoolsBuddy), flags — 🩺 Sports Medical ID required, 💳 paid directly to instructor, ⏱ late-bus relevance, plus club-specific notes (Robotics one-session rule, Swimming blocks, etc.).
- **Table (≥768px):** the same data as sortable columns; row click expands details. Visual lineage from the original prototype (red header, navy accents, pillar pills).

### 5.2 My children view (the decision surface)
- **Add child:** name (free text) + year (1 or 2). Multiple children supported. Edit/remove.
- **Child card:** lists picked clubs (only clubs matching the child's year are offered); each pick shows day/time and cost; remove with one tap.
- **Clash detection:** two picks clash when any of their fixed sessions share a day and overlapping `[start, end)` times. `flexible` clubs never hard-clash — rendered with an “flexible day — arrange directly” chip instead. Clash renders as a ⚠ row-level warning naming both clubs, and the weekly strip shows the collision.
- **Cost total:** per child, summing `cost.from`; displayed as **“from €X/year”** whenever any pick has `perDay: true`, a range (Music/Tennis), or a choose-your-days rule — with a footnote explaining per-day multiplication. Free clubs add €0 and say so.
- **Weekly strip:** compact Mon–Sat columns per child; picked clubs appear as chips positioned roughly by start time (15:40 / 16:45 / Sat morning bands — not a full calendar). Clashing chips highlighted. This is the “what does the week look like” answer.

### 5.3 Static chrome (footer / info panel)
- Key dates timeline: sign-up open 8 Jun → close 21 Jun 23:59 → allocations 26 Jun → join requests reopen 20 Jul → clubs run 14 Sep 2026 – 18 Jun 2027.
- No-club dates list (October half term, Christmas, Feb half term, Clean Monday, 25 Mar, INSET 26 Mar, Easter, Whit Monday, final week).
- SchoolsBuddy ranking mechanics (1 = top priority, up to five preferences per slot, random allocation by preference — no need to rush).
- Sports Medical ID, Safe After School hours, late bus, payment/withdrawal policy summary.
- Privacy line: “Your children’s names and picks are saved only in this browser. Nothing is sent anywhere.” + **Clear my data** button.

## 6. Persistence

`localStorage` key `stcats-clubs-v1`:

```js
{ version: 1, children: [ { id, name, year: "1"|"2", picks: ["club-id", ...] } ] }
```

- Read once at startup through the storage adapter; write on every mutation.
- `version` field + migration scaffold so a future data change doesn’t strand users.
- Unknown club ids in `picks` (e.g. after a data correction) are dropped silently on load.
- Storage unavailable (private mode) → app still works, with a one-line “can’t save on this device” notice.

## 7. Error handling

- All rendering from a known-good static dataset — no network fetches, so no loading/error states in Browse.
- Defensive `JSON.parse` around storage reads; corrupt state → reset to empty with notice rather than crash.
- Clash/cost functions are total: any club record missing structured sessions is treated as `flexible` (never blocks, never falsely clashes).

## 8. Testing

`test/logic.test.mjs` with `node:test` (run: `node --test`):

- **Overlap:** same-day overlap true; adjacent (`16:40`/`16:40` start) false; different days false; Sat vs Sat true.
- **Clash:** fixed×fixed overlapping → clash; flexible×anything → never; multi-session clubs clash if *any* session collides (e.g. Rugby Mon 15:40 vs Greek Mythology Mon 15:40).
- **Cost:** plain sum; `from €X` flag set when any pick is perDay/range; free = 0.
- **Filter:** year, pillar, term, free-only, search — each individually and combined.
- **Sort:** cost low→high uses `cost.from`, free first; name is locale compare.
- **Storage:** round-trip; corrupt JSON recovery; unknown-pick pruning; version migration no-op.

Manual verification before deploy: open on a phone-width viewport, add two children, reproduce a known clash (Rugby Y1 Mon 15:40 vs Greek Mythology Mon 15:40 — a real one from the data), confirm totals, reload to confirm persistence.

## 9. Deployment

- New GitHub repo (per the user's GitHub-orchestrated workflow), Cloudflare Pages project connected to it (or `wrangler pages deploy` as fallback), serving from repo root. Account + repo name confirmed with the user at deploy time.
- `_headers`: restrictive CSP (no external origins needed), sensible cache headers.
- Success = the `*.pages.dev` URL renders and the manual verification pass above succeeds on it.

## 10. Decision-support success criteria

The build is done when a parent on a phone can, in under five minutes, without the PDF:
1. see every club their Y1/Y2 child can join, with honest costs and flags;
2. shortlist clubs per child and immediately see clashes and a weekly picture;
3. read a total “from €X/year” per child;
4. know exactly which picks need action outside SchoolsBuddy and what the deadlines are;
5. come back two days later on the same phone and find their setup intact.
