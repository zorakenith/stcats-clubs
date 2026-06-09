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
