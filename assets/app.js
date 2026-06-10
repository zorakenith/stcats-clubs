import { CLUBS, GLOBAL_INFO } from "./clubs.js";
import {
  DAY_ORDER, defaultFilters, filterClubs, sortClubs,
  findClashes, sessionClashMap, costSummary, pickCost, effectiveSessions,
  termNote, newPick,
  loadState, saveState, emptyState, STORAGE_KEY, LEGACY_STORAGE_KEY,
} from "./logic.js";

// ---------- state ----------
const CLUB_BY_ID = Object.fromEntries(CLUBS.map((c) => [c.id, c]));
let storagePersistent = true;
function safeStorage() {
  try {
    const s = window.localStorage;
    s.getItem(STORAGE_KEY); // access can throw under strict privacy settings
    return s;
  } catch {
    storagePersistent = false;
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
  }
}
const storage = safeStorage();
let state = loadState(storage, CLUB_BY_ID);
let filters = defaultFilters();
let sortKey = "name";
const expanded = new Set(); // club ids with open details
let chooserFor = null; // club id with the "add for which child?" row open

function persist() {
  const ok = saveState(storage, state) && storagePersistent;
  document.getElementById("storage-warning").hidden = ok;
}

// ---------- tiny helpers ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const eur = (n) => `€${n.toLocaleString("en")}`;
const hasPick = (child, clubId) => child.picks.some((p) => p.id === clubId);
const findChild = (id) => state.children.find((c) => c.id === id);
const pickedEntries = (child) =>
  child.picks.map((pick) => ({ club: CLUB_BY_ID[pick.id], pick })).filter((e) => e.club);

// Children eligible for a club, and the subset that hasn't picked it yet.
function candidatesFor(club) {
  const eligible = state.children.filter((ch) => club.years.includes(ch.year));
  return { eligible, candidates: eligible.filter((ch) => !hasPick(ch, club.id)) };
}

// One <select> body: a placeholder plus esc()-ed value/label option rows.
function optionsHtml(placeholder, choices, current) {
  const opts = choices.map((c) =>
    `<option value="${esc(c.value)}"${current === c.value ? " selected" : ""}>${esc(c.label)}</option>`)
    .join("");
  return `<option value="">${esc(placeholder)}</option>${opts}`;
}

// Browse re-rendering is deferred while the Browse view is hidden; the flag
// is consumed by showView("browse").
let browseDirty = false;
function refreshBrowse() {
  if ($("#view-browse").hidden) {
    browseDirty = true;
  } else {
    renderBrowse();
    browseDirty = false;
  }
}

// Every state mutation funnels through here: persist + re-render both views.
function commit() {
  persist();
  renderKids();
  refreshBrowse();
}

function sessionsLabel(club, pick) {
  if (club.sessionRule === "flexible") {
    return pick && pick.days.length
      ? `${pick.days[0]} — time arranged individually`
      : "Day arranged individually";
  }
  const sessions = effectiveSessions(club, pick ?? newPick(club.id));
  const parts = sessions.map((s) => `${s.day} ${s.start}–${s.end}`);
  const undecided = club.sessionRule === "choose" && !(pick && pick.days.length);
  return undecided ? parts.join(" and/or ") : parts.join(" + ");
}

const SIGNUP_LABEL = {
  schoolsbuddy: "SchoolsBuddy (8–21 June)",
  "music-form": "⚠ NOT SchoolsBuddy — email Mr Evans (patrick.evans@stcatherines.gr)",
  "tennis-form": "⚠ NOT SchoolsBuddy — separate Tennis application form",
  "tell-teacher": "No sign-up — child tells their class teacher in September",
};

// ---------- toasts (no native alert/confirm/prompt anywhere) ----------
// opts.warn → warning style; opts.sticky → no auto-dismiss (manual ✕ or the
// action button only).
function toast(msg, action, opts = {}) {
  const host = $("#toasts");
  const el = document.createElement("div");
  el.className = opts.warn ? "toast warn" : "toast";
  el.innerHTML = `
    <span>${esc(msg)}</span>
    ${action ? `<button class="t-action">${esc(action.label)}</button>` : ""}
    <button class="t-close" aria-label="Dismiss">✕</button>`;
  el.querySelector(".t-close").addEventListener("click", () => el.remove());
  if (action) {
    el.querySelector(".t-action").addEventListener("click", () => {
      el.remove();
      action.fn();
    });
  }
  host.append(el);
  if (!opts.sticky) setTimeout(() => el.remove(), 7000);
}

// Two-step destructive buttons: first tap arms, second tap fires — unless it
// lands within 600ms of arming (accidental double-click → no-op, stays
// armed). Auto-disarms after ~5s, restoring the original label/class.
function armOrFire(btn, armedLabel, fire) {
  if (btn.dataset.armed) {
    if (Date.now() - Number(btn.dataset.armedAt) < 600) return;
    fire();
    return;
  }
  btn.dataset.armed = "1";
  btn.dataset.armedAt = String(Date.now());
  btn.dataset.restore = btn.textContent;
  btn.textContent = armedLabel;
  btn.classList.add("armed");
  setTimeout(() => {
    if (!document.contains(btn) || !btn.dataset.armed) return;
    delete btn.dataset.armed;
    delete btn.dataset.armedAt;
    btn.textContent = btn.dataset.restore;
    btn.classList.remove("armed");
  }, 5000);
}

// ---------- browse view ----------
function pickedByNames(clubId) {
  return state.children
    .filter((ch) => hasPick(ch, clubId))
    .map((ch) => ch.name);
}

function clubCard(club) {
  const open = expanded.has(club.id);
  const years = club.years.map((y) => `Y${y}`).join(" · ");
  const tNote = termNote(club);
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

  const inPlanOf = pickedByNames(club.id);
  const { eligible, candidates } = candidatesFor(club);
  const allAdded = inPlanOf.length > 0 && eligible.length > 0 && candidates.length === 0;
  const addBtn = allAdded
    ? `<span class="added-done">✓ Added</span>`
    : `<button class="add" data-act="add" data-id="${club.id}">★ Add to…</button>`;
  const addedNote = inPlanOf.length
    ? `<div class="added-note">✓ In plan: ${inPlanOf.map(esc).join(", ")}</div>`
    : "";
  const chooser = chooserFor !== club.id ? "" : `
    <div class="chooser">Add for:
      ${candidates.map((ch) =>
        `<button data-act="add-for" data-id="${club.id}" data-child="${ch.id}">${esc(ch.name)}</button>`).join("")}
      <button class="cancel" data-act="chooser-cancel" aria-label="Cancel">✕</button>
    </div>`;

  return `
    <article class="club-card${inPlanOf.length ? " picked" : ""}" data-id="${club.id}">
      <h3>${esc(club.name)}${club.variant ? ` <small>(${esc(club.variant)})</small>` : ""}</h3>
      <div class="meta">
        <span class="pill p-${club.pillar.toLowerCase()}">${club.pillar}</span>
        <span class="yr-badge">${years}</span>
        <span>${esc(sessionsLabel(club))}</span>
        <span><strong>${esc(club.cost.display)}</strong></span>
        ${tNote ? `<span class="term-flag">⏳ ${esc(tNote)}</span>` : ""}
      </div>
      ${addedNote}
      <div class="card-actions">
        ${addBtn}
        <button data-act="details" data-id="${club.id}" aria-expanded="${open}">${open ? "▾ Hide" : "▸ Details"}</button>
      </div>
      ${chooser}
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

// Wording for a clash the just-added club is involved in (toast is esc()-ed).
function addClashMsg(child, club, other, hit) {
  const added = `Added ${club.name} for ${child.name}`;
  if (hit.severity === "definite") {
    return `${added} — ⚠ clashes with ${other.name} on ${hit.day}.`;
  }
  if (hit.reason === "unknown-time") {
    const flex = club.sessionRule === "flexible" ? club : other;
    return `${added} — ⚠ same day (${hit.day}) as ${other.name} — ${flex.name}'s time is arranged individually, check it doesn't overlap.`;
  }
  const choose = [club, other].find(
    (c) => c.sessionRule === "choose") ?? club;
  return `${added} — ⚠ possible clash with ${other.name} on ${hit.day} — ${choose.name}'s day isn't chosen yet.`;
}

function addPick(child, club) {
  child.picks.push(newPick(club.id));
  chooserFor = null;
  commit();
  const viewPlan = {
    label: "View plan",
    fn: () => {
      showView("kids");
      flashChild(child.id);
    },
  };
  const hit = findClashes(pickedEntries(child)).find(
    (x) => x.a.id === club.id || x.b.id === club.id);
  if (hit) {
    const other = hit.a.id === club.id ? hit.b : hit.a;
    toast(addClashMsg(child, club, other, hit), viewPlan, { warn: true, sticky: true });
  } else {
    toast(`Added ${club.name} for ${child.name}.`, viewPlan);
  }
}

// Re-render just the affected browse card(s) when the child chooser opens or
// closes, instead of rebuilding the whole list.
function setChooser(clubId, focusSel) {
  const affected = new Set([chooserFor, clubId].filter(Boolean));
  chooserFor = clubId;
  for (const id of affected) {
    const el = document.querySelector(`article[data-id="${id}"]`);
    if (el) el.outerHTML = clubCard(CLUB_BY_ID[id]);
  }
  if (focusSel) document.querySelector(focusSel)?.focus();
}

function handleAdd(clubId) {
  const club = CLUB_BY_ID[clubId];
  if (state.children.length === 0) {
    toast("Add a child first, then pick clubs.", {
      label: "My children",
      fn: () => showView("kids"),
    });
    return;
  }
  const { eligible, candidates } = candidatesFor(club);
  if (eligible.length === 0) {
    toast(`${club.name} is for Year ${club.years.join(" & ")} only — none of your children match.`);
    return;
  }
  if (candidates.length === 0) {
    toast("Already in the plan — manage picks on the My children tab.");
    return;
  }
  if (candidates.length === 1) {
    addPick(candidates[0], club);
    return;
  }
  setChooser(clubId, `article[data-id="${clubId}"] .chooser button`);
}

// ---------- view switching ----------
function showView(which) {
  const browse = which === "browse";
  if (browse && browseDirty) {
    renderBrowse();
    browseDirty = false;
  }
  $("#view-browse").hidden = !browse;
  $("#view-kids").hidden = browse;
  $("#tab-browse").classList.toggle("active", browse);
  $("#tab-kids").classList.toggle("active", !browse);
  $("#tab-browse").setAttribute("aria-pressed", browse);
  $("#tab-kids").setAttribute("aria-pressed", !browse);
}

function flashChild(childId) {
  const el = document.querySelector(`.child-card[data-child-card="${childId}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 2500);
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
      const id = btn.dataset.id;
      if (expanded.has(id)) { expanded.delete(id); } else { expanded.add(id); }
      renderBrowse();
      document.querySelector(`[data-id="${id}"] button[data-act="details"]`)?.focus();
    } else if (btn.dataset.act === "add") {
      handleAdd(btn.dataset.id);
    } else if (btn.dataset.act === "add-for") {
      const child = findChild(btn.dataset.child);
      const club = CLUB_BY_ID[btn.dataset.id];
      if (child && club && !hasPick(child, club.id)) addPick(child, club);
    } else if (btn.dataset.act === "chooser-cancel") {
      const id = btn.closest("article[data-id]")?.dataset.id;
      setChooser(null, id ? `article[data-id="${id}"] button[data-act="add"]` : null);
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
    commit();
  });

  $("#children-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const child = findChild(btn.dataset.child);
    if (!child) return;
    if (btn.dataset.act === "remove-child") {
      armOrFire(btn, "tap again to remove", () => {
        state.children = state.children.filter((c) => c.id !== child.id);
        commit();
        toast(`Removed ${child.name} and their picks.`);
      });
    } else if (btn.dataset.act === "unpick") {
      child.picks = child.picks.filter((p) => p.id !== btn.dataset.id);
      commit();
    }
  });

  $("#children-list").addEventListener("change", (e) => {
    const sel = e.target.closest("select[data-act]");
    if (!sel) return;
    const child = findChild(sel.dataset.child);
    const pick = child?.picks.find((p) => p.id === sel.dataset.id);
    if (!pick) return;
    if (sel.dataset.act === "set-days") {
      pick.days = sel.value ? sel.value.split(",") : [];
    } else if (sel.dataset.act === "set-option") {
      pick.option = sel.value || null;
    }
    const { act, child: childId, id: clubId } = sel.dataset;
    commit();
    document.querySelector(
      `select[data-act="${act}"][data-child="${childId}"][data-id="${clubId}"]`
    )?.focus();
  });

  $("#clear-data").addEventListener("click", (e) => {
    armOrFire(e.target, "tap again to delete everything", () => {
      // explicit user wipe: remove the legacy key too, or the old data would
      // silently resurrect through the migration fallback on next load
      storage.removeItem(STORAGE_KEY);
      storage.removeItem(LEGACY_STORAGE_KEY);
      state = emptyState();
      renderKids();
      refreshBrowse();
      toast("All local data deleted.");
    });
  });
}

// ---------- footer ----------
function renderFooter() {
  const d = GLOBAL_INFO.signupDates;
  $("#close-date").textContent = d.close;
  // derived from the live code's storage key, so the stamp can't lie about the running version
  $("#build-tag").textContent = `build ${STORAGE_KEY.replace("stcats-clubs-", "")}`;
  // intentionally unescaped: embeds <strong>; all values are code-controlled GLOBAL_INFO strings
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

// ---------- children view ----------
function weeklyStrip(picked) {
  // per-session clash marks: only the specific colliding days light up
  const marks = sessionClashMap(picked);
  const slotClass = (clubId, day) => {
    const sev = marks.get(`${clubId}|${day}`);
    return sev === "definite" ? "slot clash" : sev === "possible" ? "slot maybe" : "slot";
  };
  const fixed = picked.filter((e) => e.club.sessionRule !== "flexible");
  const flex = picked.filter((e) => e.club.sessionRule === "flexible");
  const flexPlaced = flex.filter((e) => e.pick.days.length);
  const flexUnplaced = flex.filter((e) => !e.pick.days.length);
  const cols = DAY_ORDER.map((day) => {
    const slots = fixed
      .flatMap(({ club, pick }) =>
        effectiveSessions(club, pick).filter((s) => s.day === day).map((s) => ({ c: club, s })))
      .sort((a, b) => a.s.start.localeCompare(b.s.start))
      .map(({ c, s }) =>
        `<div class="${slotClass(c.id, day)}" title="${esc(c.name)} ${s.start}–${s.end}">
          ${esc(s.start)} ${esc(c.name)}</div>`)
      .join("");
    // flexible clubs with a chosen day go AFTER the fixed slots, no time shown
    const flexSlots = flexPlaced
      .filter((e) => e.pick.days[0] === day)
      .map((e) => `<div class="${slotClass(e.club.id, day)} flex" title="${esc(e.club.name)} — time arranged individually">${esc(e.club.name)}</div>`)
      .join("");
    return `<div class="day"><h4>${day}</h4>${slots}${flexSlots}</div>`;
  }).join("");
  const flexNote = flexUnplaced.length
    ? `<p class="flex-note">Flexible day (arrange directly, then pick the day above): ${flexUnplaced.map((e) => esc(e.club.name)).join(", ")}</p>`
    : "";
  const grid = fixed.length + flexPlaced.length ? `<div class="week">${cols}</div>` : "";
  return `${grid}${flexNote}`;
}

function pickCostLabel({ amount, exact }) {
  if (!exact) return `from ${eur(amount)}/yr`;
  return amount === 0 ? "Free" : `${eur(amount)}/yr`;
}

function pickControls(child, club, pick) {
  const sel = (act, label, body) =>
    `<select data-act="${act}" data-child="${child.id}" data-id="${club.id}"
      aria-label="${esc(label)} for ${esc(club.name)}">${body}</select>`;
  const ctrls = [];
  if (club.sessionRule === "flexible") {
    const choices = (club.flexDays ?? DAY_ORDER).map((d) => ({ value: d, label: d }));
    ctrls.push(sel("set-days", "Arranged day",
      optionsHtml("📅 which day? (once arranged)", choices, pick.days[0] ?? "")));
  } else if (club.sessionRule === "choose") {
    const days = club.sessions.map((s) => s.day);
    const choices = days.map((d) => ({
      value: d,
      label: club.cost.perDay ? `${d} only — ${eur(club.cost.from)}` : `${d} only`,
    }));
    // multi-day combos only make sense for per-day-priced clubs; flat-price
    // choose clubs (robotics) are one-session-only by the booklet's rules
    if (club.cost.perDay && days.length > 1) {
      choices.push({
        value: days.join(","),
        label: `${days.join(" + ")} — ${eur(club.cost.from * days.length)}`,
      });
    }
    ctrls.push(sel("set-days", "Day choice",
      optionsHtml("📅 which day(s)?", choices, pick.days.join(","))));
  }
  if (club.cost.options) {
    const choices = club.cost.options.map((o) => ({
      value: o.key,
      label: `${o.label} — ${eur(o.amount)}`,
    }));
    ctrls.push(sel("set-option", "Price option",
      optionsHtml("💶 which price option?", choices, pick.option ?? "")));
  }
  return ctrls.join("");
}

// Honest banner wording per clash kind — never promises a choice will fix it.
function clashBanner(x, pickById) {
  const names = `${esc(x.a.name)} and ${esc(x.b.name)}`;
  if (x.severity === "definite") {
    return `
    <div class="clash-banner">
      ⚠ Clash on <strong>${x.day}</strong>: ${names}.
    </div>`;
  }
  if (x.reason === "unknown-time") {
    const flex = [x.a, x.b].find((c) => c.sessionRule === "flexible") ?? x.b;
    return `
    <div class="clash-banner possible">
      ⚠ Same day (<strong>${x.day}</strong>): ${names} —
      ${esc(flex.name)}'s time is arranged individually, check it doesn't overlap.
    </div>`;
  }
  const choose = [x.a, x.b].find(
    (c) => c.sessionRule === "choose" && !(pickById.get(c.id)?.days.length)) ?? x.a;
  return `
    <div class="clash-banner possible">
      ⚠ Possible clash on <strong>${x.day}</strong>: ${names} —
      ${esc(choose.name)}'s day isn't chosen yet.
    </div>`;
}

const FLOOR_NOTE = {
  "days-undecided": "pick day(s) to fix per-day prices",
  "options-undecided": "choose an option to fix the price",
  range: "final price depends on arrangement",
};

function childCard(child) {
  const picked = pickedEntries(child);
  const pickById = new Map(picked.map((e) => [e.club.id, e.pick]));
  const clashes = findClashes(picked);
  const { total, floor, reasons } = costSummary(picked);

  const rows = picked.map(({ club, pick }) => {
    const tn = termNote(club);
    const controls = pickControls(child, club, pick);
    const cost = pickCost(club, pick); // computed once per pick per render
    return `
    <div class="pick-row">
      <span>${esc(club.name)}${club.variant ? ` (${esc(club.variant)})` : ""}${
        tn ? ` <span class="term-flag">⏳ ${esc(tn)}</span>` : ""}</span>
      <span class="when">${esc(sessionsLabel(club, pick))}</span>
      <span class="cost">${pickCostLabel(cost)}</span>
      <button class="unpick" data-act="unpick" data-child="${child.id}" data-id="${club.id}">remove</button>
    </div>
    ${controls ? `<div class="pick-controls">${controls}</div>` : ""}`;
  }).join("");

  const clashBanners = clashes.map((x) => clashBanner(x, pickById)).join("");

  const notes = reasons.map((r) => FLOOR_NOTE[r]).filter(Boolean);
  const total_ = picked.length
    ? `<p class="total">Total: ${floor ? "from " : ""}${eur(total)}/year${
        notes.length ? ` <small>(${notes.map(esc).join("; ")})</small>` : ""}</p>`
    : `<p class="empty-note">No picks yet — add clubs from the Browse tab.</p>`;

  return `
    <div class="child-card" data-child-card="${child.id}">
      <h3>${esc(child.name)} · Year ${child.year}
        <button class="remove" data-act="remove-child" data-child="${child.id}">remove child</button>
      </h3>
      ${rows}${clashBanners}${total_}
      ${picked.length ? weeklyStrip(picked) : ""}
    </div>`;
}

function renderKids() {
  $("#kid-count").textContent = state.children.length ? `(${state.children.length})` : "";
  $("#children-list").innerHTML = state.children.length
    ? state.children.map(childCard).join("")
    : `<p class="empty-note">Add a child above, then pick clubs from the Browse tab.<br>Everything stays on this device.</p>`;
}

// ---------- boot ----------
wire();
renderFooter();
renderBrowse();
renderKids();
persist(); // surfaces the storage warning immediately if saving is impossible
