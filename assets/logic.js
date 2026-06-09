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
