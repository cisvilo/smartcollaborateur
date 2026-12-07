
/* =========================================================
   SMART COLLABORATEUR - LA MAISON BLEUE
   Connexion + profils + planning prévisionnel + administration
   ========================================================= */

const SUPABASE_URL = "https://xtqmwvmjzthtpkcakudl.supabase.co";
const SUPABASE_KEY = "sb_publishable_sx20iwBd4HjGqBGjpgOSYQ_5J0-xBO9";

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
  node.className = `message ${type === "success" ? "message-success" : "message-error"}`;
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
  let duration = timeMinutes(row.end_time) - timeMinutes(row.start_time);
  if (duration < 0) duration += 1440;
  return Math.max(0, duration - Number(row.break_minutes ?? 60));
}

function statusLabel(status) {
  return ({
    pending: "En attente",
    pending_colleague: "En attente du collègue",
    pending_admin: "En attente de la direction",
    accepted: "Acceptée par le collègue",
    approved: "Validée",
    rejected: "Refusée"
  })[status] || status || "Non renseigné";
}

function isAdmin() {
  return currentProfile?.role === "admin" &&
         currentProfile?.status === "approved";
}

/* =========================================================
   DÉMARRAGE ET NAVIGATION
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  $("showRegisterButton")?.addEventListener("click", showRegister);
  $("backToLoginButton")?.addEventListener("click", showLogin);
  $("logoutButton")?.addEventListener("click", logout);

  document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => showSection(button.dataset.section));
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => showSection(button.dataset.go));
  });

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => showTab(button.dataset.tab));
  });

  $("loginForm")?.addEventListener("submit", onLogin);
  $("registerForm")?.addEventListener("submit", onRegister);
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
  document.querySelectorAll("[data-tab]").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tabId);
  });

  document.querySelectorAll(".tab-panel").forEach(p => {
    p.classList.toggle("hidden", p.id !== tabId);
  });

  if (tabId === "comparisonPanel") loadComparison();
  if (tabId === "punchPanel") loadTodayPunch();
}

async function showSection(section) {
  const sections = [
    "home", "planning", "team", "leave",
    "exchange", "profile", "admin"
  ];

  sections.forEach(id => setVisible(id, id === section));

  document.querySelectorAll("[data-section]").forEach(b => {
    b.classList.toggle("active", b.dataset.section === section);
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

  $("pageTitle").textContent = titles[section] || "SMART COLLABORATEUR";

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

  if (section === "leave") await loadLeaves();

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

  message("loginMessage", "Connexion en cours…", "success");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    return message("loginMessage", "Connexion impossible : vérifiez votre adresse e-mail et votre mot de passe.");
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
    return message("registerMessage", "Le mot de passe doit contenir au moins 8 caractères.");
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
  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select("id, full_name, role, status")
    .eq("id", currentUser.id)
    .single();

  if (error || !data) {
    await supabaseClient.auth.signOut();
    currentUser = null;
    showLogin();

    return message(
      "loginMessage",
      "Profil introuvable. Vérifiez que votre ligne existe dans la table profiles."
    );
  }

  currentProfile = data;

  if (data.status !== "approved") {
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

  $("userDisplay").textContent = `Bonjour, ${name}`;
  $("profileName").textContent = `Nom : ${name}`;
  $("profileEmail").textContent = `Adresse e-mail : ${currentUser.email}`;

  $("profileRole").textContent =
    `Fonction : ${isAdmin() ? "Administrateur" : "Collaborateur"}`;

  setVisible("adminMenu", isAdmin());

  await showSection("home");
  startLiveClock();
}

async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) return notify("Impossible de vous déconnecter.");

  currentUser = null;
  currentProfile = null;

  if (liveClockTimer) clearInterval(liveClockTimer);

  showLogin();
}

async function restoreSession() {
  const { data } = await supabaseClient.auth.getSession();

  if (!data.session) return showLogin();

  currentUser = data.session.user;
  await loadCurrentProfile();
}

supabaseClient.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    showLogin();
  }
});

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
    return box.append(el("p", "Aucun horaire enregistré pour le moment.", "muted"));
  }

  mySchedules.forEach(row => {
    const card = el("article", "", "schedule-row");

    card.append(el("h4", formatDate(row.work_date)));
    card.append(el("span",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
      "schedule-time"
    ));

    card.append(el(
      "p",
      `Pause prévue : ${Number(row.break_minutes ?? 60)} min · Temps prévu : ${formatDuration(plannedMinutes(row))}`
    ));

    if (row.description) card.append(el("p", row.description));

    box.append(card);
  });
}

function renderHomeSchedule() {
  const box = $("homeSchedule");
  if (!box) return;

  box.replaceChildren();

  const upcoming = mySchedules
    .filter(r => r.work_date >= localDate())
    .slice(0, 4);

  if (!upcoming.length) {
    return box.append(el("p", "Aucun horaire à venir n'est enregistré.", "muted"));
  }

  upcoming.forEach(row => {
    const card = el("article", "", "schedule-row");

    card.append(el("h4", formatDate(row.work_date)));
    card.append(el("span",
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
  if (box) box.replaceChildren(el("p", "Chargement du planning collectif…", "muted"));

  const { data, error } = await supabaseClient
    .from(TABLES.schedules)
    .select("id,user_id,work_date,start_time,end_time,description,break_minutes")
    .order("work_date", { ascending: true });

  if (error) {
    console.error(error);
    if (box) box.replaceChildren(
      el("p", `Planning collectif inaccessible : ${error.message}`, "muted")
    );
    teamSchedules = [];
    return;
  }

  const rows = data || [];
  const ids = [...new Set(rows.map(r => r.user_id).filter(Boolean))];

  let profiles = [];

  if (ids.length) {
    const result = await supabaseClient
      .from(TABLES.profiles)
      .select("id,full_name,status")
      .in("id", ids)
      .eq("status", "approved");

    if (!result.error) profiles = result.data || [];
  }

  const names = new Map(
    profiles.map(p => [p.id, p.full_name || "Collaborateur"])
  );

  teamSchedules = rows
    .filter(r => names.has(r.user_id))
    .map(r => ({ ...r, colleague_name: names.get(r.user_id) }));

  if (!box) return;

  box.replaceChildren();

  if (!teamSchedules.length) {
    return box.append(el("p", "Aucun créneau collectif disponible.", "muted"));
  }

  teamSchedules.forEach(row => {
    const card = el("article", "", "team-shift");

    card.append(el("h3", formatDate(row.work_date)));
    card.append(el("p", row.colleague_name, "person"));
    card.append(el("span",
      `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
      "schedule-time"
    ));

    if (row.description) card.append(el("p", row.description, "muted"));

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

  const employeeWrap = el("div", " ");
  const employeeLabel = el("label", "Salarié");
  employeeLabel.htmlFor = "scheduleEmployee";

  const employeeSelect = document.createElement("select");
  employeeSelect.id = "scheduleEmployee";
  employeeSelect.required = true;
  employeeSelect.add(new Option("Chargement des salariés…", ""));

  employeeWrap.replaceChildren(employeeLabel, employeeSelect);
  grid.append(employeeWrap);

  addField("Date du travail", "scheduleDate", "date");
  addField("Heure de début", "scheduleStart", "time");
  addField("Heure de fin", "scheduleEnd", "time");
  addField("Durée de pause (minutes)", "scheduleBreak", "number", true);

  const descriptionWrap = el("div", "");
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
  firstCard?.after(card);

  form.addEventListener("submit", saveAdminSchedule);
}

async function loadAdminEmployees() {
  if (!isAdmin()) return;

  const select = $("scheduleEmployee");
  if (!select) return;

  select.replaceChildren(new Option("Chargement…", ""));

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select("id,full_name")
    .eq("status", "approved")
    .order("full_name");

  if (error) {
    select.replaceChildren(new Option("Erreur de chargement des salariés", ""));
    return message("scheduleMessage", `Impossible de charger les salariés : ${error.message}`);
  }

  select.replaceChildren(new Option("Choisir un salarié", ""));

  (data || []).forEach(profile => {
    select.add(new Option(profile.full_name || "Collaborateur", profile.id));
  });
}

async function saveAdminSchedule(event) {
  event.preventDefault();

  if (!isAdmin()) {
    return message("scheduleMessage", "Vous n'avez pas les droits pour ajouter un planning.");
  }

  const userId = $("scheduleEmployee").value;
  const workDate = $("scheduleDate").value;
  const startTime = $("scheduleStart").value;
  const endTime = $("scheduleEnd").value;
  const breakMinutes = Number($("scheduleBreak").value);
  const description = $("scheduleDescription").value.trim();

  if (!userId || !workDate || !startTime || !endTime) {
    return message("scheduleMessage", "Veuillez remplir le salarié, la date et les horaires.");
  }

  if (startTime === endTime) {
    return message("scheduleMessage", "L'heure de début et l'heure de fin ne peuvent pas être identiques.");
  }

  if (!Number.isInteger(breakMinutes) || breakMinutes < 0) {
    return message("scheduleMessage", "La durée de pause doit être un nombre positif.");
  }

  const button = $("adminScheduleForm").querySelector("button[type=submit]");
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
    return message("scheduleMessage", `Enregistrement impossible : ${error.message}`);
  }

  $("adminScheduleForm").reset();
  $("scheduleBreak").value = 60;

  message("scheduleMessage", "Planning enregistré avec succès.", "success");

  await loadAdminSchedules();
  await loadMySchedules();
  await loadTeamSchedules();
}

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
  const ids = [...new Set(rows.map(r => r.user_id))];

  let profiles = [];

  if (ids.length) {
    const result = await supabaseClient
      .from(TABLES.profiles)
      .select("id,full_name")
      .in("id", ids);

    if (!result.error) profiles = result.data || [];
  }

  const names = new Map(profiles.map(p => [p.id, p.full_name || "Collaborateur"]));

  box.replaceChildren();

  if (!rows.length) {
    return box.append(el("p", "Aucun planning enregistré.", "muted"));
  }

  rows.forEach(row => {
    const item = el("article", "", "history-item");

    item.append(el("h4", names.get(row.user_id) || "Collaborateur"));
    item.append(el("p", formatDate(row.work_date)));
    item.append(el("p", `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`));
    item.append(el("p", `Pause : ${row.break_minutes} minutes`));

    if (row.description) item.append(el("p", row.description));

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
      $("liveClock").textContent = now.toLocaleTimeString("fr-FR");
    }

    if ($("punchDateLabel")) {
      $("punchDateLabel").textContent = `Ma journée du ${formatDate(localDate())}`;
    }
  };

  tick();

  if (liveClockTimer) clearInterval(liveClockTimer);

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
    message("punchMessage", `Pointeuse non disponible : ${error.message}`);
    return;
  }

  renderPunch(data);
}

function renderPunch(p) {
  if (!$("todayPunchSummary")) return;

  const punch = p || {};

  $("clockInButton").disabled = !!punch.clock_in;
  $("breakStartButton").disabled =
    !punch.clock_in || !!punch.break_start || !!punch.break_end || !!punch.clock_out;
  $("breakEndButton").disabled =
    !punch.break_start || !!punch.break_end || !!punch.clock_out;
  $("clockOutButton").disabled =
    !punch.clock_in || !!punch.clock_out ||
    (!!punch.break_start && !punch.break_end);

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
    line.append(el("strong", value
      ? new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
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
    return message("punchMessage", `Pointage impossible : ${error.message}`);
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

  const dates = mySchedules.map(s => s.work_date);

  if (!dates.length) {
    box.replaceChildren();
    const tr = document.createElement("tr");
    const td = el("td", "Aucun planning disponible.");
    td.colSpan = 7;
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
    return message("comparisonTotal", `Erreur : ${error.message}`);
  }

  const punchMap = new Map((data || []).map(p => [p.work_date, p]));

  box.replaceChildren();

  mySchedules.forEach(s => {
    const p = punchMap.get(s.work_date);
    const planned = plannedMinutes(s);

    let actual = null;

    if (p?.clock_in && p?.clock_out) {
      const total = (new Date(p.clock_out) - new Date(p.clock_in)) / 60000;
      const pause = p.break_start && p.break_end
        ? (new Date(p.break_end) - new Date(p.break_start)) / 60000
        : 0;

      actual = Math.max(0, total - pause);
    }

    const diff = actual === null ? null : actual - planned;

    const cells = [
      formatDate(s.work_date),
      formatDuration(planned),
      `${s.break_minutes} min`,
      actual === null ? "Pointage incomplet" : formatDuration(actual),
      diff === null ? "—" : formatDuration(diff),
      diff === null ? "En attente" : diff > 0 ? "Au-dessus du prévu" : diff < 0 ? "En dessous du prévu" : "Conforme"
    ];

    const tr = document.createElement("tr");

    cells.forEach(value => tr.append(el("td", value)));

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
  start.setDate(today.getDate() - ((today.getDay() + 6) % 7));

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const rows = mySchedules.filter(s => {
    const date = new Date(`${s.work_date}T12:00:00`);
    return date >= start && date <= end;
  });

  const planned = rows.reduce((sum, r) => sum + plannedMinutes(r), 0);

  $("homePlannedHours").textContent = formatDuration(planned);
}

/* =========================================================
   CONGÉS
   ========================================================= */

async function onLeaveSubmit(event) {
  event.preventDefault();

  const start = $("leaveStart").value;
  const end = $("leaveEnd").value;

  if (end < start) {
    return message("leaveMessage", "La date de fin doit être postérieure à la date de début.");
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
    return message("leaveMessage", `Impossible d'envoyer la demande : ${error.message}`);
  }

  $("leaveForm").reset();

  message("leaveMessage", "Votre demande a été envoyée.", "success");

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
    return box.append(el("p", `Erreur : ${error.message}`, "muted"));
  }

  if (!data?.length) {
    return box.append(el("p", "Aucune demande pour le moment.", "muted"));
  }

  data.forEach(item => {
    const card = el("article", "", "history-item");

    card.append(el("h4", item.leave_type || "Demande de congé"));
    card.append(el("p", `${formatDate(item.start_date)} au ${formatDate(item.end_date)}`));
    card.append(el("p", statusLabel(item.status)));

    if (item.comment) card.append(el("p", item.comment));

    box.append(card);
  });
}

/* =========================================================
   ÉCHANGES D'HORAIRES
   ========================================================= */

async function loadExchangeFormOptions() {
  if (!$("myShiftSelect") || !$("colleagueShiftSelect")) return;

  const mine = mySchedules;

  const mySelect = $("myShiftSelect");
  const colleagueSelect = $("colleagueShiftSelect");

  mySelect.replaceChildren(new Option("Choisir l'un de mes créneaux", ""));

  mine.filter(s => s.work_date >= localDate()).forEach(s => {
    mySelect.add(new Option(
      `${formatDate(s.work_date)} · ${formatTime(s.start_time)}–${formatTime(s.end_time)}`,
      s.id
    ));
  });

  colleagueSelect.replaceChildren(new Option("Choisir le créneau d'un collègue", ""));

  teamSchedules
    .filter(s => s.user_id !== currentUser.id && s.work_date >= localDate())
    .forEach(s => {
      colleagueSelect.add(new Option(
        `${s.colleague_name} · ${formatDate(s.work_date)} · ${formatTime(s.start_time)}–${formatTime(s.end_time)}`,
        s.id
      ));
    });
}

async function onExchangeSubmit(event) {
  event.preventDefault();

  const myShift = mySchedules.find(s => s.id === $("myShiftSelect").value);
  const colleagueShift = teamSchedules.find(s => s.id === $("colleagueShiftSelect").value);

  if (!myShift || !colleagueShift) {
    return message("exchangeMessage", "Sélectionnez les deux créneaux.");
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
    return message("exchangeMessage", `Demande impossible : ${error.message}`);
  }

  message("exchangeMessage", "Demande envoyée au collègue.", "success");
}

async function loadExchanges() {
  const box = $("exchangeHistory");
  if (!box || !currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.exchanges)
    .select("*")
    .or(`requester_id.eq.${currentUser.id},colleague_id.eq.${currentUser.id}`)
    .order("created_at", { ascending: false });

  box.replaceChildren();

  if (error) {
    return box.append(el("p", `Erreur : ${error.message}`, "muted"));
  }

  if (!data?.length) {
    return box.append(el("p", "Aucune demande d'échange.", "muted"));
  }

  data.forEach(r => {
    const card = el("article", "", "history-item");

    card.append(el("p", `Statut : ${statusLabel(r.status)}`));

    if (r.comment) card.append(el("p", r.comment));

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
    .select("id,full_name,status")
    .eq("status", "pending");

  if (error) {
    return box.append(el("p", `Erreur : ${error.message}`, "muted"));
  }

  if (!data?.length) {
    return box.append(el("p", "Aucune demande en attente.", "muted"));
  }

  data.forEach(profile => {
    const card = el("article", "", "request-card");

    card.append(el("h3", profile.full_name || "Collaborateur"));
    card.append(el("p", "Compte en attente de validation"));

    const button = el("button", "Autoriser l'accès");
    button.className = "approve-button";

    button.addEventListener("click", async () => {
      const { error } = await supabaseClient
        .from(TABLES.profiles)
        .update({ status: "approved" })
        .eq("id", profile.id);

      if (error) return notify(error.message);

      notify("Accès autorisé.");
      await loadAccessRequests();
    });

    card.append(button);
    box.append(card);
  });
}

async function loadAdminExchanges() {
  if (!isAdmin() || !$("adminExchangeRequests")) return;

  const box = $("adminExchangeRequests");
  box.replaceChildren(el("p", "La gestion avancée des échanges nécessite les fonctions SQL correspondantes.", "muted"));
}
