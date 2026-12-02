// Create Supabase client using public key from js/config.js
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Global state
let currentUser = null;
let currentProfile = null;
let currentLang = localStorage.getItem("cssd_lang") || "en";

const LANGUAGES = {
  en: window.LANG_EN || {},
  ta: window.LANG_TA || {},
  hi: window.LANG_HI || {}
};

// Translate helper
function t(key) {
  return (LANGUAGES[currentLang] && LANGUAGES[currentLang][key]) || (LANGUAGES.en[key]) || key;
}

// Escape HTML to safely display user-entered text
function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Apply selected language to UI
function applyLanguage(lang) {
  currentLang = LANGUAGES[lang] ? lang : "en";
  localStorage.setItem("cssd_lang", currentLang);

  document.getElementById("loginLangSelect").value = currentLang;
  document.getElementById("appLangSelect").value = currentLang;

  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    el.textContent = t(key);
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    const key = el.getAttribute("data-i18n-placeholder");
    el.placeholder = t(key);
  });
}

// Switch active section and load section data
function showSection(sectionId) {
  document.querySelectorAll(".app-section").forEach(sec => sec.classList.add("d-none"));
  const target = document.getElementById(sectionId);
  if (target) target.classList.remove("d-none");

  document.querySelectorAll("[data-section]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-section") === sectionId);
  });

  if (sectionId === "adminSection" && currentProfile && currentProfile.role === "admin") {
    loadAdminMasterData();
  }
}

document.querySelectorAll("[data-section]").forEach(btn => {
  btn.addEventListener("click", () => showSection(btn.getAttribute("data-section")));
});

// Save language preference to profile
async function handleLanguageChange(newLang) {
  applyLanguage(newLang);
  if (currentUser) {
    await db.from("profiles").update({ language: newLang }).eq("id", currentUser.id);
  }
}
document.getElementById("loginLangSelect").addEventListener("change", e => handleLanguageChange(e.target.value));
document.getElementById("appLangSelect").addEventListener("change", e => handleLanguageChange(e.target.value));

function showLoggedOut() {
  currentUser = null;
  currentProfile = null;
  document.getElementById("loginBox").classList.remove("d-none");
  document.getElementById("appShell").classList.add("d-none");
}

async function showLoggedIn(user) {
  currentUser = user;
  const { data, error } = await db
    .from("profiles")
    .select("full_name, role, language")
    .eq("id", user.id)
    .single();

  if (error) {
    const loginError = document.getElementById("loginError");
    loginError.textContent = "Logged in, but could not read profile: " + error.message;
    loginError.classList.remove("d-none");
    return;
  }

  currentProfile = data;
  document.getElementById("userName").textContent = data.full_name || user.email;
  document.getElementById("userRole").textContent = data.role === "admin" ? t("role_admin") : t("role_staff");

  document.querySelectorAll(".admin-only").forEach(el => {
    el.classList.toggle("d-none", data.role !== "admin");
  });

  if (data.language && LANGUAGES[data.language]) {
    applyLanguage(data.language);
  }

  document.getElementById("loginBox").classList.add("d-none");
  document.getElementById("appShell").classList.remove("d-none");
  showSection("dashboardSection");
}

// Global Barcode Lookup
document.getElementById("globalBarcodeBtn").addEventListener("click", async () => {
  const code = document.getElementById("globalBarcodeInput").value.trim();
  const box = document.getElementById("globalBarcodeResult");
  if (!code) return;

  box.classList.remove("d-none");
  box.innerHTML = `<div class="text-muted small">Searching "${esc(code)}"...</div>`;

  const [setRes, instRes] = await Promise.all([
    db.from("instrument_sets").select("id, barcode, set_name, current_stage, priority").eq("barcode", code).maybeSingle(),
    db.from("instruments").select("id, barcode, name, status, use_count").eq("barcode", code).maybeSingle()
  ]);

  if (setRes.data) {
    const s = setRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0">
      <strong>Set Found:</strong> ${esc(s.set_name)} (${esc(s.barcode)}) — Stage: <span class="badge bg-primary">${esc(s.current_stage)}</span> | Priority: <span class="badge bg-warning text-dark">${esc(s.priority)}</span>
    </div>`;
  } else if (instRes.data) {
    const i = instRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0">
      <strong>Instrument Found:</strong> ${esc(i.name)} (${esc(i.barcode)}) — Status: <span class="badge bg-info text-dark">${esc(i.status)}</span> | Uses: <strong>${i.use_count}</strong>
    </div>`;
  } else {
    box.innerHTML = `<div class="alert alert-warning py-2 mb-0">No set or instrument found with barcode <strong>${esc(code)}</strong>.</div>`;
  }
});

// =====================================================================
// STEP 3: ADMIN MASTER SETTINGS LOGIC
// =====================================================================

function showAdminAlert(msg, type = "success") {
  const el = document.getElementById("adminAlert");
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.classList.remove("d-none");
  setTimeout(() => el.classList.add("d-none"), 4000);
}

async function loadAdminMasterData() {
  await Promise.all([loadInstrumentTypes(), loadChecklists(), loadShifts()]);
}

// --- A. Instrument Types & Lifespan Limits ---
async function loadInstrumentTypes() {
  const tbody = document.getElementById("instTypesTableBody");
  const { data, error } = await db.from("instrument_types").select("*").order("name");
  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No instrument types added yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = data.map(row => `
    <tr>
      <td class="fw-semibold">${esc(row.name)}</td>
      <td>${esc(row.category || "-")}</td>
      <td>${row.max_use_limit !== null ? row.max_use_limit : "<span class='text-muted'>Not set</span>"}</td>
      <td>${row.warning_threshold !== null ? row.warning_threshold : "<span class='text-muted'>Not set</span>"}</td>
      <td class="text-end">
        <button class="btn btn-sm btn-outline-primary me-1" onclick='editInstrumentType(${JSON.stringify(row)})'>Edit</button>
        <button class="btn btn-sm btn-outline-danger" onclick="deleteInstrumentType(${row.id})">Delete</button>
      </td>
    </tr>
  `).join("");
}

window.editInstrumentType = function(row) {
  document.getElementById("editTypeId").value = row.id;
  document.getElementById("typeName").value = row.name;
  document.getElementById("typeCategory").value = row.category || "";
  document.getElementById("typeMaxUse").value = row.max_use_limit ?? "";
  document.getElementById("typeWarnAt").value = row.warning_threshold ?? "";
  document.getElementById("cancelTypeBtn").classList.remove("d-none");
};

function resetTypeForm() {
  document.getElementById("editTypeId").value = "";
  document.getElementById("typeName").value = "";
  document.getElementById("typeCategory").value = "";
  document.getElementById("typeMaxUse").value = "";
  document.getElementById("typeWarnAt").value = "";
  document.getElementById("cancelTypeBtn").classList.add("d-none");
}

document.getElementById("cancelTypeBtn").addEventListener("click", resetTypeForm);

document.getElementById("saveTypeBtn").addEventListener("click", async () => {
  const id = document.getElementById("editTypeId").value;
  const name = document.getElementById("typeName").value.trim();
  const category = document.getElementById("typeCategory").value.trim() || null;
  const maxRaw = document.getElementById("typeMaxUse").value;
  const warnRaw = document.getElementById("typeWarnAt").value;

  if (!name) return showAdminAlert("Instrument Type Name is required.", "warning");

  const payload = {
    name,
    category,
    max_use_limit: maxRaw ? parseInt(maxRaw, 10) : null,
    warning_threshold: warnRaw ? parseInt(warnRaw, 10) : null
  };

  const { error } = id
    ? await db.from("instrument_types").update(payload).eq("id", id)
    : await db.from("instrument_types").insert(payload);

  if (error) return showAdminAlert(error.message, "danger");
  showAdminAlert(id ? "Instrument type updated." : "Instrument type added.");
  resetTypeForm();
  loadInstrumentTypes();
});

window.deleteInstrumentType = async function(id) {
  if (!confirm("Delete this instrument type?")) return;
  const { error } = await db.from("instrument_types").delete().eq("id", id);
  if (error) return showAdminAlert(error.message, "danger");
  showAdminAlert("Instrument type deleted.");
  loadInstrumentTypes();
};

// --- B. Inspection Checklists ---
async function loadChecklists() {
  const tbody = document.getElementById("checklistsTableBody");
  const { data, error } = await db
    .from("checklist_templates")
    .select("*")
    .order("stage_name")
    .order("sort_order");

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No checklist items added yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = data.map(row => `
    <tr>
      <td><span class="badge bg-info text-dark text-uppercase">${esc(row.stage_name)}</span></td>
      <td>${row.sort_order}</td>
      <td class="fw-semibold">${esc(row.item_label)}</td>
      <td>
        <span class="badge ${row.is_active ? "bg-success" : "bg-secondary"}">
          ${row.is_active ? "Active" : "Disabled"}
        </span>
      </td>
      <td class="text-end">
        <button class="btn btn-sm btn-outline-secondary me-1" onclick="toggleChecklistItem(${row.id}, ${!row.is_active})">
          ${row.is_active ? "Disable" : "Enable"}
        </button>
        <button class="btn btn-sm btn-outline-danger" onclick="deleteChecklistItem(${row.id})">Delete</button>
      </td>
    </tr>
  `).join("");
}

document.getElementById("addChecklistBtn").addEventListener("click", async () => {
  const stage_name = document.getElementById("chkStage").value;
  const item_label = document.getElementById("chkLabel").value.trim();
  const sort_order = parseInt(document.getElementById("chkOrder").value, 10) || 1;

  if (!item_label) return showAdminAlert("Checklist criteria text is required.", "warning");

  const { error } = await db.from("checklist_templates").insert({
    stage_name,
    item_label,
    sort_order,
    is_active: true
  });

  if (error) return showAdminAlert(error.message, "danger");
  document.getElementById("chkLabel").value = "";
  showAdminAlert("Checklist item added.");
  loadChecklists();
});

window.toggleChecklistItem = async function(id, nextState) {
  const { error } = await db.from("checklist_templates").update({ is_active: nextState }).eq("id", id);
  if (error) return showAdminAlert(error.message, "danger");
  loadChecklists();
};

window.deleteChecklistItem = async function(id) {
  if (!confirm("Delete this checklist item?")) return;
  const { error } = await db.from("checklist_templates").delete().eq("id", id);
  if (error) return showAdminAlert(error.message, "danger");
  showAdminAlert("Checklist item deleted.");
  loadChecklists();
};

// --- C. Staff Shifts ---
async function loadShifts() {
  const tbody = document.getElementById("shiftsTableBody");
  const { data, error } = await db.from("shifts").select("*").order("start_time");
  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No shifts configured yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = data.map(row => `
    <tr>
      <td class="fw-semibold">${esc(row.name)}</td>
      <td>${esc(row.start_time)}</td>
      <td>${esc(row.end_time)}</td>
      <td>
        <span class="badge ${row.is_active ? "bg-success" : "bg-secondary"}">
          ${row.is_active ? "Active" : "Inactive"}
        </span>
      </td>
      <td class="text-end">
        <button class="btn btn-sm btn-outline-primary me-1" onclick='editShift(${JSON.stringify(row)})'>Edit</button>
        <button class="btn btn-sm btn-outline-secondary me-1" onclick="toggleShift(${row.id}, ${!row.is_active})">
          ${row.is_active ? "Disable" : "Enable"}
        </button>
        <button class="btn btn-sm btn-outline-danger" onclick="deleteShift(${row.id})">Delete</button>
      </td>
    </tr>
  `).join("");
}

window.editShift = function(row) {
  document.getElementById("editShiftId").value = row.id;
  document.getElementById("shiftName").value = row.name;
  document.getElementById("shiftStart").value = row.start_time;
  document.getElementById("shiftEnd").value = row.end_time;
  document.getElementById("cancelShiftBtn").classList.remove("d-none");
};

function resetShiftForm() {
  document.getElementById("editShiftId").value = "";
  document.getElementById("shiftName").value = "";
  document.getElementById("shiftStart").value = "";
  document.getElementById("shiftEnd").value = "";
  document.getElementById("cancelShiftBtn").classList.add("d-none");
}

document.getElementById("cancelShiftBtn").addEventListener("click", resetShiftForm);

document.getElementById("saveShiftBtn").addEventListener("click", async () => {
  const id = document.getElementById("editShiftId").value;
  const name = document.getElementById("shiftName").value.trim();
  const start_time = document.getElementById("shiftStart").value;
  const end_time = document.getElementById("shiftEnd").value;

  if (!name || !start_time || !end_time) {
    return showAdminAlert("Shift name, start time, and end time are required.", "warning");
  }

  const payload = { name, start_time, end_time };
  const { error } = id
    ? await db.from("shifts").update(payload).eq("id", id)
    : await db.from("shifts").insert({ ...payload, is_active: true });

  if (error) return showAdminAlert(error.message, "danger");
  showAdminAlert(id ? "Shift updated." : "Shift added.");
  resetShiftForm();
  loadShifts();
});

window.toggleShift = async function(id, nextState) {
  const { error } = await db.from("shifts").update({ is_active: nextState }).eq("id", id);
  if (error) return showAdminAlert(error.message, "danger");
  loadShifts();
};

window.deleteShift = async function(id) {
  if (!confirm("Delete this shift?")) return;
  const { error } = await db.from("shifts").delete().eq("id", id);
  if (error) return showAdminAlert(error.message, "danger");
  showAdminAlert("Shift deleted.");
  loadShifts();
};

// =====================================================================
// AUTHENTICATION & STARTUP
// =====================================================================

document.getElementById("loginBtn").addEventListener("click", async () => {
  const loginError = document.getElementById("loginError");
  loginError.classList.add("d-none");
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    loginError.textContent = error.message;
    loginError.classList.remove("d-none");
    return;
  }
  showLoggedIn(data.user);
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  await db.auth.signOut();
  showLoggedOut();
});

async function start() {
  applyLanguage(currentLang);
  const { data } = await db.auth.getSession();
  if (data.session) {
    showLoggedIn(data.session.user);
  } else {
    showLoggedOut();
  }
}
start();