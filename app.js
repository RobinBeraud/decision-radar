const STORAGE_KEY = "decision-radar:v1";

const MODES = [
  { key: "explore", label: "🔎 Exploration" },
  { key: "arbitrate", label: "⚖️ Arbitrage" },
  { key: "execute", label: "🚀 Exécution" },
  { key: "unclear", label: "❓ Flou stratégique" }
];

const $ = (sel, root = document) => root.querySelector(sel);

function uid() {
  // suffisant pour un petit outil local
  return Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}

function nowISO() {
  return new Date().toISOString();
}

function formatWhen(iso) {
  const d = new Date(iso);
  // format simple fr
  return d.toLocaleString("fr-FR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function modeLabel(key) {
  return MODES.find(m => m.key === key)?.label ?? key;
}

function defaultState() {
  return {
    session: {
      title: "Decision Radar",
      createdAt: nowISO()
    },
    topics: []
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed?.session || !Array.isArray(parsed?.topics)) return defaultState();
    return parsed;
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function computeStats(topics) {
  const total = topics.length || 1;
  const counts = Object.fromEntries(MODES.map(m => [m.key, 0]));
  for (const t of topics) counts[t.mode] = (counts[t.mode] ?? 0) + 1;

  const dist = MODES.map(m => ({
    key: m.key,
    label: m.label,
    count: counts[m.key] ?? 0,
    pct: Math.round(((counts[m.key] ?? 0) / total) * 100)
  }));

  const dominant = dist.reduce((a, b) => (b.count > a.count ? b : a), dist[0]);
  return { dist, dominant: dominant?.label ?? "—" };
}

// ---- State ----
let state = loadState();

// ---- Elements ----
const topicForm = $("#topicForm");
const titleInput = $("#titleInput");
const modeSelect = $("#modeSelect");
const ownerInput = $("#ownerInput");
const notesInput = $("#notesInput");

const topicsList = $("#topicsList");
const topicTemplate = $("#topicTemplate");

const dominantPill = $("#dominantPill");
const metaExplore = $("#metaExplore");
const metaArbitrate = $("#metaArbitrate");
const metaExecute = $("#metaExecute");
const metaUnclear = $("#metaUnclear");
const bars = $("#bars");

const searchInput = $("#searchInput");
const filterSelect = $("#filterSelect");

const exportBtn = $("#exportBtn");
const importInput = $("#importInput");
const newSessionBtn = $("#newSessionBtn");
const clearBtn = $("#clearBtn");
const seedBtn = $("#seedBtn");

// ---- Rendering ----
function getVisibleTopics() {
  const q = (searchInput.value || "").trim().toLowerCase();
  const f = filterSelect.value;

  return state.topics.filter(t => {
    const matchesFilter = f === "all" ? true : t.mode === f;
    const matchesSearch =
      !q ||
      t.title.toLowerCase().includes(q) ||
      (t.owner || "").toLowerCase().includes(q) ||
      (t.notes || "").toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });
}

function renderRadar() {
  const { dist, dominant } = computeStats(getVisibleTopics());

  dominantPill.textContent = `Mode dominant : ${dominant}`;

  const c = Object.fromEntries(dist.map(x => [x.key, x.count]));
  metaExplore.textContent = `${c.explore ?? 0}`;
  metaArbitrate.textContent = `${c.arbitrate ?? 0}`;
  metaExecute.textContent = `${c.execute ?? 0}`;
  metaUnclear.textContent = `${c.unclear ?? 0}`;

  bars.innerHTML = "";
  for (const row of dist) {
    const el = document.createElement("div");
    el.className = "bar";
    el.innerHTML = `
      <div class="bar-label">${row.label}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${row.pct}%"></div></div>
      <div class="bar-pct">${row.pct}%</div>
    `;
    bars.appendChild(el);
  }
}

function renderTopics() {
  topicsList.innerHTML = "";

  const visible = getVisibleTopics().slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.style.padding = "10px 2px";
    empty.textContent = "Aucun sujet. Ajoute-en un pour démarrer.";
    topicsList.appendChild(empty);
    return;
  }

  for (const t of visible) {
    const node = topicTemplate.content.cloneNode(true);
    const li = node.querySelector("li.topic");

    const titleEl = $(".topic-title", li);
    const badgeEl = $(".badge", li);
    const whenEl = $(".when", li);
    const ownerEl = $(".owner", li);
    const notesEl = $(".topic-notes", li);

    const modeQuick = $(".modeQuick", li);
    const editBtn = $(".editBtn", li);
    const deleteBtn = $(".deleteBtn", li);
    const dialog = $(".editDialog", li);

    titleEl.textContent = t.title;
    badgeEl.textContent = modeLabel(t.mode);
    whenEl.textContent = formatWhen(t.createdAt);
    ownerEl.textContent = t.owner ? `Owner: ${t.owner}` : "Owner: —";
    notesEl.textContent = t.notes ? t.notes : "";

    modeQuick.value = t.mode;

    // Quick mode change
    modeQuick.addEventListener("change", () => {
      updateTopic(t.id, { mode: modeQuick.value });
    });

    // Delete
    deleteBtn.addEventListener("click", () => {
      if (!confirm("Supprimer ce sujet ?")) return;
      state.topics = state.topics.filter(x => x.id !== t.id);
      saveState();
      renderAll();
    });

    // Edit dialog wiring
    const editTitle = $(".editTitle", dialog);
    const editMode = $(".editMode", dialog);
    const editOwner = $(".editOwner", dialog);
    const editNotes = $(".editNotes", dialog);
    const saveBtn = $(".saveBtn", dialog);

    editBtn.addEventListener("click", () => {
      editTitle.value = t.title;
      editMode.value = t.mode;
      editOwner.value = t.owner || "";
      editNotes.value = t.notes || "";
      dialog.showModal();
    });

    saveBtn.addEventListener("click", (e) => {
      // dialog form has method="dialog"; we update before close
      if (!editTitle.value.trim()) {
        e.preventDefault();
        editTitle.focus();
        return;
      }
      updateTopic(t.id, {
        title: editTitle.value.trim(),
        mode: editMode.value,
        owner: editOwner.value.trim(),
        notes: editNotes.value.trim()
      });
    });

    topicsList.appendChild(node);
  }
}

function renderAll() {
  renderRadar();
  renderTopics();
}

// ---- Mutations ----
function addTopic({ title, mode, owner, notes }) {
  state.topics.push({
    id: uid(),
    title,
    mode,
    owner: owner || "",
    notes: notes || "",
    createdAt: nowISO()
  });
  saveState();
  renderAll();
}

function updateTopic(id, patch) {
  const idx = state.topics.findIndex(t => t.id === id);
  if (idx === -1) return;
  state.topics[idx] = { ...state.topics[idx], ...patch };
  saveState();
  renderAll();
}

// ---- Export / Import ----
function exportJSON() {
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `decision-radar-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed?.session || !Array.isArray(parsed?.topics)) {
        alert("JSON invalide : structure attendue { session, topics[] }");
        return;
      }
      // Basic sanitize
      parsed.topics = parsed.topics
        .filter(t => t?.id && t?.title && t?.mode && t?.createdAt)
        .map(t => ({
          id: String(t.id),
          title: String(t.title).slice(0, 120),
          mode: MODES.some(m => m.key === t.mode) ? t.mode : "unclear",
          owner: String(t.owner || "").slice(0, 60),
          notes: String(t.notes || "").slice(0, 600),
          createdAt: String(t.createdAt)
        }));

      state = parsed;
      saveState();
      renderAll();
    } catch {
      alert("Impossible de lire ce fichier JSON.");
    }
  };
  reader.readAsText(file);
}

// ---- Events ----
topicForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;

  addTopic({
    title,
    mode: modeSelect.value,
    owner: ownerInput.value.trim(),
    notes: notesInput.value.trim()
  });

  topicForm.reset();
  modeSelect.value = "explore";
  titleInput.focus();
});

searchInput.addEventListener("input", renderAll);
filterSelect.addEventListener("change", renderAll);

exportBtn.addEventListener("click", exportJSON);

importInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  importJSON(file);
  importInput.value = "";
});

newSessionBtn.addEventListener("click", () => {
  if (!confirm("Nouvelle session : vider la liste actuelle ?")) return;
  state = defaultState();
  saveState();
  renderAll();
});

clearBtn.addEventListener("click", () => {
  if (!confirm("Tout effacer ? (irréversible)")) return;
  state.topics = [];
  saveState();
  renderAll();
});

seedBtn.addEventListener("click", () => {
  addTopic({
    title: "Roadmap Q2 : on explore ou on décide ?",
    mode: "explore",
    owner: "PO",
    notes: "On manque d’inputs (capacity / contraintes légales). Définir la question de décision."
  });
});

// ---- Init ----
renderAll();
titleInput.focus();