// Create the connection to Supabase (the library gives us window.supabase)
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Shortcuts to the page elements
const loginBox = document.getElementById("loginBox");
const welcomeBox = document.getElementById("welcomeBox");
const loginError = document.getElementById("loginError");

// Show the login box
function showLoggedOut() {
  loginBox.classList.remove("d-none");
  welcomeBox.classList.add("d-none");
}

// Look up the user's profile (name and role) and show it
async function showLoggedIn(user) {
  const { data, error } = await db
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();

  if (error) {
    loginError.textContent = "Logged in, but could not read profile: " + error.message;
    loginError.classList.remove("d-none");
    return;
  }
  document.getElementById("userName").textContent = data.full_name;
  document.getElementById("userRole").textContent = data.role;
  loginBox.classList.add("d-none");
  welcomeBox.classList.remove("d-none");
}

// Login button
document.getElementById("loginBtn").addEventListener("click", async () => {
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

// When the page opens, check if the user is already logged in
async function start() {
  const { data } = await db.auth.getSession();
  if (data.session) {
    showLoggedIn(data.session.user);
  } else {
    showLoggedOut();
  }
}
start();