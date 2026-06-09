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
