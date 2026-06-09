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

export function costSummary(picks) {
  let from = 0;
  let approx = false;
  for (const c of picks) {
    from += c.cost.from;
    if (c.cost.perDay || c.cost.to != null || c.sessionRule === "choose") approx = true;
  }
  return { from, approx };
}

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
