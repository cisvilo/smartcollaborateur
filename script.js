/* =========================================================
   SMART COLLABORATEUR - LA MAISON BLEUE
   Version corrigée : authentification + profils français
   Planning + pause 1h + pointeuse + administration
   ========================================================= */

const SUPABASE_URL = "https://xtqmwvmjzthtpkcakudl.supabase.co";
const SUPABASE_KEY = "sb_publishable_sx20iwBd4HjGqBGjpgOSY_5J0-xBO9";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const TABLES = {
  profiles: "profiles",
  schedules: "schedules",
  leaves: "leave_requests",
  punches: "time_punches",
  exchanges: "shift_exchange_requests"
};

let currentUser = null;
let currentProfile = null;
let mySchedules = [];
let teamSchedules = [];
let liveClockTimer = null;

const $ = id => document.getElementById(id);

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function setVisible(id, visible) {
  $(id)?.classList.toggle("hidden", !visible);
}

function message(id, text, type = "error") {
  const node = $(id);
  if (!node) return;

  node.textContent = text;
  node.className =
    `message ${type === "success" ? "message-success" : "message-error"}`;
}

function notify(text) {
  window.alert(text);
}

function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDate(value) {
  if (!value) return "Date non renseignée";

  return new Date(`${value}T12:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function formatTime(value) {
  return value ? String(value).slice(0, 5) : "—";
}

function timeMinutes(value) {
  if (!value) return 0;

  const [h, m] = String(value).slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

function formatDuration(minutes) {
  const sign = minutes < 0 ? "−" : "";
  const abs = Math.abs(Math.round(minutes));

  return `${sign}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, "0")}`;
}

function plannedMinutes(row) {
  let duration =
    timeMinutes(row.end_time) - timeMinutes(row.start_time);

  if (duration < 0) duration += 1440;

  return Math.max(0, duration - Number(row.break_minutes ?? 60));
}

function normalizeValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isApproved(status) {
  return ["approved", "approuve", "valide"].includes(
    normalizeValue(status)
  );
}

function isPending(status) {
  return ["pending", "en attente", "en_attente"].includes(
    normalizeValue(status)
  );
}

function statusLabel(status) {
  const value = normalizeValue(status);

  return ({
    pending: "En attente",
    pending_colleague: "En attente du collègue",
    pending_admin: "En attente de la direction",
    accepted: "Acceptée par le collègue",
    approved: "Validée",
    approuve: "Validée",
    rejected: "Refusée"
  })[value] || status || "Non renseigné";
}

function isAdmin() {
  const role = normalizeValue(currentProfile?.role);
  const status = currentProfile?.status;

  return (
    ["admin", "administrateur"].includes(role) &&
    isApproved(status)
  );
}

/* =========================================================
   DÉMARRAGE ET NAVIGATION
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  $("showRegisterButton")?.addEventListener("click", showRegister);
  $("backToLoginButton")?.addEventListener("click", showLogin);
  $("logoutButton")?.addEventListener("click", logout);

  document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
      showSection(button.dataset.section);
    });
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
      showSection(button.dataset.go);
    });
  });

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      showTab(button.dataset.tab);
    });
  });

  $("loginForm")?.addEventListener("submit", onLogin);
  $("registerForm")?.addEventListener("submit", onRegister);
  $("leaveForm")?.addEventListener("submit", onLeaveSubmit);
  $("exchangeForm")?.addEventListener("submit", onExchangeSubmit);

  $("refreshComparisonButton")?.addEventListener("click", loadComparison);

  $("clockInButton")?.addEventListener("click", () => savePunch("clock_in"));
  $("breakStartButton")?.addEventListener("click", () => savePunch("break_start"));
  $("breakEndButton")?.addEventListener("click", () => savePunch("break_end"));
  $("clockOutButton")?.addEventListener("click", () => savePunch("clock_out"));

  restoreSession();
});

function showLogin() {
  setVisible("loginPage", true);
  setVisible("registerPage", false);
  setVisible("app", false);
}

function showRegister() {
  setVisible("loginPage", false);
  setVisible("registerPage", true);
  setVisible("app", false);
}

function showTab(tabId) {
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tabId);
  });

  document.querySelectorAll(".tab-panel").forEach(panel => {
    panel.classList.toggle("hidden", panel.id !== tabId);
  });

  if (tabId === "comparisonPanel") loadComparison();
  if (tabId === "punchPanel") loadTodayPunch();
}

async function showSection(section) {
  const sections = [
    "home",
    "planning",
    "team",
    "leave",
    "exchange",
    "profile",
    "admin"
  ];

  sections.forEach(id => {
    setVisible(id, id === section);
  });

  document.querySelectorAll("[data-section]").forEach(button => {
    button.classList.toggle("active", button.dataset.section === section);
  });

  const titles = {
    home: "Mon espace professionnel",
    planning: "Planning & pointeuse",
    team: "Planning collectif",
    leave: "Mes congés et absences",
    exchange: "Échange d'horaires",
    profile: "Mon profil",
    admin: "Administration"
  };

  if ($("pageTitle")) {
    $("pageTitle").textContent = titles[section] || "SMART COLLABORATEUR";
  }

  if (section === "home" || section === "planning") {
    await loadMySchedules();
  }

  if (section === "team" || section === "exchange") {
    await loadTeamSchedules();
  }

  if (section === "planning") {
    showTab("plannedPanel");
    await loadTodayPunch();
  }

  if (section === "admin" && isAdmin()) {
    createAdminScheduleForm();
    await loadAdminEmployees();
    await loadAdminSchedules();
    await loadAccessRequests();
    await loadAdminExchanges();
  }

  if (section === "leave") {
    await loadLeaves();
  }

  if (section === "exchange") {
    await loadExchangeFormOptions();
    await loadExchanges();
  }
}

/* =========================================================
   CONNEXION ET COMPTES
   ========================================================= */

async function onLogin(event) {
  event.preventDefault();

  const emailInput = $("email");
  const passwordInput = $("password");

  if (!emailInput || !passwordInput) {
    return message(
      "loginMessage",
      "Les champs de connexion sont introuvables dans la page."
    );
  }

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    return message(
      "loginMessage",
      "Veuillez saisir votre adresse e-mail et votre mot de passe."
    );
  }

  message("loginMessage", "Connexion en cours…", "success");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    console.error("Erreur authentification :", error);

    return message(
      "loginMessage",
      `Erreur Supabase : ${error.message}`
    );
  }

  currentUser = data.user;

  await loadCurrentProfile();
}

async function onRegister(event) {
  event.preventDefault();

  const name = $("registerName").value.trim();
  const email = $("registerEmail").value.trim();
  const password = $("registerPassword").value;

  if (name.length < 2) {
    return message("registerMessage", "Veuillez saisir votre nom et prénom.");
  }

  if (password.length < 8) {
    return message(
      "registerMessage",
      "Le mot de passe doit contenir au moins 8 caractères."
    );
  }

  message("registerMessage", "Création de votre demande…", "success");

  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name }
    }
  });

  if (error) {
    return message("registerMessage", `Erreur : ${error.message}`);
  }

  $("registerForm").reset();

  message(
    "registerMessage",
    data.user && !data.session
      ? "Demande enregistrée. Consultez votre e-mail pour confirmer votre adresse. Votre profil devra ensuite être créé et validé par la direction."
      : "Votre compte Auth est créé. La direction doit créer et valider votre profil.",
    "success"
  );
}

async function loadCurrentProfile() {
  if (!currentUser) {
    return message("loginMessage", "Aucun utilisateur connecté.");
  }

  /*
    IMPORTANT :
    On ne demande pas la colonne Courriel.
    L'adresse e-mail est récupérée depuis Supabase Auth.
  */

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select('id, nom_complet, "rôle", statut')
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error || !data) {
    console.error("Erreur profil :", error);

    return message(
      "loginMessage",
      error
        ? `Erreur profil : ${error.message}`
        : "Profil introuvable. Vérifiez la ligne correspondante dans profiles."
    );
  }

  currentProfile = {
    id: data.id,
    email: currentUser.email,
    full_name: data.nom_complet,
    role: data["rôle"],
    status: data.statut
  };

  if (!isApproved(currentProfile.status)) {
    await supabaseClient.auth.signOut();

    currentUser = null;
    currentProfile = null;

    showLogin();

    return message(
      "loginMessage",
      "Votre compte est en attente de validation par la direction."
    );
  }

  await openApplication();
}

async function openApplication() {
  setVisible("loginPage", false);
  setVisible("registerPage", false);
  setVisible("app", true);

  const name = currentProfile.full_name || currentUser.email;

  if ($("userDisplay")) {
    $("userDisplay").textContent = `Bonjour, ${name}`;
  }

  if ($("profileName")) {
    $("profileName").textContent = `Nom : ${name}`;
  }

  if ($("profileEmail")) {
    $("profileEmail").textContent = `Adresse e-mail : ${currentUser.email}`;
  }

  if ($("profileRole")) {
    $("profileRole").textContent =
      `Fonction : ${isAdmin() ? "Administrateur" : "Collaborateur"}`;
  }

  setVisible("adminMenu", isAdmin());

  await createMyIntegrationSchedule();
  await showSection("home");

  startLiveClock();
}

async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    return notify(`Impossible de vous déconnecter : ${error.message}`);
  }

  currentUser = null;
  currentProfile = null;
  mySchedules = [];
  teamSchedules = [];

  if (liveClockTimer) {
    clearInterval(liveClockTimer);
    liveClockTimer = null;
  }

  showLogin();
}

async function restoreSession() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    console.error("Restauration session :", error);
    return showLogin();
  }

  if (!data.session) {
    return showLogin();
  }

  currentUser = data.session.user;
  await loadCurrentProfile();
}

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    showLogin();
  }
});

/* =========================================================
   PLANNING D'INTÉGRATION DU 7 AU 11 DÉCEMBRE 2026
   ========================================================= */

async function createMyIntegrationSchedule() {
  if (!currentUser) return;

  const planning = [
    {
      work_date: "2026-12-07",
      start_time: "09:00",
      end_time: "17:00",
      break_minutes: 60,
      description:
        "Première journée d'intégration : accompagnement par mon binôme, présentation des déroulés de journée et des missions liées au poste : réchauffe des repas, traçabilité, respect des normes HACCP. Accompagnement également par la direction."
    },
    {
      work_date: "2026-12-08",
      start_time: "09:00",
      end_time: "17:00",
      break_minutes: 60,
      description:
        "Doublure avec mon binôme : découverte des missions de l'après-midi et de la fermeture afin d'anticiper le déroulement de la journée suivante."
    },
    {
      work_date: "2026-12-09",
      start_time: "11:45",
      end_time: "19:45",
      break_minutes: 60,
      description:
        "Première après-midi de travail : accompagnement de l'équipe pour découvrir les missions et les procédures."
    },
    {
      work_date: "2026-12-10",
      start_time: "11:45",
      end_time: "19:45",
      break_minutes: 60,
      description:
        "Journée d'intégration : prise de poste l'après-midi."
    },
    {
      work_date: "2026-12-11",
      start_time: "11:15",
      end_time: "19:15",
      break_minutes: 60,
      description:
        "Journée d'intégration : prise de poste l'après-midi."
    }
  ];

  const { data: existing, error: readError } = await supabaseClient
    .from(TABLES.schedules)
    .select("work_date")
    .eq("user_id", currentUser.id)
    .gte("work_date", "2026-12-07")
    .lte("work_date", "2026-12-11");

  if (readError) {
    console.error("Lecture du planning impossible :", readError);
    return;
  }

  const existingDates = new Set(
    (existing || []).map(item => item.work_date)
  );

  const missing = planning
    .filter(item => !existingDates.has(item.work_date))
    .map(item => ({
      ...item,
      user_id: currentUser.id
    }));

  if (!missing.length) return;

  const { error } = await supabaseClient
    .from(TABLES.schedules)
    .insert(missing);

  if (error) {
    console.error("Création du planning impossible :", error);
    return;
  }

  console.log("Planning d'intégration enregistré.");
}

/* =========================================================
   PLANNING PERSONNEL
   ========================================================= */

async function loadMySchedules() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.schedules)
    .select("id,user_id,work_date,start_time,end_time,description,break_minutes")
    .eq("user_id", currentUser.id)
    .order("work_date", { ascending: true });

  if (error) {
    console.error(error);

    $("mySchedule")?.replaceChildren(
      el("p", `Impossible de charger le planning : ${error.message}`, "muted")
    );

    return;
  }

  mySchedules = data || [];

  renderScheduleList();
  renderHomeSchedule();
  updateHomeStats();
}

function renderScheduleList() {
  const box = $("mySchedule");
  if (!box) return;

  box.replaceChildren();

  if (!mySchedules.length) {
    return box.append(
      el("p", "Aucun horaire enregistré pour le moment.", "muted")
    );
  }

  mySchedules.forEach(row => {
    const card = el("article", "", "schedule-row");

    card.append(el("h4", formatDate(row.work_date)));

    card.append(el(
      "span",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
      "schedule-time"
    ));

    card.append(el(
      "p",
      `Pause prévue : ${Number(row.break_minutes ?? 60)} min · Temps prévu : ${formatDuration(plannedMinutes(row))}`
    ));

    if (row.description) {
      card.append(el("p", row.description));
    }

    box.append(card);
  });
}

function renderHomeSchedule() {
  const box = $("homeSchedule");
  if (!box) return;

  box.replaceChildren();

  const upcoming = mySchedules
    .filter(row => row.work_date >= localDate())
    .slice(0, 4);

  if (!upcoming.length) {
    return box.append(
      el("p", "Aucun horaire à venir n'est enregistré.", "muted")
    );
  }

  upcoming.forEach(row => {
    const card = el("article", "", "schedule-row");

    card.append(el("h4", formatDate(row.work_date)));

    card.append(el(
      "span",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
      "schedule-time"
    ));

    card.append(el(
      "p",
      `Pause prévue : ${Number(row.break_minutes ?? 60)} min · ${formatDuration(plannedMinutes(row))} de travail prévu`
    ));

    box.append(card);
  });
}

/* =========================================================
   PLANNING COLLECTIF
   ========================================================= */

async function loadTeamSchedules() {
  if (!currentUser) return;

  const box = $("teamSchedule");

  if (box) {
    box.replaceChildren(
      el("p", "Chargement du planning collectif…", "muted")
    );
  }

  const { data, error } = await supabaseClient
    .from(TABLES.schedules)
    .select("id,user_id,work_date,start_time,end_time,description,break_minutes")
    .order("work_date", { ascending: true });

  if (error) {
    console.error(error);

    if (box) {
      box.replaceChildren(
        el("p", `Planning collectif inaccessible : ${error.message}`, "muted")
      );
    }

    teamSchedules = [];
    return;
  }

  const rows = data || [];
  const ids = [...new Set(rows.map(row => row.user_id).filter(Boolean))];

  let profiles = [];

  if (ids.length) {
    const result = await supabaseClient
      .from(TABLES.profiles)
      .select('id, nom_complet, statut')
      .in("id", ids);

    if (!result.error) {
      profiles = (result.data || []).filter(profile =>
        isApproved(profile.statut)
      );
    }
  }

  const names = new Map(
    profiles.map(profile => [
      profile.id,
      profile.nom_complet || "Collaborateur"
    ])
  );

  teamSchedules = rows
    .filter(row => names.has(row.user_id))
    .map(row => ({
      ...row,
      colleague_name: names.get(row.user_id)
    }));

  if (!box) return;

  box.replaceChildren();

  if (!teamSchedules.length) {
    return box.append(
      el("p", "Aucun créneau collectif disponible.", "muted")
    );
  }

  teamSchedules.forEach(row => {
    const card = el("article", "", "team-shift");

    card.append(el("h3", formatDate(row.work_date)));
    card.append(el("p", row.colleague_name, "person"));

    card.append(el(
      "span",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
      "schedule-time"
    ));

    if (row.description) {
      card.append(el("p", row.description, "muted"));
    }

    box.append(card);
  });
}

/* =========================================================
   FORMULAIRE DE PLANNING POUR LA DIRECTION
   ========================================================= */

function createAdminScheduleForm() {
  const adminSection = $("admin");

  if (!adminSection || $("adminScheduleForm")) return;

  const card = el("div", "", "content-card");

  card.append(el("h3", "Créer un planning prévisionnel"));

  card.append(el(
    "p",
    "Choisissez un salarié et renseignez son horaire. Le planning sera enregistré dans Supabase.",
    "muted"
  ));

  const form = document.createElement("form");
  form.id = "adminScheduleForm";
  form.className = "form-card";

  const grid = el("div", "", "form-grid");

  function addField(labelText, id, type, required = true) {
    const wrap = el("div");

    const label = el("label", labelText);
    label.htmlFor = id;

    const input = document.createElement("input");
    input.id = id;
    input.type = type;
    input.required = required;

    wrap.append(label, input);
    grid.append(wrap);

    return input;
  }

  const employeeWrap = el("div");

  const employeeLabel = el("label", "Salarié");
  employeeLabel.htmlFor = "scheduleEmployee";

  const employeeSelect = document.createElement("select");
  employeeSelect.id = "scheduleEmployee";
  employeeSelect.required = true;

  employeeSelect.add(new Option("Chargement des salariés…", ""));

  employeeWrap.append(employeeLabel, employeeSelect);
  grid.append(employeeWrap);

  addField("Date du travail", "scheduleDate", "date");
  addField("Heure de début", "scheduleStart", "time");
  addField("Heure de fin", "scheduleEnd", "time");
  addField("Durée de pause (minutes)", "scheduleBreak", "number");

  const descriptionWrap = el("div");
  descriptionWrap.className = "full-width";

  const descriptionLabel = el("label", "Description du poste (facultatif)");
  descriptionLabel.htmlFor = "scheduleDescription";

  const description = document.createElement("input");
  description.id = "scheduleDescription";
  description.placeholder = "Exemple : journée en unité";

  descriptionWrap.append(descriptionLabel, description);
  grid.append(descriptionWrap);

  form.append(grid);

  const submit = el("button", "Enregistrer le planning");
  submit.type = "submit";
  submit.className = "action-button primary";

  const feedback = el("p", "");
  feedback.id = "scheduleMessage";
  feedback.className = "message";

  form.append(submit, feedback);
  card.append(form);

  const firstCard = adminSection.querySelector(".section-intro");

  if (firstCard) {
    firstCard.after(card);
  } else {
    adminSection.prepend(card);
  }

  $("scheduleBreak").value = 60;

  form.addEventListener("submit", saveAdminSchedule);
}

async function loadAdminEmployees() {
  if (!isAdmin()) return;

  const select = $("scheduleEmployee");
  if (!select) return;

  select.replaceChildren(new Option("Chargement…", ""));

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select('id, nom_complet, statut')
    .order("nom_complet");

  if (error) {
    select.replaceChildren(
      new Option("Erreur de chargement des salariés", "")
    );

    return message(
      "scheduleMessage",
      `Impossible de charger les salariés : ${error.message}`
    );
  }

  const employees = (data || []).filter(profile =>
    isApproved(profile.statut)
  );

  select.replaceChildren(new Option("Choisir un salarié", ""));

  employees.forEach(profile => {
    select.add(
      new Option(profile.nom_complet || "Collaborateur", profile.id)
    );
  });
}

async function saveAdminSchedule(event) {
  event.preventDefault();

  if (!isAdmin()) {
    return message(
      "scheduleMessage",
      "Vous n'avez pas les droits pour ajouter un planning."
    );
  }

  const userId = $("scheduleEmployee").value;
  const workDate = $("scheduleDate").value;
  const startTime = $("scheduleStart").value;
  const endTime = $("scheduleEnd").value;
  const breakMinutes = Number($("scheduleBreak").value);
  const description = $("scheduleDescription").value.trim();

  if (!userId || !workDate || !startTime || !endTime) {
    return message(
      "scheduleMessage",
      "Veuillez remplir le salarié, la date et les horaires."
    );
  }

  if (startTime === endTime) {
    return message(
      "scheduleMessage",
      "L'heure de début et l'heure de fin ne peuvent pas être identiques."
    );
  }

  if (!Number.isInteger(breakMinutes) || breakMinutes < 0) {
    return message(
      "scheduleMessage",
      "La durée de pause doit être un nombre positif."
    );
  }

  const button = $("adminScheduleForm").querySelector(
    "button[type=submit]"
  );

  button.disabled = true;
  button.textContent = "Enregistrement…";

  const { error } = await supabaseClient
    .from(TABLES.schedules)
    .insert({
      user_id: userId,
      work_date: workDate,
      start_time: startTime,
      end_time: endTime,
      description: description || null,
      break_minutes: breakMinutes
    });

  button.disabled = false;
  button.textContent = "Enregistrer le planning";

  if (error) {
    console.error(error);

    return message(
      "scheduleMessage",
      `Enregistrement impossible : ${error.message}`
    );
  }

  $("adminScheduleForm").reset();
  $("scheduleBreak").value = 60;

  message(
    "scheduleMessage",
    "Planning enregistré avec succès.",
    "success"
  );

  await loadAdminSchedules();
  await loadMySchedules();
  await loadTeamSchedules();
}

/* =========================================================
   LISTE DES PLANNINGS ADMINISTRATEUR
   ========================================================= */

async function loadAdminSchedules() {
  if (!isAdmin()) return;

  const adminSection = $("admin");
  if (!adminSection) return;

  let box = $("adminScheduleList");

  if (!box) {
    const card = el("div", "", "content-card");

    card.append(el("h3", "Plannings enregistrés"));

    box = el("div", "");
    box.id = "adminScheduleList";
    box.className = "history-list";

    card.append(box);
    adminSection.append(card);
  }

  box.replaceChildren(el("p", "Chargement…", "muted"));

  const { data, error } = await supabaseClient
    .from(TABLES.schedules)
    .select("id,user_id,work_date,start_time,end_time,description,break_minutes")
    .order("work_date", { ascending: true });

  if (error) {
    return box.replaceChildren(
      el("p", `Erreur de chargement : ${error.message}`, "muted")
    );
  }

  const rows = data || [];
  const ids = [...new Set(rows.map(row => row.user_id))];

  let profiles = [];

  if (ids.length) {
    const result = await supabaseClient
      .from(TABLES.profiles)
      .select("id,nom_complet")
      .in("id", ids);

    if (!result.error) {
      profiles = result.data || [];
    }
  }

  const names = new Map(
    profiles.map(profile => [
      profile.id,
      profile.nom_complet || "Collaborateur"
    ])
  );

  box.replaceChildren();

  if (!rows.length) {
    return box.append(
      el("p", "Aucun planning enregistré.", "muted")
    );
  }

  rows.forEach(row => {
    const item = el("article", "", "history-item");

    item.append(
      el("h4", names.get(row.user_id) || "Collaborateur")
    );

    item.append(el("p", formatDate(row.work_date)));

    item.append(el(
      "p",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`
    ));

    item.append(el(
      "p",
      `Pause : ${Number(row.break_minutes ?? 60)} minutes`
    ));

    if (row.description) {
      item.append(el("p", row.description));
    }

    const deleteButton = el("button", "Supprimer ce créneau");
    deleteButton.type = "button";
    deleteButton.className = "reject-button";

    deleteButton.addEventListener("click", async () => {
      if (!confirm("Voulez-vous vraiment supprimer ce créneau ?")) return;

      const { error: deleteError } = await supabaseClient
        .from(TABLES.schedules)
        .delete()
        .eq("id", row.id);

      if (deleteError) {
        return notify(`Suppression impossible : ${deleteError.message}`);
      }

      notify("Créneau supprimé.");

      await loadAdminSchedules();
      await loadMySchedules();
      await loadTeamSchedules();
    });

    item.append(deleteButton);
    box.append(item);
  });
}

/* =========================================================
   POINTEUSE
   ========================================================= */

function startLiveClock() {
  const tick = () => {
    const now = new Date();

    if ($("liveClock")) {
      $("liveClock").textContent =
        now.toLocaleTimeString("fr-FR");
    }

    if ($("punchDateLabel")) {
      $("punchDateLabel").textContent =
        `Ma journée du ${formatDate(localDate())}`;
    }
  };

  tick();

  if (liveClockTimer) {
    clearInterval(liveClockTimer);
  }

  liveClockTimer = setInterval(tick, 1000);
}

async function loadTodayPunch() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.punches)
    .select("*")
    .eq("user_id", currentUser.id)
    .eq("work_date", localDate())
    .maybeSingle();

  if (error) {
    return message(
      "punchMessage",
      `Pointeuse non disponible : ${error.message}`
    );
  }

  renderPunch(data);
}

function renderPunch(p) {
  if (!$("todayPunchSummary")) return;

  const punch = p || {};

  if ($("clockInButton")) {
    $("clockInButton").disabled = !!punch.clock_in;
  }

  if ($("breakStartButton")) {
    $("breakStartButton").disabled =
      !punch.clock_in ||
      !!punch.break_start ||
      !!punch.break_end ||
      !!punch.clock_out;
  }

  if ($("breakEndButton")) {
    $("breakEndButton").disabled =
      !punch.break_start ||
      !!punch.break_end ||
      !!punch.clock_out;
  }

  if ($("clockOutButton")) {
    $("clockOutButton").disabled =
      !punch.clock_in ||
      !!punch.clock_out ||
      (!!punch.break_start && !punch.break_end);
  }

  const box = $("todayPunchSummary");
  box.replaceChildren();

  [
    ["Arrivée", punch.clock_in],
    ["Début de pause", punch.break_start],
    ["Reprise", punch.break_end],
    ["Départ", punch.clock_out]
  ].forEach(([label, value]) => {
    const line = el("div", "", "punch-line");

    line.append(el("span", label));

    line.append(el(
      "strong",
      value
        ? new Date(value).toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit"
          })
        : "Non pointé"
    ));

    box.append(line);
  });
}

async function savePunch(action) {
  const { error } = await supabaseClient.rpc("record_time_punch", {
    punch_action: action,
    work_day: localDate()
  });

  if (error) {
    return message(
      "punchMessage",
      `Pointage impossible : ${error.message}`
    );
  }

  message("punchMessage", "Pointage enregistré.", "success");

  await loadTodayPunch();
  await loadComparison();
}

/* =========================================================
   COMPARAISON PRÉVISIONNEL / RÉEL
   ========================================================= */

async function loadComparison() {
  if (!currentUser) return;

  const box = $("comparisonRows");
  if (!box) return;

  await loadMySchedules();

  const dates = mySchedules.map(row => row.work_date);

  if (!dates.length) {
    box.replaceChildren();

    const tr = document.createElement("tr");
    const td = el("td", "Aucun planning disponible.");

    td.colSpan = 6;
    tr.append(td);
    box.append(tr);

    return;
  }

  const { data, error } = await supabaseClient
    .from(TABLES.punches)
    .select("*")
    .eq("user_id", currentUser.id)
    .in("work_date", dates);

  if (error) {
    return message(
      "comparisonTotal",
      `Erreur : ${error.message}`
    );
  }

  const punchMap = new Map(
    (data || []).map(punch => [punch.work_date, punch])
  );

  box.replaceChildren();

  mySchedules.forEach(schedule => {
    const punch = punchMap.get(schedule.work_date);
    const planned = plannedMinutes(schedule);

    let actual = null;

    if (punch?.clock_in && punch?.clock_out) {
      const total =
        (new Date(punch.clock_out) - new Date(punch.clock_in)) / 60000;

      const pause =
        punch.break_start && punch.break_end
          ? (new Date(punch.break_end) - new Date(punch.break_start)) / 60000
          : 0;

      actual = Math.max(0, total - pause);
    }

    const diff = actual === null ? null : actual - planned;

    const cells = [
      formatDate(schedule.work_date),
      formatDuration(planned),
      `${Number(schedule.break_minutes ?? 60)} min`,
      actual === null ? "Pointage incomplet" : formatDuration(actual),
      diff === null ? "—" : formatDuration(diff),
      diff === null
        ? "En attente"
        : diff > 0
          ? "Au-dessus du prévu"
          : diff < 0
            ? "En dessous du prévu"
            : "Conforme"
    ];

    const tr = document.createElement("tr");

    cells.forEach(value => {
      tr.append(el("td", value));
    });

    box.append(tr);
  });
}

/* =========================================================
   STATISTIQUES ACCUEIL
   ========================================================= */

function updateHomeStats() {
  if (!$("homePlannedHours")) return;

  const today = new Date();
  const start = new Date(today);

  start.setDate(
    today.getDate() - ((today.getDay() + 6) % 7)
  );

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const rows = mySchedules.filter(schedule => {
    const date = new Date(`${schedule.work_date}T12:00:00`);
    return date >= start && date <= end;
  });

  const planned = rows.reduce(
    (sum, row) => sum + plannedMinutes(row),
    0
  );

  $("homePlannedHours").textContent =
    formatDuration(planned);
}

/* =========================================================
   CONGÉS
   ========================================================= */

async function onLeaveSubmit(event) {
  event.preventDefault();

  if (!currentUser) return;

  const start = $("leaveStart").value;
  const end = $("leaveEnd").value;

  if (!start || !end) {
    return message("leaveMessage", "Veuillez choisir les deux dates.");
  }

  if (end < start) {
    return message(
      "leaveMessage",
      "La date de fin doit être postérieure à la date de début."
    );
  }

  const { error } = await supabaseClient
    .from(TABLES.leaves)
    .insert({
      user_id: currentUser.id,
      start_date: start,
      end_date: end,
      leave_type: $("leaveType").value,
      comment: $("leaveComment").value.trim(),
      status: "pending"
    });

  if (error) {
    return message(
      "leaveMessage",
      `Impossible d'envoyer la demande : ${error.message}`
    );
  }

  $("leaveForm").reset();

  message(
    "leaveMessage",
    "Votre demande a été envoyée.",
    "success"
  );

  await loadLeaves();
}

async function loadLeaves() {
  if (!currentUser || !$("leaveHistory")) return;

  const { data, error } = await supabaseClient
    .from(TABLES.leaves)
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  const box = $("leaveHistory");
  box.replaceChildren();

  if (error) {
    return box.append(
      el("p", `Erreur : ${error.message}`, "muted")
    );
  }

  if (!data?.length) {
    return box.append(
      el("p", "Aucune demande pour le moment.", "muted")
    );
  }

  data.forEach(item => {
    const card = el("article", "", "history-item");

    card.append(
      el("h4", item.leave_type || "Demande de congé")
    );

    card.append(el(
      "p",
      `${formatDate(item.start_date)} au ${formatDate(item.end_date)}`
    ));

    card.append(el("p", statusLabel(item.status)));

    if (item.comment) {
      card.append(el("p", item.comment));
    }

    box.append(card);
  });
}

/* =========================================================
   ÉCHANGES D'HORAIRES
   ========================================================= */

async function loadExchangeFormOptions() {
  if (!$("myShiftSelect") || !$("colleagueShiftSelect")) return;

  const mySelect = $("myShiftSelect");
  const colleagueSelect = $("colleagueShiftSelect");

  mySelect.replaceChildren(
    new Option("Choisir l'un de mes créneaux", "")
  );

  mySchedules
    .filter(schedule => schedule.work_date >= localDate())
    .forEach(schedule => {
      mySelect.add(new Option(
        `${formatDate(schedule.work_date)} · ${formatTime(schedule.start_time)}–${formatTime(schedule.end_time)}`,
        schedule.id
      ));
    });

  colleagueSelect.replaceChildren(
    new Option("Choisir le créneau d'un collègue", "")
  );

  teamSchedules
    .filter(schedule =>
      schedule.user_id !== currentUser.id &&
      schedule.work_date >= localDate()
    )
    .forEach(schedule => {
      colleagueSelect.add(new Option(
        `${schedule.colleague_name} · ${formatDate(schedule.work_date)} · ${formatTime(schedule.start_time)}–${formatTime(schedule.end_time)}`,
        schedule.id
      ));
    });
}

async function onExchangeSubmit(event) {
  event.preventDefault();

  const myShift = mySchedules.find(
    schedule => schedule.id === $("myShiftSelect").value
  );

  const colleagueShift = teamSchedules.find(
    schedule => schedule.id === $("colleagueShiftSelect").value
  );

  if (!myShift || !colleagueShift) {
    return message(
      "exchangeMessage",
      "Sélectionnez les deux créneaux."
    );
  }

  const { error } = await supabaseClient
    .from(TABLES.exchanges)
    .insert({
      requester_id: currentUser.id,
      colleague_id: colleagueShift.user_id,
      requester_schedule_id: myShift.id,
      colleague_schedule_id: colleagueShift.id,
      comment: $("exchangeComment").value.trim(),
      status: "pending_colleague"
    });

  if (error) {
    return message(
      "exchangeMessage",
      `Demande impossible : ${error.message}`
    );
  }

  $("exchangeForm").reset();

  message(
    "exchangeMessage",
    "Demande envoyée au collègue.",
    "success"
  );

  await loadExchanges();
}

async function loadExchanges() {
  const box = $("exchangeHistory");
  if (!box || !currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.exchanges)
    .select("*")
    .or(
      `requester_id.eq.${currentUser.id},colleague_id.eq.${currentUser.id}`
    )
    .order("created_at", { ascending: false });

  box.replaceChildren();

  if (error) {
    return box.append(
      el("p", `Erreur : ${error.message}`, "muted")
    );
  }

  if (!data?.length) {
    return box.append(
      el("p", "Aucune demande d'échange.", "muted")
    );
  }

  data.forEach(request => {
    const card = el("article", "", "history-item");

    card.append(
      el("p", `Statut : ${statusLabel(request.status)}`)
    );

    if (request.comment) {
      card.append(el("p", request.comment));
    }

    box.append(card);
  });
}

/* =========================================================
   ADMINISTRATION : DEMANDES D'ACCÈS
   ========================================================= */

async function loadAccessRequests() {
  if (!isAdmin() || !$("accessRequests")) return;

  const box = $("accessRequests");
  box.replaceChildren();

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select('id, nom_complet, statut');

  if (error) {
    return box.append(
      el("p", `Erreur : ${error.message}`, "muted")
    );
  }

  const pendingProfiles = (data || []).filter(profile =>
    isPending(profile.statut)
  );

  if (!pendingProfiles.length) {
    return box.append(
      el("p", "Aucune demande en attente.", "muted")
    );
  }

  pendingProfiles.forEach(profile => {
    const card = el("article", "", "request-card");

    card.append(
      el("h3", profile.nom_complet || "Collaborateur")
    );

    card.append(
      el("p", "Compte en attente de validation")
    );

    const button = el("button", "Autoriser l'accès");
    button.className = "approve-button";
    button.type = "button";

    button.addEventListener("click", async () => {
      const { error } = await supabaseClient
        .from(TABLES.profiles)
        .update({ statut: "approuvé" })
        .eq("id", profile.id);

      if (error) {
        return notify(`Erreur : ${error.message}`);
      }

      notify("Accès autorisé.");

      await loadAccessRequests();
      await loadAdminEmployees();
    });

    card.append(button);
    box.append(card);
  });
}

/* =========================================================
   ADMINISTRATION : ÉCHANGES
   ========================================================= */

async function loadAdminExchanges() {
  if (!isAdmin() || !$("adminExchangeRequests")) return;

  const box = $("adminExchangeRequests");

  box.replaceChildren(
    el(
      "p",
      "La gestion avancée des échanges nécessite une fonction SQL dédiée.",
      "muted"
    )
  );
}

console.log("SMART COLLABORATEUR chargé.");
