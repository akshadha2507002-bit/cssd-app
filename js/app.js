// Create Supabase client safely using public key from js/config.js
let db = null;
const connStatus = document.getElementById("connStatus");
const loginErrorBox = document.getElementById("loginError");

function showLoginMsg(msg, isError = true) {
  if (!loginErrorBox) return;
  loginErrorBox.className = isError ? "alert alert-danger" : "alert alert-success";
  loginErrorBox.textContent = msg;
  loginErrorBox.classList.remove("d-none");
}

try {
  if (!window.supabase) {
    throw new Error("Supabase library did not load from CDN. Check internet connection.");
  }
  if (typeof SUPABASE_URL === "undefined" || typeof SUPABASE_KEY === "undefined") {
    throw new Error("js/config.js did not load. Verify js/config.js is committed in GitHub.");
  }
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  if (connStatus) {
    connStatus.innerHTML = '<span class="text-success fw-semibold"><i class="bi bi-check-circle-fill me-1"></i>Connected to CSSD Server</span>';
  }
} catch (err) {
  if (connStatus) {
    connStatus.innerHTML = `<span class="text-danger fw-semibold"><i class="bi bi-exclamation-triangle-fill me-1"></i>${err.message}</span>`;
  }
  showLoginMsg(err.message, true);
}

// Global state
let currentUser = null;
let currentProfile = null;
let currentLang = localStorage.getItem("cssd_lang") || "en";
let cachedInstruments = [];

const LANGUAGES = {
  en: window.LANG_EN || {},
  ta: window.LANG_TA || {},
  hi: window.LANG_HI || {}
};

function t(key) {
  return (LANGUAGES[currentLang] && LANGUAGES[currentLang][key]) || (LANGUAGES.en && LANGUAGES.en[key]) || key;
}

function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyLanguage(lang) {
  currentLang = LANGUAGES[lang] ? lang : "en";
  localStorage.setItem("cssd_lang", currentLang);

  const loginSel = document.getElementById("loginLangSelect");
  const appSel = document.getElementById("appLangSelect");
  if (loginSel) loginSel.value = currentLang;
  if (appSel) appSel.value = currentLang;

  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    const val = t(key);
    if (val !== key) el.textContent = val;
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    const key = el.getAttribute("data-i18n-placeholder");
    const val = t(key);
    if (val !== key) el.placeholder = val;
  });
}

function showSection(sectionId) {
  document.querySelectorAll(".app-section").forEach(sec => sec.classList.add("d-none"));
  const target = document.getElementById(sectionId);
  if (target) target.classList.remove("d-none");

  document.querySelectorAll("[data-section]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-section") === sectionId);
  });

  if (sectionId === "adminSection" && currentProfile && currentProfile.role === "admin") {
    loadAdminMasterData();
  } else if (sectionId === "instrumentsSection") {
    loadInstrumentsModule();
  }
}

document.querySelectorAll("[data-section]").forEach(btn => {
  btn.addEventListener("click", () => showSection(btn.getAttribute("data-section")));
});

async function handleLanguageChange(newLang) {
  applyLanguage(newLang);
  if (currentUser && db) {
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
  let profile = { full_name: user.email, role: "admin", language: currentLang };

  try {
    const { data, error } = await db
      .from("profiles")
      .select("full_name, role, language")
      .eq("id", user.id)
      .maybeSingle();

    if (!error && data) {
      profile = data;
    }
  } catch (err) {
    console.warn("Profile fallback used:", err);
  }

  currentProfile = profile;
  document.getElementById("userName").textContent = profile.full_name || user.email;
  document.getElementById("userRole").textContent = profile.role === "admin" ? t("role_admin") : t("role_staff");

  document.querySelectorAll(".admin-only").forEach(el => {
    el.classList.toggle("d-none", profile.role !== "admin");
  });

  if (profile.language && LANGUAGES[profile.language]) {
    applyLanguage(profile.language);
  }

  document.getElementById("loginBox").classList.add("d-none");
  document.getElementById("appShell").classList.remove("d-none");
  showSection("dashboardSection");
}

async function handleLogin() {
  if (loginErrorBox) loginErrorBox.classList.add("d-none");
  const loginBtn = document.getElementById("loginBtn");

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email || !password) {
    return showLoginMsg("Please enter both email and password.");
  }
  if (!db) {
    return showLoginMsg("Database connection missing. Check js/config.js.");
  }

  loginBtn.disabled = true;
  loginBtn.textContent = "Logging in...";

  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      showLoginMsg(error.message);
      return;
    }
    if (data && data.user) {
      await showLoggedIn(data.user);
    }
  } catch (err) {
    showLoginMsg("Login error: " + err.message);
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = t("login_btn");
  }
}

document.getElementById("loginBtn").addEventListener("click", handleLogin);
document.getElementById("password").addEventListener("keydown", e => {
  if (e.key === "Enter") handleLogin();
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  if (db) await db.auth.signOut();
  showLoggedOut();
});

// Global Barcode Lookup
document.getElementById("globalBarcodeBtn").addEventListener("click", async () => {
  const code = document.getElementById("globalBarcodeInput").value.trim();
  const box = document.getElementById("globalBarcodeResult");
  if (!code || !db) return;

  box.classList.remove("d-none");
  box.innerHTML = `<div class="text-muted small">Searching "${esc(code)}"...</div>`;

  const [setRes, instRes] = await Promise.all([
    db.from("instrument_sets").select("id, barcode, set_name, current_stage, priority").eq("barcode", code).maybeSingle(),
    db.from("instruments").select("id, barcode, name, status, use_count, max_use_override").eq("barcode", code).maybeSingle()
  ]);

  if (setRes.data) {
    const s = setRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0">
      <strong>Set Found:</strong> ${esc(s.set_name)} (${esc(s.barcode)}) — Stage: <span class="badge bg-primary">${esc(s.current_stage)}</span> | Priority: <span class="badge bg-warning text-dark">${esc(s.priority)}</span>
    </div>`;
  } else if (instRes.data) {
    const i = instRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0 d-flex justify-content-between align-items-center">
      <span><strong>Instrument Found:</strong> ${esc(i.name)} (${esc(i.barcode)}) — Status: <span class="badge bg-info text-dark">${esc(i.status)}</span> | Uses: <strong>${i.use_count}</strong></span>
      <button type="button" class="btn btn-sm btn-primary" onclick="showSection('instrumentsSection')">Open Instruments</button>
    </div>`;
  } else {
    box.innerHTML = `<div class="alert alert-warning py-2 mb-0">No set or instrument found with barcode <strong>${esc(code)}</strong>.</div>`;
  }
});

// =====================================================================
// STEP 4: INDIVIDUAL INSTRUMENTS & LIFESPAN MANAGEMENT
// =====================================================================

function showInstAlert(msg, type = "success") {
  const el = document.getElementById("instAlert");
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.classList.remove("d-none");
  setTimeout(() => el.classList.add("d-none"), 4000);
}

window.generateInstBarcode = function() {
  const stamp = Date.now().toString().slice(-6);
  document.getElementById("instBarcode").value = `INST-${stamp}`;
};

window.loadInstrumentsModule = async function() {
  await Promise.all([populateInstrumentDropdowns(), fetchAllInstruments()]);
};

async function populateInstrumentDropdowns() {
  const typeSel = document.getElementById("instTypeSelect");
  const setSel = document.getElementById("instSetSelect");
  if (!typeSel || !setSel) return;

  const [typesRes, setsRes] = await Promise.all([
    db.from("instrument_types").select("id, name, max_use_limit, warning_threshold").order("name"),
    db.from("instrument_sets").select("id, barcode, set_name").order("set_name")
  ]);

  if (typesRes.data) {
    typeSel.innerHTML = '<option value="">-- Select Type --</option>' +
      typesRes.data.map(tp => `<option value="${tp.id}">${esc(tp.name)} ${tp.max_use_limit ? `(Max: ${tp.max_use_limit})` : ""}</option>`).join("");
  }
  if (setsRes.data) {
    setSel.innerHTML = '<option value="">-- Loose / Unassigned --</option>' +
      setsRes.data.map(st => `<option value="${st.id}">${esc(st.set_name)} (${esc(st.barcode)})</option>`).join("");
  }
}

async function fetchAllInstruments() {
  const tbody = document.getElementById("instrumentsTableBody");
  if (!tbody) return;

  const { data, error } = await db
    .from("instruments")
    .select("*, instrument_types(name, max_use_limit, warning_threshold), instrument_sets(set_name, barcode)")
    .order("created_at", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  cachedInstruments = data || [];
  renderInstrumentsTable();
}

window.renderInstrumentsTable = function() {
  const tbody = document.getElementById("instrumentsTableBody");
  const countBadge = document.getElementById("instTotalCount");
  if (!tbody) return;

  const search = (document.getElementById("instSearchInput")?.value || "").trim().toLowerCase();
  const statusFilter = document.getElementById("instFilterStatus")?.value || "all";

  const filtered = cachedInstruments.filter(item => {
    const maxLimit = item.max_use_override ?? item.instrument_types?.max_use_limit ?? null;
    const warnAt = item.instrument_types?.warning_threshold ?? (maxLimit ? Math.floor(maxLimit * 0.8) : null);
    const isNearOrOver = maxLimit !== null && (item.use_count >= maxLimit || (warnAt !== null && item.use_count >= warnAt));

    if (statusFilter === "near_limit" && !isNearOrOver) return false;
    if (statusFilter !== "all" && statusFilter !== "near_limit" && item.status !== statusFilter) return false;

    if (search) {
      const hay = `${item.barcode} ${item.name} ${item.instrument_types?.name || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (countBadge) countBadge.textContent = `${filtered.length} items`;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No matching instruments found.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(item => {
    const maxLimit = item.max_use_override ?? item.instrument_types?.max_use_limit ?? null;
    const warnAt = item.instrument_types?.warning_threshold ?? (maxLimit ? Math.floor(maxLimit * 0.8) : null);

    let lifeBadge = `<span class="badge bg-success">${item.use_count} uses</span>`;
    let progressHtml = "";

    if (maxLimit !== null && maxLimit > 0) {
      const pct = Math.min(100, Math.round((item.use_count / maxLimit) * 100));
      let barColor = "bg-success";
      let labelText = `${item.use_count} / ${maxLimit}`;

      if (item.use_count >= maxLimit) {
        barColor = "bg-danger";
        labelText += " (LIMIT REACHED)";
      } else if (warnAt !== null && item.use_count >= warnAt) {
        barColor = "bg-warning text-dark";
        labelText += " (Near Limit)";
      }

      lifeBadge = `<span class="badge ${barColor} mb-1">${labelText}</span>`;
      progressHtml = `<div class="progress" style="height:6px;max-width:160px;">
        <div class="progress-bar ${barColor.split(" ")[0]}" style="width:${pct}%"></div>
      </div>`;
    }

    const statusColors = {
      active: "bg-success",
      in_use: "bg-primary",
      maintenance: "bg-warning text-dark",
      retired: "bg-danger"
    };
    const stBadge = `<span class="badge ${statusColors[item.status] || "bg-secondary"} text-uppercase">${esc(item.status)}</span>`;

    return `
      <tr>
        <td class="fw-bold text-primary">${esc(item.barcode)}</td>
        <td>
          <div class="fw-semibold">${esc(item.name)}</div>
          <div class="small text-muted">
            Type: ${esc(item.instrument_types?.name || "Unassigned")}
            ${item.instrument_sets ? ` • Set: <strong>${esc(item.instrument_sets.set_name)}</strong>` : ""}
          </div>
        </td>
        <td>${lifeBadge}${progressHtml}</td>
        <td>${stBadge}</td>
        <td class="text-end">
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn btn-outline-success" onclick="incrementInstrumentUse('${item.id}', ${item.use_count})" ${item.status === "retired" ? "disabled" : ""}>+1 Use</button>
            <button type="button" class="btn btn-outline-warning" onclick="setInstrumentStatus('${item.id}', 'maintenance')" ${item.status === "retired" ? "disabled" : ""}>Service</button>
            <button type="button" class="btn btn-outline-primary" onclick="setInstrumentStatus('${item.id}', 'active')" ${item.status === "active" ? "disabled" : ""}>Ready</button>
            <button type="button" class="btn btn-outline-danger" onclick="setInstrumentStatus('${item.id}', 'retired')" ${item.status === "retired" ? "disabled" : ""}>Retire</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
};

const addInstBtn = document.getElementById("addInstBtn");
if (addInstBtn) {
  addInstBtn.addEventListener("click", async () => {
    const barcode = document.getElementById("instBarcode").value.trim();
    const name = document.getElementById("instName").value.trim();
    const type_id = document.getElementById("instTypeSelect").value || null;
    const set_id = document.getElementById("instSetSelect").value || null;
    const use_count = parseInt(document.getElementById("instUseCount").value, 10) || 0;
    const maxRaw = document.getElementById("instMaxOverride").value;
    const status = document.getElementById("instStatus").value;

    if (!barcode || !name) {
      return showInstAlert("Instrument Barcode and Name are required.", "warning");
    }

    const { error } = await db.from("instruments").insert({
      barcode,
      name,
      type_id: type_id ? parseInt(type_id, 10) : null,
      set_id: set_id || null,
      use_count,
      max_use_override: maxRaw ? parseInt(maxRaw, 10) : null,
      status
    });

    if (error) return showInstAlert(error.message, "danger");

    document.getElementById("instBarcode").value = "";
    document.getElementById("instName").value = "";
    document.getElementById("instUseCount").value = "0";
    document.getElementById("instMaxOverride").value = "";
    showInstAlert("Instrument registered successfully.");
    fetchAllInstruments();
  });
}

window.incrementInstrumentUse = async function(id, currentUses) {
  const { error } = await db
    .from("instruments")
    .update({ use_count: currentUses + 1 })
    .eq("id", id);

  if (error) return showInstAlert(error.message, "danger");
  showInstAlert("Usage count incremented (+1).");
  fetchAllInstruments();
};

window.setInstrumentStatus = async function(id, newStatus) {
  if (newStatus === "retired" && !confirm("Mark this instrument as Retired / Condemned? This flags it out of clinical rotation.")) {
    return;
  }
  const updates = { status: newStatus };
  if (newStatus === "active") {
    updates.last_serviced_at = new Date().toISOString();
  }
  const { error } = await db.from("instruments").update(updates).eq("id", id);
  if (error) return showInstAlert(error.message, "danger");
  showInstAlert(`Instrument status updated to ${newStatus.toUpperCase()}.`);
  fetchAllInstruments();
};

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
        <button type="button" class="btn btn-sm btn-outline-primary me-1" onclick='editInstrumentType(${JSON.stringify(row)})'>Edit</button>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="deleteInstrumentType(${row.id})">Delete</button>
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
        <button type="button" class="btn btn-sm btn-outline-secondary me-1" onclick="toggleChecklistItem(${row.id}, ${!row.is_active})">
          ${row.is_active ? "Disable" : "Enable"}
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="deleteChecklistItem(${row.id})">Delete</button>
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
        <button type="button" class="btn btn-sm btn-outline-primary me-1" onclick='editShift(${JSON.stringify(row)})'>Edit</button>
        <button type="button" class="btn btn-sm btn-outline-secondary me-1" onclick="toggleShift(${row.id}, ${!row.is_active})">
          ${row.is_active ? "Disable" : "Enable"}
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="deleteShift(${row.id})">Delete</button>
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

// Startup
async function start() {
  applyLanguage(currentLang);
  if (!db) return;
  const { data } = await db.auth.getSession();
  if (data && data.session) {
    await showLoggedIn(data.session.user);
  } else {
    showLoggedOut();
  }
}
start();