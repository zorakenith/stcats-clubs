# Code review findings — branch `claude/club-highlight-arrangement-liuwoo`

Reviewed: 2026-06-10 · Scope: `git diff main...HEAD` (commit 88c6bf9)
Process: 7 finder passes (line-by-line, removed-behavior, cross-file,
reuse, simplification, efficiency, altitude) → independent verification of
each candidate. All 48 unit tests pass; a Playwright browser smoke test of
the new flows also passes.

**Status:** these changes are pushed to this branch only — **not live**
until merged to `main` (Cloudflare Pages deploys `main`).

No crashes or data-loss bugs were found for normal usage. The surviving
findings are robustness gaps around stale stored data (1, 2), one
accessibility regression (3), a display nuance (4), and duplication (5, 6).

---

## 1. `pick.days` not validated against the club's actual sessions — PLAUSIBLE

**Where:** `assets/logic.js:146` (`normalizePick`), interacts with
`effectiveSessions` (logic.js:23), `pickCost` (logic.js:66), and the day
select in `pickControls` (app.js).

`normalizePick` only checks days against `DAY_ORDER` (Mon–Sat), not against
the club's real session days or a canonical order.

**Failure scenario:** a stored pick `{ id: "ballet-y2", days: ["Mon"] }`
(club's days change in next year's data, or edited storage) survives load.
`effectiveSessions()` filters to `[]`, so the club silently vanishes from
the weekly strip and clash detection — while `pickCost()` still charges
€200 as `exact: true` for a day the club doesn't run. Separately, days in
non-canonical order (`["Sat","Fri"]`) never match the select option value
`"Fri,Sat"`, so the select renders as unselected despite a saved choice.

**Suggested fix:** make `loadState` validation club-aware — pass a club map
(not just an ID set) into `normalizePick`; for `choose` clubs drop days not
in `club.sessions` and re-order remaining days to the club's session order;
for `flexible` clubs keep any Mon–Sat day. (~10 lines; same fix covers the
ordering issue.)

## 2. `pick.option` not validated against the club's option keys — CONFIRMED

**Where:** `assets/logic.js:148` (`normalizePick`), `pickCost`
(logic.js:66–71), set-option handler (app.js).

`option` is validated only as "is a string", never against
`club.cost.options[].key` — neither on load nor on change.

**Failure scenario:** user chose tennis "Group of 3 — €528"; a later data
update renames key `group3` → `grp3`; on next load `opts.find()` misses and
`pickCost` silently falls through to the median path — the total becomes
~€648 "(median)" with no notice that the saved choice was discarded.

**Suggested fix:** in the same club-aware `normalizePick` from finding 1,
null out `option` when it isn't one of the club's current option keys.
(Degradation stays graceful, but garbage no longer persists in storage.)

## 3. Select change rebuilds the list without restoring focus — CONFIRMED

**Where:** `assets/app.js:333` — the `#children-list` `change` handler
calls `renderKids()`, which replaces the container's `innerHTML`, destroying
the `<select>` the user just operated.

**Failure scenario:** a keyboard or screen-reader user changes one
day/price select, focus drops to `<body>`, and they must re-navigate the
page for every subsequent control; on iOS the picker dismisses and scroll
can jump. Note the asymmetry: the details-toggle handler in the browse view
*does* restore focus after re-render with `.focus()` (app.js:271) — the
pattern exists but wasn't applied here.

**Suggested fix:** after `renderKids()`, re-query the equivalent select via
`select[data-act="…"][data-child="…"][data-id="…"]` and call `.focus()` on
it (mirroring the details-toggle approach), or update only the affected
child card.

## 4. Sept–May clubs get no partial-duration flag — PLAUSIBLE

**Where:** `assets/logic.js:99` (`termNote`).

`termNote()` derives from `terms{autumn,spring,summer}` only. The four
Sept–May clubs (Architectural Crafts, Little Architects ×2, Future
Creatives) have all three terms `true` (they run into May = summer term),
so they show no ⏳ flag — yet they don't run the full year, unlike most
Sept–June clubs. Only Swimming currently gets a flag.

**Failure scenario:** a parent scanning for full-year clubs sees no warning
that these stop before June. This under-delivers on request F ("how do we
show clubs that don't run all terms").

**Suggested fix:** decide the desired semantics — either add an explicit
data field (e.g. `endsEarly: "May"`) surfaced next to the term flag, or
derive a flag from `termLabel` when it's narrower than Sept–June. This is a
product call, not a mechanical fix.

## 5. Pick-membership predicate duplicated 4× — cleanup

**Where:** `assets/app.js` — `child.picks.some((p) => p.id === clubId)`
appears in `pickedByNames` (~105), `clubCard` (~130), `handleAdd` (~202),
and the `add-for` click handler (~277).

**Cost:** if pick identity ever changes (e.g. per-term picks), four sites
must change in lockstep; a missed one makes the browse "✓ Added" state
disagree with the actual plan.

**Suggested fix:** `const hasPick = (child, clubId) => child.picks.some((p) => p.id === clubId);`

## 6. Child-by-id lookup duplicated 3× — cleanup

**Where:** `assets/app.js` — `state.children.find((c) => c.id ===
el.dataset.child)` in the `add-for` handler (~275), the `#children-list`
click handler (~303), and the `#children-list` change handler (~324).

**Cost:** three independent copies of the same lookup; any change to child
identity or dataset attribute naming must be applied in all three.

**Suggested fix:** `const findChild = (id) => state.children.find((c) => c.id === id);`

---

## Refuted / dropped during verification

- **"`sessionsLabel` has an unreachable branch"** — refuted: both joins are
  reachable from the browse view (gymnastics-y2 hits `" + "`, ballet/football
  hit `" and/or "`).
- **"`days.length > 1` in `pickControls` is dead code"** — refuted: harmless
  future-proofing; no observable effect with current data.
- **`flashChild` overlapping timers** — dropped: `classList.remove` on a
  detached/re-rendered node is a no-op; negligible.
- **`pickedByNames` scans all children per card** — dropped: <1 ms at this
  scale (23 clubs, a few children).
- **`total_` variable naming in `childCard`** — dropped: pure style.

## Suggested order of work

1. Findings **1 + 2** share one fix: club-aware validation in
   `normalizePick` (pass `CLUB_BY_ID` into `loadState` instead of just the
   ID set). Add tests: stale day pruned + reordered, stale option nulled.
2. Finding **3**: focus restore after `renderKids()` in the change handler.
3. Finding **4**: decide product behavior first.
4. Findings **5 + 6**: ride along with whichever change touches those lines.
