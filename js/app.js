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
let cachedSets = [];
let currentWfStageFilter = "all";

const STAGE_FLOW = [
  "receiving",
  "decontamination",
  "inspection",
  "packing",
  "sterilization",
  "storage",
  "issued"
];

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

  if (sectionId === "dashboardSection") {
    loadDashboardModule();
  } else if (sectionId === "adminSection" && currentProfile && currentProfile.role === "admin") {
    loadAdminMasterData();
  } else if (sectionId === "instrumentsSection") {
    loadInstrumentsModule();
  } else if (sectionId === "workflowSection") {
    loadWorkflowModule();
  } else if (sectionId === "sterilizationSection") {
    loadSterilizationModule();
  } else if (sectionId === "staffSection") {
    loadStaffModule();
  } else if (sectionId === "resourcesSection") {
    loadResourcesModule();
  } else if (sectionId === "reportsSection") {
    loadReportsModule();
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
    db.from("instruments").select("id, barcode, name, status, use_count").eq("barcode", code).maybeSingle()
  ]);

  if (setRes.data) {
    const s = setRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0 d-flex justify-content-between align-items-center">
      <span><strong>Set Found:</strong> ${esc(s.set_name)} (${esc(s.barcode)}) — Stage: <span class="badge bg-primary text-uppercase">${esc(s.current_stage)}</span> | Priority: <span class="badge bg-warning text-dark">${esc(s.priority)}</span></span>
      <button type="button" class="btn btn-sm btn-primary" onclick="showSection('workflowSection')">Open Queue</button>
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
// STEP 7: LIVE DASHBOARD, STAFF, RESOURCES & REPORTS
// =====================================================================

window.loadDashboardModule = async function() {
  if (!db) return;
  const [setsRes, instRes, cyclesRes] = await Promise.all([
    db.from("instrument_sets").select("id, barcode, set_name, current_stage, priority, department"),
    db.from("instruments").select("id, barcode, name, use_count, max_use_override, status, instrument_types(max_use_limit, warning_threshold)"),
    db.from("sterilization_cycles").select("id, load_code, machine_name, status, bi_result, ci_result")
  ]);

  const sets = setsRes.data || [];
  const insts = instRes.data || [];
  const cycles = cyclesRes.data || [];

  const inPipeline = sets.filter(s => s.current_stage !== "storage" && s.current_stage !== "issued").length;
  const inStorage = sets.filter(s => s.current_stage === "storage").length;
  const recalled = cycles.filter(c => c.status === "recalled" || c.bi_result === "fail" || c.ci_result === "fail").length;

  const nearLimitInsts = insts.filter(item => {
    if (item.status === "retired") return false;
    const maxLimit = item.max_use_override ?? item.instrument_types?.max_use_limit ?? null;
    const warnAt = item.instrument_types?.warning_threshold ?? (maxLimit ? Math.floor(maxLimit * 0.8) : null);
    return maxLimit !== null && (item.use_count >= maxLimit || (warnAt !== null && item.use_count >= warnAt));
  });

  document.getElementById("kpiPipeline").textContent = inPipeline;
  document.getElementById("kpiReady").textContent = inStorage;
  document.getElementById("kpiNearLimit").textContent = nearLimitInsts.length;
  document.getElementById("kpiRecalled").textContent = recalled;

  const alertsEl = document.getElementById("dashboardAlertsBody");
  const alertRows = [];

  if (recalled > 0) {
    alertRows.push(`<div class="alert alert-danger py-2 mb-2"><strong>Recall Alert:</strong> ${recalled} sterilization load(s) failed indicator verification and require quarantine check.</div>`);
  }
  if (nearLimitInsts.length > 0) {
    alertRows.push(`<div class="alert alert-warning py-2 mb-2"><strong>Lifespan Alert:</strong> ${nearLimitInsts.length} instrument(s) are near or past their maximum-use threshold.</div>`);
  }
  const urgentSets = sets.filter(s => (s.priority === "urgent" || s.priority === "emergency") && s.current_stage !== "issued");
  if (urgentSets.length > 0) {
    alertRows.push(`<div class="alert alert-info py-2 mb-2"><strong>Priority Sets:</strong> ${urgentSets.map(u => `${esc(u.set_name)} (${esc(u.current_stage)})`).join(", ")}</div>`);
  }
  if (!alertRows.length) {
    alertRows.push(`<div class="alert alert-success py-2 mb-0">All CSSD systems normal. No active recalls or overdue instruments.</div>`);
  }
  alertsEl.innerHTML = alertRows.join("");
};

// Staff Attendance
window.loadStaffModule = async function() {
  const shiftSel = document.getElementById("staffShiftSelect");
  const tbody = document.getElementById("staffTableBody");
  if (!shiftSel || !tbody) return;

  const [shiftsRes, attRes] = await Promise.all([
    db.from("shifts").select("name, start_time, end_time").eq("is_active", true).order("start_time"),
    db.from("staff_attendance").select("*").order("clock_in", { ascending: false }).limit(25)
  ]);

  if (shiftsRes.data && shiftsRes.data.length) {
    shiftSel.innerHTML = shiftsRes.data.map(s =>
      `<option value="${esc(s.name)}">${esc(s.name)} (${esc(s.start_time)} - ${esc(s.end_time)})</option>`
    ).join("");
  }

  const rows = attRes.data || [];
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No attendance logs yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(r => `
    <tr>
      <td class="fw-semibold">${esc(r.staff_name)}</td>
      <td>${esc(r.shift_name || "-")}${r.notes ? ` <span class="text-muted small">(${esc(r.notes)})</span>` : ""}</td>
      <td>${new Date(r.clock_in).toLocaleString()}</td>
      <td>${r.clock_out ? new Date(r.clock_out).toLocaleString() : '<span class="badge bg-success">On Duty</span>'}</td>
      <td class="text-end">
        ${!r.clock_out ? `<button type="button" class="btn btn-sm btn-outline-danger" onclick="clockOutStaff(${r.id})">Clock Out</button>` : "-"}
      </td>
    </tr>
  `).join("");
};

const clockInBtn = document.getElementById("clockInBtn");
if (clockInBtn) {
  clockInBtn.addEventListener("click", async () => {
    const shift_name = document.getElementById("staffShiftSelect").value;
    const notes = document.getElementById("staffDutyNote").value.trim() || null;
    const staff_name = (currentProfile && currentProfile.full_name) || (currentUser && currentUser.email) || "Staff";

    const { error } = await db.from("staff_attendance").insert({
      staff_id: currentUser ? currentUser.id : null,
      staff_name,
      shift_name,
      notes
    });

    const el = document.getElementById("staffAlert");
    if (error) {
      el.className = "alert alert-danger";
      el.textContent = error.message;
      el.classList.remove("d-none");
      return;
    }
    document.getElementById("staffDutyNote").value = "";
    el.className = "alert alert-success";
    el.textContent = "Clocked in successfully.";
    el.classList.remove("d-none");
    setTimeout(() => el.classList.add("d-none"), 3500);
    loadStaffModule();
  });
}

window.clockOutStaff = async function(id) {
  await db.from("staff_attendance").update({ clock_out: new Date().toISOString() }).eq("id", id);
  loadStaffModule();
};

// Resources (Machines, Consumables & Incidents)
window.loadResourcesModule = async function() {
  const tbody = document.getElementById("resourcesTableBody");
  if (!tbody) return;

  const { data, error } = await db.from("cssd_resources").select("*").order("created_at", { ascending: false });
  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  if (!data || !data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No equipment, consumable, or incident entries yet.</td></tr>`;
    return;
  }

  const badgeMap = {
    operational: "bg-success",
    low_stock: "bg-warning text-dark",
    out_of_service: "bg-danger"
  };

  tbody.innerHTML = data.map(r => `
    <tr>
      <td><span class="badge bg-primary text-uppercase">${esc(r.resource_type)}</span></td>
      <td class="fw-semibold">${esc(r.title)}</td>
      <td>${esc(r.detail || "-")}</td>
      <td><span class="badge ${badgeMap[r.status] || "bg-secondary"} text-uppercase">${esc(r.status)}</span></td>
      <td class="text-end">
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="deleteResourceRow(${r.id})">Delete</button>
      </td>
    </tr>
  `).join("");
};

const addResourceBtn = document.getElementById("addResourceBtn");
if (addResourceBtn) {
  addResourceBtn.addEventListener("click", async () => {
    const resource_type = document.getElementById("resType").value;
    const title = document.getElementById("resTitle").value.trim();
    const detail = document.getElementById("resDetail").value.trim() || null;
    const status = document.getElementById("resStatus").value;

    const el = document.getElementById("resAlert");
    if (!title) {
      el.className = "alert alert-warning";
      el.textContent = "Title / Item Name is required.";
      el.classList.remove("d-none");
      return;
    }

    const { error } = await db.from("cssd_resources").insert({ resource_type, title, detail, status });
    if (error) {
      el.className = "alert alert-danger";
      el.textContent = error.message;
      el.classList.remove("d-none");
      return;
    }

    document.getElementById("resTitle").value = "";
    document.getElementById("resDetail").value = "";
    el.className = "alert alert-success";
    el.textContent = "Resource / incident entry saved.";
    el.classList.remove("d-none");
    setTimeout(() => el.classList.add("d-none"), 3500);
    loadResourcesModule();
  });
}

window.deleteResourceRow = async function(id) {
  await db.from("cssd_resources").delete().eq("id", id);
  loadResourcesModule();
};

// Reports & CSV Export
window.loadReportsModule = async function() {
  const tbody = document.getElementById("auditReportTableBody");
  if (!tbody) return;
  const { data } = await db.from("set_stage_logs").select("*").order("created_at", { ascending: false }).limit(30);
  if (!data || !data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No stage transition logs recorded yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = data.map(l => `
    <tr>
      <td>${new Date(l.created_at).toLocaleString()}</td>
      <td>${esc(l.set_id)}</td>
      <td>${esc(l.from_stage || "-")}</td>
      <td class="fw-bold text-uppercase">${esc(l.to_stage)}</td>
      <td>${esc(l.notes || "-")}</td>
    </tr>
  `).join("");
};

window.exportCsvReport = async function(type) {
  let rows = [];
  let filename = `cssd_${type}_${new Date().toISOString().slice(0, 10)}.csv`;

  if (type === "instruments") {
    const { data } = await db.from("instruments").select("barcode, name, use_count, max_use_override, status");
    rows = data || [];
  } else if (type === "sets") {
    const { data } = await db.from("instrument_sets").select("barcode, set_name, department, priority, current_stage");
    rows = data || [];
  } else if (type === "cycles") {
    const { data } = await db.from("sterilization_cycles").select("load_code, machine_name, cycle_params, bowie_dick_result, ci_result, bi_result, status, created_at");
    rows = data || [];
  }

  if (!rows.length) {
    return alert("No records available to export yet.");
  }

  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(","),
    ...rows.map(r => headers.map(h => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(","))
  ];
  const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
};

// =====================================================================
// STEP 6: STERILIZATION CYCLES, BI/CI INDICATORS & RECALL MANAGEMENT
// =====================================================================

function showSterilAlert(msg, type = "success") {
  const el = document.getElementById("sterilAlert");
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.classList.remove("d-none");
  setTimeout(() => el.classList.add("d-none"), 4500);
}

window.generateLoadCode = function() {
  const stamp = Date.now().toString().slice(-5);
  document.getElementById("sterilLoadCode").value = `LOAD-${stamp}`;
};

window.loadSterilizationModule = async function() {
  await Promise.all([populateSterilSetsDropdown(), fetchSterilizationCycles()]);
};

async function populateSterilSetsDropdown() {
  const sel = document.getElementById("sterilSetsSelect");
  if (!sel) return;
  const { data } = await db
    .from("instrument_sets")
    .select("id, barcode, set_name, current_stage")
    .in("current_stage", ["packing", "sterilization"])
    .order("set_name");

  if (!data || !data.length) {
    sel.innerHTML = `<option disabled>No sets currently in Packing or Sterilization stage</option>`;
    return;
  }
  sel.innerHTML = data.map(s =>
    `<option value="${s.id}">${esc(s.set_name)} (${esc(s.barcode)}) [${esc(s.current_stage)}]</option>`
  ).join("");
}

async function fetchSterilizationCycles() {
  const tbody = document.getElementById("sterilTableBody");
  if (!tbody) return;

  const { data, error } = await db
    .from("sterilization_cycles")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  if (!data || !data.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No sterilization cycles logged yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(c => {
    const bdBadge = c.bowie_dick_result === "fail" ? "bg-danger" : (c.bowie_dick_result === "pass" ? "bg-success" : "bg-secondary");
    const ciBadge = c.ci_result === "fail" ? "bg-danger" : "bg-success";
    const biBadge = c.bi_result === "fail" ? "bg-danger" : (c.bi_result === "pass" ? "bg-success" : "bg-warning text-dark");

    const isRecalled = c.status === "recalled" || c.bi_result === "fail" || c.ci_result === "fail";
    const isReleased = c.status === "released";

    let statusBadge = `<span class="badge bg-warning text-dark">HOLD / INCUBATING</span>`;
    if (isRecalled) statusBadge = `<span class="badge bg-danger">RECALLED / QUARANTINED</span>`;
    else if (isReleased) statusBadge = `<span class="badge bg-success">RELEASED TO STORAGE</span>`;

    const setLabels = Array.isArray(c.set_names) && c.set_names.length
      ? c.set_names.map(n => esc(n)).join(", ")
      : "No linked sets";

    return `
      <tr class="${isRecalled ? "table-danger" : ""}">
        <td>
          <div class="fw-bold text-primary">${esc(c.load_code)}</div>
          <div class="small text-muted">${esc(c.machine_name)}</div>
        </td>
        <td>
          <div class="small fw-semibold">${esc(c.cycle_params || "Standard cycle")}</div>
          <div class="small text-muted">Sets: ${setLabels}</div>
        </td>
        <td>
          <span class="badge ${bdBadge}">BD: ${esc((c.bowie_dick_result || "na").toUpperCase())}</span>
          <span class="badge ${ciBadge}">CI: ${esc((c.ci_result || "pass").toUpperCase())}</span>
          <span class="badge ${biBadge}">BI: ${esc((c.bi_result || "pending").toUpperCase())}</span>
        </td>
        <td>${statusBadge}</td>
        <td class="text-end">
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn btn-outline-success" onclick="releaseSterilCycle('${c.id}')" ${isReleased || isRecalled ? "disabled" : ""}>
              BI Pass & Release
            </button>
            <button type="button" class="btn btn-outline-danger" onclick="recallSterilCycle('${c.id}')" ${isRecalled ? "disabled" : ""}>
              Recall Load
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

const saveCycleBtn = document.getElementById("saveCycleBtn");
if (saveCycleBtn) {
  saveCycleBtn.addEventListener("click", async () => {
    const load_code = document.getElementById("sterilLoadCode").value.trim();
    const machine_name = document.getElementById("sterilMachine").value.trim();
    const cycle_params = document.getElementById("sterilParams").value.trim() || null;
    const bowie_dick_result = document.getElementById("sterilBowieDick").value;
    const ci_result = document.getElementById("sterilCI").value;
    const bi_result = document.getElementById("sterilBI").value;

    const sel = document.getElementById("sterilSetsSelect");
    const selectedOptions = Array.from(sel.selectedOptions);
    const set_ids = selectedOptions.map(o => o.value);
    const set_names = selectedOptions.map(o => o.textContent);

    if (!load_code || !machine_name) {
      return showSterilAlert("Load Code and Sterilizer / Method are required.", "warning");
    }

    const failed = bowie_dick_result === "fail" || ci_result === "fail" || bi_result === "fail";
    const status = failed ? "recalled" : (bi_result === "pass" ? "released" : "pending");

    const { error } = await db
      .from("sterilization_cycles")
      .insert({
        load_code,
        machine_name,
        cycle_params,
        bowie_dick_result,
        ci_result,
        bi_result,
        set_ids,
        set_names,
        status,
        operator_id: currentUser ? currentUser.id : null
      });

    if (error) return showSterilAlert(error.message, "danger");

    if (set_ids.length) {
      if (status === "released") {
        await db.from("instrument_sets").update({ current_stage: "storage" }).in("id", set_ids);
      } else if (status === "recalled") {
        await db.from("instrument_sets").update({ current_stage: "receiving" }).in("id", set_ids);
      } else {
        await db.from("instrument_sets").update({ current_stage: "sterilization" }).in("id", set_ids);
      }
    }

    document.getElementById("sterilLoadCode").value = "";
    document.getElementById("sterilMachine").value = "";
    document.getElementById("sterilParams").value = "";
    showSterilAlert(
      failed
        ? "ALERT: Indicator failed — load marked RECALLED and sets returned to Receiving!"
        : "Sterilization cycle recorded.",
      failed ? "danger" : "success"
    );
    loadSterilizationModule();
  });
}

window.releaseSterilCycle = async function(cycleId) {
  const { data: cycle, error } = await db
    .from("sterilization_cycles")
    .update({ bi_result: "pass", status: "released" })
    .eq("id", cycleId)
    .select()
    .single();

  if (error) return showSterilAlert(error.message, "danger");

  if (cycle && Array.isArray(cycle.set_ids) && cycle.set_ids.length) {
    await db.from("instrument_sets").update({ current_stage: "storage" }).in("id", cycle.set_ids);
  }

  showSterilAlert("BI confirmed PASS — load released to Sterile Storage!");
  loadSterilizationModule();
};

window.recallSterilCycle = async function(cycleId) {
  if (!confirm("Trigger RECALL on this sterilization load? All linked sets will be quarantined and returned to Receiving.")) {
    return;
  }

  const { data: cycle, error } = await db
    .from("sterilization_cycles")
    .update({ bi_result: "fail", status: "recalled" })
    .eq("id", cycleId)
    .select()
    .single();

  if (error) return showSterilAlert(error.message, "danger");

  if (cycle && Array.isArray(cycle.set_ids) && cycle.set_ids.length) {
    await db.from("instrument_sets").update({ current_stage: "receiving" }).in("id", cycle.set_ids);
  }

  showSterilAlert("RECALL ISSUED: Load quarantined and linked sets returned to Receiving.", "danger");
  loadSterilizationModule();
};

// =====================================================================
// STEP 5: PROCESS QUEUE, STAGE TRANSITIONS & INSPECTION CHECKLISTS
// =====================================================================

function showWfAlert(msg, type = "success") {
  const el = document.getElementById("wfAlert");
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.classList.remove("d-none");
  setTimeout(() => el.classList.add("d-none"), 4000);
}

window.generateSetBarcode = function() {
  const stamp = Date.now().toString().slice(-6);
  document.getElementById("wfSetBarcode").value = `SET-${stamp}`;
};

window.loadWorkflowModule = async function() {
  const tbody = document.getElementById("workflowTableBody");
  if (!tbody) return;

  const { data, error } = await db
    .from("instrument_sets")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-danger">${esc(error.message)}</td></tr>`;
    return;
  }
  cachedSets = data || [];
  renderWorkflowTable();
};

window.setWfStageFilter = function(stage, btnEl) {
  currentWfStageFilter = stage;
  document.querySelectorAll(".wf-stage-filter").forEach(b => {
    b.classList.remove("btn-primary", "active");
    b.classList.add("btn-outline-primary");
  });
  if (btnEl) {
    btnEl.classList.remove("btn-outline-primary");
    btnEl.classList.add("btn-primary", "active");
  }
  renderWorkflowTable();
};

window.renderWorkflowTable = function() {
  const tbody = document.getElementById("workflowTableBody");
  if (!tbody) return;

  const filtered = cachedSets.filter(s => {
    if (currentWfStageFilter === "all") return s.current_stage !== "issued";
    return s.current_stage === currentWfStageFilter;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No sets in this stage.</td></tr>`;
    return;
  }

  const prioColors = {
    normal: "bg-secondary",
    urgent: "bg-warning text-dark",
    emergency: "bg-danger"
  };

  tbody.innerHTML = filtered.map(s => {
    const idx = STAGE_FLOW.indexOf(s.current_stage);
    const nextStage = idx >= 0 && idx < STAGE_FLOW.length - 1 ? STAGE_FLOW[idx + 1] : null;

    let actionHtml = `<button type="button" class="btn btn-sm btn-outline-primary" onclick="openStageVerify('${s.id}', '${esc(s.set_name)}', 'issued', 'receiving')">Return to Receiving</button>`;
    if (nextStage) {
      actionHtml = `<button type="button" class="btn btn-sm btn-cssd-green fw-semibold" onclick="openStageVerify('${s.id}', '${esc(s.set_name)}', '${s.current_stage}', '${nextStage}')">
        Move to ${nextStage.toUpperCase()} <i class="bi bi-arrow-right ms-1"></i>
      </button>`;
    }

    return `
      <tr>
        <td class="fw-bold text-primary">${esc(s.barcode)}</td>
        <td>
          <div class="fw-semibold">${esc(s.set_name)}</div>
          <div class="small text-muted">Dept: ${esc(s.department || "General")}</div>
        </td>
        <td><span class="badge ${prioColors[s.priority] || "bg-secondary"} text-uppercase">${esc(s.priority || "normal")}</span></td>
        <td><span class="badge bg-primary text-uppercase">${esc(s.current_stage)}</span></td>
        <td class="text-end">${actionHtml}</td>
      </tr>
    `;
  }).join("");
};

const createSetBtn = document.getElementById("createSetBtn");
if (createSetBtn) {
  createSetBtn.addEventListener("click", async () => {
    const barcode = document.getElementById("wfSetBarcode").value.trim();
    const set_name = document.getElementById("wfSetName").value.trim();
    const department = document.getElementById("wfDepartment").value.trim() || null;
    const priority = document.getElementById("wfPriority").value;

    if (!barcode || !set_name) {
      return showWfAlert("Set Barcode and Set Name are required.", "warning");
    }

    const { data: newSet, error } = await db
      .from("instrument_sets")
      .insert({
        barcode,
        set_name,
        department,
        priority,
        current_stage: "receiving"
      })
      .select()
      .single();

    if (error) return showWfAlert(error.message, "danger");

    if (newSet && currentUser) {
      await db.from("set_stage_logs").insert({
        set_id: newSet.id,
        from_stage: null,
        to_stage: "receiving",
        performed_by: currentUser.id,
        notes: "Set received into CSSD"
      });
    }

    document.getElementById("wfSetBarcode").value = "";
    document.getElementById("wfSetName").value = "";
    document.getElementById("wfDepartment").value = "";
    showWfAlert("Surgical set added to Receiving queue.");
    loadWorkflowModule();
  });
}

window.openStageVerify = async function(setId, setName, fromStage, toStage) {
  const card = document.getElementById("stageVerifyCard");
  const titleEl = document.getElementById("verifyCardTitle");
  const itemsEl = document.getElementById("verifyChecklistItems");

  document.getElementById("verifySetId").value = setId;
  document.getElementById("verifyFromStage").value = fromStage;
  document.getElementById("verifyToStage").value = toStage;
  document.getElementById("verifyNotes").value = "";

  titleEl.textContent = `${setName}: ${fromStage.toUpperCase()} → ${toStage.toUpperCase()}`;
  itemsEl.innerHTML = `<div class="text-muted small">Loading checklist for ${esc(toStage)}...</div>`;
  card.classList.remove("d-none");
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });

  const { data: checks } = await db
    .from("checklist_templates")
    .select("*")
    .eq("stage_name", toStage)
    .eq("is_active", true)
    .order("sort_order");

  if (!checks || !checks.length) {
    itemsEl.innerHTML = `<div class="small text-muted">No mandatory checklist items configured for <strong>${esc(toStage)}</strong> (Admins can add items in Admin Settings).</div>`;
  } else {
    itemsEl.innerHTML = `<div class="fw-semibold small mb-2 text-primary">Mandatory Stage Checklist:</div>` +
      checks.map(c => `
        <div class="form-check mb-2">
          <input class="form-check-input wf-chk-box" type="checkbox" id="wfChk_${c.id}" data-label="${esc(c.item_label)}">
          <label class="form-check-label" for="wfChk_${c.id}">${esc(c.item_label)}</label>
        </div>
      `).join("");
  }
};

window.closeVerifyCard = function() {
  document.getElementById("stageVerifyCard").classList.add("d-none");
};

const confirmStageBtn = document.getElementById("confirmStageBtn");
if (confirmStageBtn) {
  confirmStageBtn.addEventListener("click", async () => {
    const boxes = Array.from(document.querySelectorAll(".wf-chk-box"));
    const unchecked = boxes.filter(b => !b.checked);
    if (unchecked.length > 0) {
      return showWfAlert("Please complete all mandatory checklist items before advancing the stage.", "warning");
    }

    const setId = document.getElementById("verifySetId").value;
    const fromStage = document.getElementById("verifyFromStage").value;
    const toStage = document.getElementById("verifyToStage").value;
    const notes = document.getElementById("verifyNotes").value.trim() || null;

    const checklistSnapshot = boxes.map(b => ({
      item: b.getAttribute("data-label"),
      checked: true
    }));

    const { error: updErr } = await db
      .from("instrument_sets")
      .update({ current_stage: toStage })
      .eq("id", setId);

    if (updErr) return showWfAlert(updErr.message, "danger");

    await db.from("set_stage_logs").insert({
      set_id: setId,
      from_stage: fromStage,
      to_stage: toStage,
      performed_by: currentUser ? currentUser.id : null,
      checklist_results: checklistSnapshot,
      notes
    });

    closeVerifyCard();
    showWfAlert(`Set advanced to ${toStage.toUpperCase()}!`);
    loadWorkflowModule();
  });
}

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