
const SUPABASE_URL = "TON_URL_SUPABASE";
const SUPABASE_ANON_KEY = "TA_CLE_PUBLIQUE_SUPABASE";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

let currentUser = null;
let currentProfile = null;

// CONNEXION
document.getElementById("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    return message("loginMessage", error.message);
  }

  currentUser = data.user;
  await loadProfile();
});

// INSCRIPTION
document.getElementById("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = document.getElementById("registerName").value.trim();
  const email = document.getElementById("registerEmail").value.trim();
  const password = document.getElementById("registerPassword").value;

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name }
    }
  });

  if (error) {
    return message("registerMessage", error.message);
  }

  message(
    "registerMessage",
    "Votre inscription est enregistrée. Votre accès attend l'autorisation de l'administratrice."
  );
});

// PROFIL ET AUTORISATION
async function loadProfile() {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (error || !data || data.status !== "approved") {
    await db.auth.signOut();
    currentUser = null;

    return message(
      "loginMessage",
      "Votre accès est en attente d'autorisation."
    );
  }

  currentProfile = data;

  document.getElementById("loginPage").classList.add("hidden");
  document.getElementById("registerPage").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");

  document.getElementById("userDisplay").textContent =
    data.full_name || currentUser.email;

  document.getElementById("profileEmail").textContent =
    "E-mail : " + currentUser.email;

  document.getElementById("profileName").textContent =
    "Nom : " + (data.full_name || "Non renseigné");

  document.getElementById("profileRole").textContent =
    "Statut : " + data.role;

  if (data.role === "admin") {
    document.getElementById("adminMenu").classList.remove("hidden");
  }

  await loadMySchedule();
  await loadLeaveRequests();
  await loadExchangeRequests();
}

// NAVIGATION
function showSection(section) {
  document.querySelectorAll(".section").forEach(element => {
    element.classList.add("hidden");
  });

  document.getElementById(section).classList.remove("hidden");

  const titles = {
    home: "Accueil",
    planning: "Mon planning",
    team: "Planning collectif",
    leave: "Mes congés",
    exchange: "Échange d'horaires",
    profile: "Mon profil",
    admin: "Administration des accès"
  };

  document.getElementById("pageTitle").textContent = titles[section];

  if (section === "admin") loadAccessRequests();
}

// PLANNING
async function loadMySchedule() {
  const { data, error } = await db
    .from("schedules")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("work_date");

  const container = document.getElementById("mySchedule");

  if (error) {
    container.textContent = "Impossible de charger le planning.";
    return;
  }

  container.innerHTML = "";

  (data || []).forEach(item => {
    const div = document.createElement("div");
    div.className = "schedule-item";
    div.textContent =
      `${item.work_date} : ${item.start_time} – ${item.end_time}`;
    container.appendChild(div);
  });
}

// PLANNING COLLECTIF
async function loadTeamSchedule() {
  document.getElementById("teamSchedule").textContent =
    "Les horaires de l'équipe seront ajoutés progressivement.";
}

// CONGÉS
document.getElementById("leaveForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const request = {
    user_id: currentUser.id,
    start_date: document.getElementById("leaveStart").value,
    end_date: document.getElementById("leaveEnd").value,
    leave_type: document.getElementById("leaveType").value,
    comment: document.getElementById("leaveComment").value,
    status: "pending"
  };

  if (request.end_date < request.start_date) {
    return alert("La date de fin doit être postérieure à la date de début.");
  }

  const { data, error } = await db
    .from("leave_requests")
    .insert(request)
    .select()
    .single();

  if (error) return alert(error.message);

  const result = await db.functions.invoke("notify-director", {
    body: { request_id: data.id, request_type: "leave" }
  });

  alert(result.error
    ? "Demande enregistrée, notification non confirmée."
    : "Demande enregistrée et notification transmise.");

  event.target.reset();
  await loadLeaveRequests();
});

// SUIVI CONGÉS
async function loadLeaveRequests() {
  const { data, error } = await db
    .from("leave_requests")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  const container = document.getElementById("leaveHistory");
  container.innerHTML = "";

  if (error) {
    container.textContent = "Erreur de chargement.";
    return;
  }

  (data || []).forEach(item => {
    const div = document.createElement("div");
    div.className = "request-item";
    div.textContent =
      `${item.start_date} au ${item.end_date} — ${item.status}`;
    container.appendChild(div);
  });
}

// ÉCHANGES HORAIRES
document.getElementById("exchangeForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const request = {
    requester_id: currentUser.id,
    colleague_email: document.getElementById("colleagueEmail").value.trim(),
    my_date: document.getElementById("myExchangeDate").value,
    my_hours: document.getElementById("myExchangeHours").value,
    colleague_date: document.getElementById("colleagueDate").value,
    colleague_hours: document.getElementById("colleagueHours").value,
    comment: document.getElementById("exchangeComment").value,
    status: "pending_colleague"
  };

  const { data, error } = await db
    .from("exchange_requests")
    .insert(request)
    .select()
    .single();

  if (error) return alert(error.message);

  const result = await db.functions.invoke("notify-colleague", {
    body: { request_id: data.id }
  });

  alert(result.error
    ? "Proposition enregistrée, notification non confirmée."
    : "Proposition enregistrée et notification transmise au collègue.");

  event.target.reset();
  await loadExchangeRequests();
});

// SUIVI ÉCHANGES
async function loadExchangeRequests() {
  const { data, error } = await db
    .from("exchange_requests")
    .select("*")
    .eq("requester_id", currentUser.id)
    .order("created_at", { ascending: false });

  const container = document.getElementById("exchangeHistory");
  container.innerHTML = "";

  if (error) {
    container.textContent = "Erreur de chargement.";
    return;
  }

  (data || []).forEach(item => {
    const div = document.createElement("div");
    div.className = "request-item";
    div.textContent = `${item.my_date} : ${item.my_hours} — ${item.status}`;
    container.appendChild(div);
  });
}

// ADMINISTRATION DES COMPTES
async function loadAccessRequests() {
  if (currentProfile?.role !== "admin") return;

  const { data, error } = await db
    .from("profiles")
    .select("id, full_name, status")
    .eq("status", "pending");

  const container = document.getElementById("accessRequests");
  container.innerHTML = "";

  if (error) {
    container.textContent = "Erreur de chargement.";
    return;
  }

  (data || []).forEach(person => {
    const div = document.createElement("div");
    div.className = "request-item";

    const name = document.createElement("p");
    name.textContent = person.full_name || "Nouveau collaborateur";

    const approve = document.createElement("button");
    approve.textContent = "Autoriser";
    approve.onclick = () => reviewAccess(person.id, "approved");

    const reject = document.createElement("button");
    reject.textContent = "Refuser";
    reject.onclick = () => reviewAccess(person.id, "rejected");

    div.append(name, approve, reject);
    container.appendChild(div);
  });
}

async function reviewAccess(userId, decision) {
  const { error } = await db.functions.invoke("review-access", {
    body: { user_id: userId, decision }
  });

  if (error) {
    alert("Décision non enregistrée.");
    return;
  }

  alert("Décision enregistrée.");
  await loadAccessRequests();
}

// DÉCONNEXION
async function logout() {
  await db.auth.signOut();
  location.reload();
}

// AFFICHAGE
function showLogin() {
  document.getElementById("registerPage").classList.add("hidden");
  document.getElementById("loginPage").classList.remove("hidden");
}

function showRegister() {
  document.getElementById("loginPage").classList.add("hidden");
  document.getElementById("registerPage").classList.remove("hidden");
}

function message(id, text) {
  document.getElementById(id).textContent = text;
}
