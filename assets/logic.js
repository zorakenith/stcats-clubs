// Pure logic — no DOM, no direct localStorage. Tested by test/logic.test.mjs.

export const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// A pick is { id, days, option }:
// - days: chosen weekday(s) — the arranged day for "flexible" clubs, or the
//   chosen subset of session days for "choose" clubs. Empty = not decided yet.
// - option: key of a cost.options entry, or null if not decided yet.
export const newPick = (id) => ({ id, days: [], option: null });

export function toMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function sessionsOverlap(a, b) {
  if (a.day !== b.day) return false;
  return toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);
}

// Sessions the child would actually attend: for "choose" clubs with decided
// days only those days' sessions, otherwise every listed session.
export function effectiveSessions(club, pick) {
  if (club.sessionRule === "choose" && pick.days.length) {
    return club.sessions.filter((s) => pick.days.includes(s.day));
  }
  return club.sessions;
}

// Sessions a pick occupies for clash purposes. Flexible clubs project their
// arranged day(s) with the club's flexTime (start/end null when the time is
// arranged individually too); an unplaced flexible club projects nothing.
export function projectedSessions(club, pick) {
  if (club.sessionRule !== "flexible") return effectiveSessions(club, pick);
  return pick.days.length
    ? pick.days.map((d) => ({
        day: d,
        start: club.flexTime?.start ?? null,
        end: club.flexTime?.end ?? null,
      }))
    : [];
}

// A pair's day choice is "undecided" only for choose clubs without picked
// days (unplaced flexible clubs project no sessions, so they never collide).
const daysUndecided = (a, b, pa, pb) =>
  (a.sessionRule === "choose" && !pa.days.length) ||
  (b.sessionRule === "choose" && !pb.days.length);

// null when two projected sessions cannot collide; otherwise a severity:
// "definite" only for two timed overlapping sessions with no undecided day
// choice in play, else "possible" with a reason ("undecided" | "unknown-time").
function sessionCollision(sa, sb, undecided) {
  if (sa.day !== sb.day) return null;
  const timed = sa.start != null && sb.start != null;
  if (timed && !sessionsOverlap(sa, sb)) return null;
  if (timed && !undecided) return { severity: "definite", reason: null };
  return { severity: "possible", reason: undecided ? "undecided" : "unknown-time" };
}

// Returns only the FIRST colliding day for a pair; not exhaustive.
// Result: { day, severity, reason, possible } — possible kept for back-compat
// (severity !== "definite"); null when the pair cannot collide.
export function clubClash(a, b, pa, pb) {
  const undecided = daysUndecided(a, b, pa, pb);
  for (const sa of projectedSessions(a, pa)) {
    for (const sb of projectedSessions(b, pb)) {
      const hit = sessionCollision(sa, sb, undecided);
      if (hit) {
        return { day: sa.day, ...hit, possible: hit.severity !== "definite" };
      }
    }
  }
  return null;
}

export function findClashes(picked) {
  // picked: [{ club, pick }]
  const out = [];
  for (let i = 0; i < picked.length; i++) {
    for (let j = i + 1; j < picked.length; j++) {
      const hit = clubClash(picked[i].club, picked[j].club, picked[i].pick, picked[j].pick);
      if (hit) out.push({ a: picked[i].club, b: picked[j].club, ...hit });
    }
  }
  return out;
}

// Per-session clash marks for the weekly strip. picked: [{ club, pick }].
// Returns a Map keyed `${club.id}|${day}` → "definite" | "possible", marking
// only the specific days whose projected sessions collide with another pick's
// (definite wins over possible per key).
export function sessionClashMap(picked) {
  const map = new Map();
  const mark = (key, severity) => {
    if (severity === "definite" || !map.has(key)) map.set(key, severity);
  };
  for (let i = 0; i < picked.length; i++) {
    for (let j = i + 1; j < picked.length; j++) {
      const { club: a, pick: pa } = picked[i];
      const { club: b, pick: pb } = picked[j];
      const undecided = daysUndecided(a, b, pa, pb);
      for (const sa of projectedSessions(a, pa)) {
        for (const sb of projectedSessions(b, pb)) {
          const hit = sessionCollision(sa, sb, undecided);
          if (hit) {
            mark(`${a.id}|${sa.day}`, hit.severity);
            mark(`${b.id}|${sb.day}`, hit.severity);
          }
        }
      }
    }
  }
  return map;
}

// Annual cost of one pick — always the honest FLOOR, never an estimate.
// exact:false means the real price still depends on a choice not yet made;
// reason says which: "options-undecided" (floor = cheapest option),
// "days-undecided" (floor = one day's per-day price), "range" (cost.to set
// without options — final price depends on arrangement).
export function pickCost(club, pick) {
  const opts = club.cost.options;
  if (opts && opts.length) {
    const chosen = opts.find((o) => o.key === pick.option);
    if (chosen) return { amount: chosen.amount, exact: true, reason: null };
    return {
      amount: Math.min(...opts.map((o) => o.amount)),
      exact: false,
      reason: "options-undecided",
    };
  }
  if (club.cost.perDay && club.sessionRule === "choose") {
    if (pick.days.length) {
      return { amount: club.cost.from * pick.days.length, exact: true, reason: null };
    }
    return { amount: club.cost.from, exact: false, reason: "days-undecided" };
  }
  if (club.cost.to != null) {
    return { amount: club.cost.from, exact: false, reason: "range" };
  }
  return { amount: club.cost.from, exact: true, reason: null };
}

export function costSummary(picked) {
  // picked: [{ club, pick }] → { total, floor, reasons }
  // floor: any pick is inexact, so total is a minimum. reasons: deduped
  // pickCost reasons present, in pick order.
  let total = 0;
  const reasons = [];
  for (const { club, pick } of picked) {
    const { amount, reason } = pickCost(club, pick);
    total += amount;
    if (reason && !reasons.includes(reason)) reasons.push(reason);
  }
  return { total, floor: reasons.length > 0, reasons };
}

const TERM_LABELS = [["autumn", "Autumn"], ["spring", "Spring"], ["summer", "Summer"]];

// "" when a club runs all three terms, otherwise e.g. "Autumn & Summer only".
// If club.endsEarly is set (e.g. "May"), appends or returns an "Ends in May" note.
export function termNote(club) {
  const runs = TERM_LABELS.filter(([k]) => club.terms[k]).map(([, label]) => label);
  const allTerms = runs.length === TERM_LABELS.length;
  const base = allTerms ? "" : `${runs.join(" & ")} only`;
  if (club.endsEarly) {
    return base ? `${base}, ends in ${club.endsEarly}` : `Ends in ${club.endsEarly}`;
  }
  return base;
}

export function defaultFilters() {
  return { years: ["1", "2"], pillars: [], terms: [], freeOnly: false, query: "" };
}

export function filterClubs(clubs, f) {
  const q = f.query.trim().toLowerCase();
  return clubs.filter((c) => {
    if (f.years.length && !c.years.some((y) => f.years.includes(y))) return false;
    if (f.pillars.length && !f.pillars.includes(c.pillar)) return false;
    if (f.terms.length && !f.terms.some((t) => c.terms[t])) return false;
    if (f.freeOnly && !c.free) return false;
    if (q && !c.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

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

export const STORAGE_KEY = "stcats-clubs-v2";
// Read-only fallback for pre-v2 visitors. Never deleted or overwritten on
// migration so a rollback to the old deploy still finds its data.
export const LEGACY_STORAGE_KEY = "stcats-clubs-v1";

export function emptyState() {
  return { version: 2, children: [] };
}

// Version 1 stored picks as bare club-id strings; version 2 as pick objects.
// clubById: plain object of id → club record (must have sessionRule, sessions, cost).
function normalizePick(raw, clubById) {
  const p = typeof raw === "string" ? { id: raw } : raw;
  if (!p || typeof p !== "object" || typeof p.id !== "string") return null;
  const club = clubById[p.id];
  if (!club) return null;

  let days;
  if (club.sessionRule === "all") {
    // days are meaningless for "all" clubs — always force to empty
    days = [];
  } else if (club.sessionRule === "choose") {
    // keep only days that are actual session days, then re-order to session
    // order, then cap at the club's chooseMax (first N in session order)
    const sessionDays = club.sessions.map((s) => s.day);
    const validSet = new Set(Array.isArray(p.days) ? p.days : []);
    days = sessionDays.filter((d) => validSet.has(d));
    if (club.chooseMax && days.length > club.chooseMax) {
      days = days.slice(0, club.chooseMax);
    }
  } else {
    // flexible: keep only days the club may actually be placed on (deduped)
    const allowed = club.flexDays ?? DAY_ORDER;
    days = Array.isArray(p.days)
      ? [...new Set(p.days.filter((d) => allowed.includes(d)))]
      : [];
  }

  // An option only means something when the club has a cost.options list,
  // and then only if the key is still in it.
  let option = typeof p.option === "string" ? p.option : null;
  if (option !== null) {
    const opts = club.cost.options;
    if (!opts || !opts.some((o) => o.key === option)) option = null;
  }

  return { id: p.id, days, option };
}

// clubById: plain object (id → club record) — replaces the former validClubIds Set.
export function loadState(storage, clubById) {
  let raw;
  try {
    const json =
      storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_STORAGE_KEY);
    raw = JSON.parse(json ?? "null");
  } catch {
    return emptyState();
  }
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.children)) return emptyState();
  const children = raw.children
    .filter(
      (ch) =>
        ch && typeof ch.id === "string" && typeof ch.name === "string" &&
        ["1", "2"].includes(ch.year) && Array.isArray(ch.picks)
    )
    .map((ch) => {
      const seen = new Set();
      const picks = [];
      for (const rawPick of ch.picks) {
        const p = normalizePick(rawPick, clubById);
        if (p && !seen.has(p.id)) {
          seen.add(p.id);
          picks.push(p);
        }
      }
      return { id: ch.id, name: ch.name, year: ch.year, picks };
    });
  return { version: 2, children };
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false; // private mode / quota — app keeps working in-memory
  }
}
