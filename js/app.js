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

// Helper: translate key
function t(key) {
  return (LANGUAGES[currentLang] && LANGUAGES[currentLang][key]) || (LANGUAGES.en[key]) || key;
}

// Apply selected language to all data-i18n elements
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

// Switch active screen section
function showSection(sectionId) {
  document.querySelectorAll(".app-section").forEach(sec => sec.classList.add("d-none"));
  const target = document.getElementById(sectionId);
  if (target) target.classList.remove("d-none");

  // Highlight active button in both sidebar and bottom nav
  document.querySelectorAll("[data-section]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-section") === sectionId);
  });
}

// Wire navigation clicks
document.querySelectorAll("[data-section]").forEach(btn => {
  btn.addEventListener("click", () => showSection(btn.getAttribute("data-section")));
});

// Language dropdown listeners (also saves to Supabase profile when logged in)
async function handleLanguageChange(newLang) {
  applyLanguage(newLang);
  if (currentUser) {
    await db.from("profiles").update({ language: newLang }).eq("id", currentUser.id);
  }
}
document.getElementById("loginLangSelect").addEventListener("change", e => handleLanguageChange(e.target.value));
document.getElementById("appLangSelect").addEventListener("change", e => handleLanguageChange(e.target.value));

// Show logged-out state
function showLoggedOut() {
  currentUser = null;
  currentProfile = null;
  document.getElementById("loginBox").classList.remove("d-none");
  document.getElementById("appShell").classList.add("d-none");
}

// Load profile & show main app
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

  // Show or hide Admin-only controls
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

// Global Barcode Quick Lookup (searches instrument_sets & instruments)
document.getElementById("globalBarcodeBtn").addEventListener("click", async () => {
  const code = document.getElementById("globalBarcodeInput").value.trim();
  const box = document.getElementById("globalBarcodeResult");
  if (!code) return;

  box.classList.remove("d-none");
  box.innerHTML = `<div class="text-muted small">Searching "${code}"...</div>`;

  const [setRes, instRes] = await Promise.all([
    db.from("instrument_sets").select("id, barcode, set_name, current_stage, priority").eq("barcode", code).maybeSingle(),
    db.from("instruments").select("id, barcode, name, status, use_count").eq("barcode", code).maybeSingle()
  ]);

  if (setRes.data) {
    const s = setRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0">
      <strong>Set Found:</strong> ${s.set_name} (${s.barcode}) — Stage: <span class="badge bg-primary">${s.current_stage}</span> | Priority: <span class="badge bg-warning text-dark">${s.priority}</span>
    </div>`;
  } else if (instRes.data) {
    const i = instRes.data;
    box.innerHTML = `<div class="alert alert-success py-2 mb-0">
      <strong>Instrument Found:</strong> ${i.name} (${i.barcode}) — Status: <span class="badge bg-info text-dark">${i.status}</span> | Uses: <strong>${i.use_count}</strong>
    </div>`;
  } else {
    box.innerHTML = `<div class="alert alert-warning py-2 mb-0">No set or instrument found with barcode <strong>${code}</strong>.</div>`;
  }
});

// Login button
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

// Logout button
document.getElementById("logoutBtn").addEventListener("click", async () => {
  await db.auth.signOut();
  showLoggedOut();
});

// Start app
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