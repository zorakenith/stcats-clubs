import { CLUBS, GLOBAL_INFO } from "./clubs.js";
import {
  DAY_ORDER, defaultFilters, filterClubs, sortClubs,
  findClashes, costSummary, pickCost, effectiveSessions, termNote, newPick,
  loadState, saveState, emptyState, STORAGE_KEY,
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
const hasPick = (child, clubId) => child.picks.some((p) => p.id === clubId);
const findChild = (id) => state.children.find((c) => c.id === id);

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
function toast(msg, action) {
  const host = $("#toasts");
  const el = document.createElement("div");
  el.className = "toast";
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
  setTimeout(() => el.remove(), 7000);
}

// Two-step destructive buttons: first tap arms, second tap (within 4s) fires.
function armOrFire(btn, armedLabel, fire) {
  if (btn.dataset.armed) {
    fire();
    return;
  }
  btn.dataset.armed = "1";
  btn.dataset.restore = btn.textContent;
  btn.textContent = armedLabel;
  btn.classList.add("armed");
  setTimeout(() => {
    if (!document.contains(btn) || !btn.dataset.armed) return;
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.restore;
    btn.classList.remove("armed");
  }, 4000);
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
  const eligible = state.children.filter((ch) => club.years.includes(ch.year));
  const candidates = eligible.filter((ch) => !hasPick(ch, club.id));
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

function addPick(child, club) {
  child.picks.push(newPick(club.id));
  chooserFor = null;
  persist();
  renderBrowse();
  renderKids();
  toast(`Added ${club.name} for ${child.name}.`, {
    label: "View plan",
    fn: () => {
      showView("kids");
      flashChild(child.id);
    },
  });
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
  const eligible = state.children.filter((ch) => club.years.includes(ch.year));
  if (eligible.length === 0) {
    toast(`${club.name} is for Year ${club.years.join(" & ")} only — none of your children match.`);
    return;
  }
  const candidates = eligible.filter((ch) => !hasPick(ch, clubId));
  if (candidates.length === 0) {
    toast("Already in the plan — manage picks on the My children tab.");
    return;
  }
  if (candidates.length === 1) {
    addPick(candidates[0], club);
    return;
  }
  chooserFor = clubId;
  renderBrowse();
}

// ---------- view switching ----------
function showView(which) {
  const browse = which === "browse";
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
      chooserFor = null;
      renderBrowse();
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
    renderBrowse();
  });

  $("#children-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const child = findChild(btn.dataset.child);
    if (!child) return;
    if (btn.dataset.act === "remove-child") {
      armOrFire(btn, "tap again to remove", () => {
        state.children = state.children.filter((c) => c.id !== child.id);
        persist();
        renderKids();
        renderBrowse();
        toast(`Removed ${child.name} and their picks.`);
      });
    } else if (btn.dataset.act === "unpick") {
      child.picks = child.picks.filter((p) => p.id !== btn.dataset.id);
      persist();
      renderKids();
      renderBrowse();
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
    persist();
    renderKids();
    document.querySelector(
      `select[data-act="${act}"][data-child="${childId}"][data-id="${clubId}"]`
    )?.focus();
  });

  $("#clear-data").addEventListener("click", (e) => {
    armOrFire(e.target, "tap again to delete everything", () => {
      storage.removeItem(STORAGE_KEY);
      state = emptyState();
      renderKids();
      renderBrowse();
      toast("All local data deleted.");
    });
  });
}

// ---------- footer ----------
function renderFooter() {
  const d = GLOBAL_INFO.signupDates;
  $("#close-date").textContent = d.close;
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
function weeklyStrip(picked, clashes) {
  const definiteIds = new Set(
    clashes.filter((x) => !x.possible).flatMap((x) => [x.a.id, x.b.id]));
  const possibleIds = new Set(
    clashes.filter((x) => x.possible).flatMap((x) => [x.a.id, x.b.id]));
  const fixed = picked.filter((e) => e.club.sessionRule !== "flexible");
  const flex = picked.filter((e) => e.club.sessionRule === "flexible");
  const flexPlaced = flex.filter((e) => e.pick.days.length);
  const flexUnplaced = flex.filter((e) => !e.pick.days.length);
  const cols = DAY_ORDER.map((day) => {
    const slots = fixed
      .flatMap(({ club, pick }) =>
        effectiveSessions(club, pick).filter((s) => s.day === day).map((s) => ({ c: club, s })))
      .sort((a, b) => a.s.start.localeCompare(b.s.start))
      .map(({ c, s }) => {
        const cls = definiteIds.has(c.id)
          ? "slot clash"
          : possibleIds.has(c.id) ? "slot maybe" : "slot";
        return `<div class="${cls}" title="${esc(c.name)} ${s.start}–${s.end}">
          ${esc(s.start)} ${esc(c.name)}</div>`;
      })
      .join("");
    // flexible clubs with a chosen day go AFTER the fixed slots, no time shown
    const flexSlots = flexPlaced
      .filter((e) => e.pick.days[0] === day)
      .map((e) => `<div class="slot flex" title="${esc(e.club.name)} — time arranged individually">${esc(e.club.name)}</div>`)
      .join("");
    return `<div class="day"><h4>${day}</h4>${slots}${flexSlots}</div>`;
  }).join("");
  const flexNote = flexUnplaced.length
    ? `<p class="flex-note">Flexible day (arrange directly, then pick the day above): ${flexUnplaced.map((e) => esc(e.club.name)).join(", ")}</p>`
    : "";
  const grid = fixed.length + flexPlaced.length ? `<div class="week">${cols}</div>` : "";
  return `${grid}${flexNote}`;
}

function pickCostLabel(club, pick) {
  const { amount, exact, medianUsed } = pickCost(club, pick);
  const eur = `€${amount.toLocaleString("en")}`;
  if (medianUsed) return `~${eur} <small>(median)</small>`;
  if (!exact) return `from ${eur}`;
  return amount === 0 ? "Free" : `${eur}/yr`;
}

function pickControls(child, club, pick) {
  const sel = (act, label, optionsHtml) =>
    `<select data-act="${act}" data-child="${child.id}" data-id="${club.id}"
      aria-label="${esc(label)} for ${esc(club.name)}">${optionsHtml}</select>`;
  const ctrls = [];
  if (club.sessionRule === "flexible") {
    const opts = DAY_ORDER.map((d) =>
      `<option value="${d}"${pick.days[0] === d ? " selected" : ""}>${d}</option>`).join("");
    ctrls.push(sel("set-days", "Arranged day", `<option value="">📅 which day? (once arranged)</option>${opts}`));
  } else if (club.sessionRule === "choose") {
    const days = club.sessions.map((s) => s.day);
    const choices = days.map((d) => ({
      v: d,
      l: club.cost.perDay ? `${d} only — €${club.cost.from}` : `${d} only`,
    }));
    // multi-day combos only make sense for per-day-priced clubs; flat-price
    // choose clubs (robotics) are one-session-only by the booklet's rules
    if (club.cost.perDay && days.length > 1) {
      choices.push({ v: days.join(","), l: `${days.join(" + ")} — €${club.cost.from * days.length}` });
    }
    const cur = pick.days.join(",");
    const opts = choices.map((c) =>
      `<option value="${c.v}"${cur === c.v ? " selected" : ""}>${esc(c.l)}</option>`).join("");
    ctrls.push(sel("set-days", "Day choice", `<option value="">📅 which day(s)?</option>${opts}`));
  }
  if (club.cost.options) {
    const opts = club.cost.options.map((o) =>
      `<option value="${o.key}"${pick.option === o.key ? " selected" : ""}>${esc(o.label)} — €${o.amount.toLocaleString("en")}</option>`).join("");
    ctrls.push(sel("set-option", "Price option", `<option value="">💶 which price option?</option>${opts}`));
  }
  return ctrls.join("");
}

function childCard(child) {
  const picked = child.picks
    .map((pick) => ({ club: CLUB_BY_ID[pick.id], pick }))
    .filter((e) => e.club);
  const clashes = findClashes(picked);
  const { total, approx, medianClubs } = costSummary(picked);

  const rows = picked.map(({ club, pick }) => {
    const tn = termNote(club);
    const controls = pickControls(child, club, pick);
    return `
    <div class="pick-row">
      <span>${esc(club.name)}${club.variant ? ` (${esc(club.variant)})` : ""}${
        tn ? ` <span class="term-flag">⏳ ${esc(tn)}</span>` : ""}</span>
      <span class="when">${esc(sessionsLabel(club, pick))}</span>
      <span class="cost">${pickCostLabel(club, pick)}</span>
      <button class="unpick" data-act="unpick" data-child="${child.id}" data-id="${club.id}">remove</button>
    </div>
    ${controls ? `<div class="pick-controls">${controls}</div>` : ""}`;
  }).join("");

  const clashBanners = clashes.map((x) => `
    <div class="clash-banner${x.possible ? " possible" : ""}">
      ${x.possible ? "⚠ Possible clash" : "⚠ Clash"} on <strong>${x.day}</strong>:
      ${esc(x.a.name)} and ${esc(x.b.name)}${x.possible ? " — depends which day you choose" : ""}.
    </div>`).join("");

  const totalNotes = [];
  if (medianClubs.length) {
    totalNotes.push(`~ median price used for ${medianClubs.map(esc).join(" & ")} — pick a price option to firm it up`);
  }
  if (picked.some(({ club, pick }) =>
      club.sessionRule === "choose" && club.cost.perDay && !pick.days.length)) {
    totalNotes.push("some picks are priced per chosen day — pick day(s) to fix the price");
  }
  const total_ = picked.length
    ? `<p class="total">Total: ${approx ? "≈ " : ""}€${total.toLocaleString("en")}/year${
        totalNotes.length ? ` <small>(${totalNotes.join("; ")})</small>` : ""}</p>`
    : `<p class="empty-note">No picks yet — add clubs from the Browse tab.</p>`;

  return `
    <div class="child-card" data-child-card="${child.id}">
      <h3>${esc(child.name)} · Year ${child.year}
        <button class="remove" data-act="remove-child" data-child="${child.id}">remove child</button>
      </h3>
      ${rows}${clashBanners}${total_}
      ${picked.length ? weeklyStrip(picked, clashes) : ""}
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
