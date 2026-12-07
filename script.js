
/* ==========================================================
   SMART COLLABORATEUR
   Supabase - Connexion - Planning - Pointage - Congés
   Échanges d'horaires - Administration
   ========================================================== */

const SUPABASE_URL = "https://xtqmwvmjzthtpkcakudl.supabase.co";
const SUPABASE_KEY = "sb_publishable_sx20iwBdH4jGqBGjpgOSYQ_5J0-xBO9";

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

const RATES = {
  grossHourly: 12.51,
  netHourlyEstimate: 9.90
};

let currentUser = null;
let currentProfile = null;
let mySchedules = [];
let teamSchedules = [];
let todayPunch = null;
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
  node.className = `message ${
    type === "success" ? "message-success" : "message-error"
  }`;
}

function notify(text) {
  window.alert(text);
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

function formatDuration(minutes) {
  const sign = minutes < 0 ? "−" : "";
  const abs = Math.abs(Math.round(minutes));

  return `${sign}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, "0")}`;
}

function timeMinutes(value) {
  if (!value) return 0;

  const [h, m] = String(value).slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

function elapsedMinutes(start, end) {
  if (!start || !end) return null;

  return Math.max(
    0,
    Math.round(
      (new Date(end).getTime() - new Date(start).getTime()) / 60000
    )
  );
}

function plannedMinutes(row) {
  let duration = timeMinutes(row.end_time) - timeMinutes(row.start_time);

  if (duration < 0) duration += 1440;

  return Math.max(0, duration - Number(row.break_minutes ?? 60));
}

function actualMinutes(punch) {
  if (!punch?.clock_in || !punch?.clock_out) return null;

  const total = elapsedMinutes(punch.clock_in, punch.clock_out);
  const pause = elapsedMinutes(punch.break_start, punch.break_end) ?? 0;

  return Math.max(0, total - pause);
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

function statusClass(status) {
  return [
    "pending",
    "pending_colleague",
    "pending_admin",
    "accepted",
    "approved",
    "rejected"
  ].includes(status) ? status : "pending";
}

/* ==========================================================
   NAVIGATION
   ========================================================== */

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

  $("refreshComparisonButton")?.addEventListener("click", loadComparison);
  $("loginForm")?.addEventListener("submit", onLogin);
  $("registerForm")?.addEventListener("submit", onRegister);
  $("leaveForm")?.addEventListener("submit", onLeaveSubmit);
  $("exchangeForm")?.addEventListener("submit", onExchangeSubmit);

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

  sections.forEach(id => setVisible(id, id === section));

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

  if (section === "leave") {
    await loadLeaves();
  }

  if (section === "exchange") {
    await loadExchangeFormOptions();
    await loadExchanges();
  }

  if (section === "planning") {
    showTab("plannedPanel");
    await loadTodayPunch();
  }

  if (section === "admin") {
    await loadAccessRequests();
    await loadAdminExchanges();
  }
}

/* ==========================================================
   AUTHENTIFICATION
   Colonnes Supabase : nom_complet, rôle, statut
   ========================================================== */

async function onLogin(event) {
  event.preventDefault();

  message("loginMessage", "Connexion en cours…", "success");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    return message(
      "loginMessage",
      "Connexion impossible. Vérifiez votre adresse e-mail et votre mot de passe."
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
      data: {
        nom_complet: name
      }
    }
  });

  if (error) {
    return message("registerMessage", `Erreur : ${error.message}`);
  }

  $("registerForm").reset();

  if (data.user && !data.session) {
    message(
      "registerMessage",
      "Demande enregistrée. Consultez votre e-mail pour confirmer votre adresse. Votre accès devra ensuite être validé par la direction.",
      "success"
    );
  } else {
    message(
      "registerMessage",
      "Votre demande a été enregistrée et doit être validée par la direction.",
      "success"
    );
  }
}

async function loadCurrentProfile() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select("id, nom_complet, rôle, statut")
    .eq("id", currentUser.id)
    .single();

  if (error || !data) {
    await supabaseClient.auth.signOut();
    currentUser = null;
    currentProfile = null;
    showLogin();

    return message(
      "loginMessage",
      "Profil introuvable. Vérifiez que le profil a bien été créé dans Supabase."
    );
  }

  currentProfile = data;

  if (data.statut !== "approved") {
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

  const name = currentProfile.nom_complet || currentUser.email;

  if ($("userDisplay")) {
    $("userDisplay").textContent = `Bonjour, ${name}`;
  }

  if ($("profileName")) {
    $("profileName").textContent = `Nom : ${name}`;
  }

  if ($("profileEmail")) {
    $("profileEmail").textContent = `Adresse e-mail : ${currentUser.email}`;
  }

  const isAdmin = currentProfile["rôle"] === "admin";

  if ($("profileRole")) {
    $("profileRole").textContent =
      `Fonction : ${isAdmin ? "Administrateur" : "Collaborateur"}`;
  }

  setVisible("adminMenu", isAdmin);

  await showSection("home");
  startLiveClock();
}

async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    return notify("Impossible de vous déconnecter.");
  }

  currentUser = null;
  currentProfile = null;

  if (liveClockTimer) {
    clearInterval(liveClockTimer);
  }

  showLogin();
}

async function restoreSession() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error || !data.session) {
    return showLogin();
  }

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

/* ==========================================================
   DATES
   ========================================================== */

function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
}

/* ==========================================================
   PLANNING PERSONNEL
   ========================================================== */

async function loadMySchedules() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.schedules)
    .select("id,user_id,work_date,start_time,end_time,description,break_minutes")
    .eq("user_id", currentUser.id)
    .order("work_date", { ascending: true });

  if (error) {
    console.error("Planning personnel", error);

    if ($("mySchedule")) {
      $("mySchedule").replaceChildren(
        el("p", "Impossible de charger votre planning. Vérifiez les droits Supabase.", "muted")
      );
    }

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

    card.append(
      el(
        "span",
        `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
        "schedule-time"
      )
    );

    card.append(
      el(
        "p",
        `Pause prévue : ${Number(row.break_minutes ?? 60)} min · Temps prévu : ${formatDuration(plannedMinutes(row))}`
      )
    );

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

    card.append(
      el(
        "span",
        `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
        "schedule-time"
      )
    );

    card.append(
      el(
        "p",
        `Pause prévue : ${Number(row.break_minutes ?? 60)} min · ${formatDuration(plannedMinutes(row))} de travail prévu`
      )
    );

    box.append(card);
  });
}

/* ==========================================================
   PLANNING COLLECTIF
   ========================================================== */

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
    console.error("Planning collectif", error);

    if (box) {
      box.replaceChildren(
        el("p", "Le planning collectif n'est pas accessible avec les autorisations actuelles.", "muted")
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
      .select("id,nom_complet,statut")
      .in("id", ids)
      .eq("statut", "approved");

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

  teamSchedules = rows
    .filter(row => names.has(row.user_id))
    .map(row => ({
      ...row,
      colleague_name: names.get(row.user_id)
    }));

  if (!box) return;

  box.replaceChildren();

  if (!teamSchedules.length) {
    box.append(el("p", "Aucun créneau collectif disponible.", "muted"));
  }

  teamSchedules.forEach(row => {
    const card = el("article", "", "team-shift");

    card.append(el("h3", formatDate(row.work_date)));
    card.append(el("p", row.colleague_name, "person"));

    card.append(
      el(
        "span",
        `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`,
        "schedule-time"
      )
    );

    if (row.description) {
      card.append(el("p", row.description, "muted"));
    }

    box.append(card);
  });
}

/* ==========================================================
   POINTEUSE
   ========================================================== */

function startLiveClock() {
  const tick = () => {
    const now = new Date();

    if ($("liveClock")) {
      $("liveClock").textContent = now.toLocaleTimeString("fr-FR");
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
    .select("id,user_id,work_date,clock_in,break_start,break_end,clock_out")
    .eq("user_id", currentUser.id)
    .eq("work_date", localDate())
    .maybeSingle();

  if (error) {
    console.error("Pointage", error);

    message(
      "punchMessage",
      "Pointeuse non configurée ou accès refusé. Vérifiez la table time_punches."
    );

    todayPunch = null;
    renderPunch();
    return;
  }

  todayPunch = data;
  renderPunch();
}

function renderPunch() {
  const p = todayPunch || {};

  const started = !!p.clock_in;
  const breakStarted = !!p.break_start && !p.break_end;
  const finished = !!p.clock_out;

  if ($("clockInButton")) {
    $("clockInButton").disabled = started;
  }

  if ($("breakStartButton")) {
    $("breakStartButton").disabled =
      !started || breakStarted || !!p.break_end || finished;
  }

  if ($("breakEndButton")) {
    $("breakEndButton").disabled = !breakStarted || finished;
  }

  if ($("clockOutButton")) {
    $("clockOutButton").disabled =
      !started || breakStarted || finished;
  }

  const box = $("todayPunchSummary");
  if (!box) return;

  box.replaceChildren();

  const lines = [
    ["Arrivée", p.clock_in],
    ["Début de pause", p.break_start],
    ["Reprise", p.break_end],
    ["Départ", p.clock_out]
  ];

  lines.forEach(([label, value]) => {
    const line = el("div", "", "punch-line");

    line.append(el("span", label));

    line.append(
      el(
        "strong",
        value
          ? new Date(value).toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit"
            })
          : "Non pointé"
      )
    );

    box.append(line);
  });

  if (p.clock_in && p.clock_out) {
    box.append(
      el(
        "p",
        `Temps réel travaillé : ${formatDuration(actualMinutes(p))}`,
        "delta-positive"
      )
    );
  }
}

async function savePunch(field) {
  if (!currentUser) return;

  if (
    field === "break_start" &&
    (!todayPunch?.clock_in ||
      todayPunch.break_start ||
      todayPunch.break_end ||
      todayPunch.clock_out)
  ) {
    return;
  }

  if (
    field === "break_end" &&
    (!todayPunch?.break_start ||
      todayPunch.break_end ||
      todayPunch.clock_out)
  ) {
    return;
  }

  if (
    field === "clock_out" &&
    (!todayPunch?.clock_in ||
      todayPunch.clock_out ||
      (todayPunch.break_start && !todayPunch.break_end))
  ) {
    return message(
      "punchMessage",
      "Terminez ou reprenez votre pause avant de pointer votre départ."
    );
  }

  const { data, error } = await supabaseClient.rpc(
    "record_time_punch",
    {
      punch_action: field,
      work_day: localDate()
    }
  );

  if (error) {
    console.error(error);
    return message(
      "punchMessage",
      `Pointage impossible : ${error.message}`
    );
  }

  todayPunch = data;

  message("punchMessage", "Pointage enregistré.", "success");

  renderPunch();
  await loadComparison();
  updateHomeStats();
}

/* ==========================================================
   COMPARAISON DES HEURES PRÉVUES ET RÉELLES
   ========================================================== */

async function loadComparison() {
  if (!currentUser) return;

  const rowsBox = $("comparisonRows");
  if (!rowsBox) return;

  const dates = mySchedules.map(schedule => schedule.work_date);

  if (!dates.length) {
    rowsBox.replaceChildren();

    const tr = document.createElement("tr");
    const td = el("td", "Aucun planning disponible.", "muted");

    td.colSpan = 7;
    tr.append(td);
    rowsBox.append(tr);

    if ($("comparisonTotal")) {
      $("comparisonTotal").textContent = "";
    }

    return;
  }

  const { data, error } = await supabaseClient
    .from(TABLES.punches)
    .select("work_date,clock_in,break_start,break_end,clock_out")
    .eq("user_id", currentUser.id)
    .in("work_date", dates);

  if (error) {
    console.error(error);

    rowsBox.replaceChildren();

    const tr = document.createElement("tr");
    const td = el(
      "td",
      "Impossible de charger les pointages. Vérifiez la table time_punches et ses autorisations."
    );

    td.colSpan = 7;
    tr.append(td);
    rowsBox.append(tr);

    return;
  }

  const punchMap = new Map(
    (data || []).map(punch => [punch.work_date, punch])
  );

  rowsBox.replaceChildren();

  let plannedTotal = 0;
  let actualTotal = 0;
  let actualKnown = 0;

  mySchedules.forEach(schedule => {
    const punch = punchMap.get(schedule.work_date);
    const planned = plannedMinutes(schedule);

    plannedTotal += planned;

    const actual = punch ? actualMinutes(punch) : null;
    const breakPlanned = Number(schedule.break_minutes ?? 60);

    const breakActual =
      punch?.break_start && punch?.break_end
        ? elapsedMinutes(punch.break_start, punch.break_end)
        : null;

    if (actual !== null) {
      actualTotal += actual;
      actualKnown++;
    }

    const diff = actual === null ? null : actual - planned;

    const tr = document.createElement("tr");

    const cells = [
      formatDate(schedule.work_date),
      `${formatTime(schedule.start_time)}–${formatTime(schedule.end_time)} (${formatDuration(planned)})`,
      `${breakPlanned} min`,
      actual === null ? "Pointage incomplet" : formatDuration(actual),
      breakActual === null ? "—" : `${breakActual} min`,
      diff === null ? "—" : formatDuration(diff),
      actual === null
        ? "En attente du départ"
        : diff > 0
          ? "Au-dessus du prévu"
          : diff < 0
            ? "En dessous du prévu"
            : "Conforme"
    ];

    cells.forEach((value, index) => {
      const td = el("td", value);

      if (index === 5) {
        td.className =
          diff === null
            ? "delta-neutral"
            : diff > 0
              ? "delta-positive"
              : diff < 0
                ? "delta-negative"
                : "delta-neutral";
      }

      tr.append(td);
    });

    rowsBox.append(tr);
  });

  const completeSchedules = mySchedules.filter(schedule => {
    const punch = punchMap.get(schedule.work_date);
    return punch && actualMinutes(punch) !== null;
  });

  const plannedComplete = completeSchedules.reduce(
    (sum, schedule) => sum + plannedMinutes(schedule),
    0
  );

  const totalDiff = actualTotal - plannedComplete;

  if ($("comparisonTotal")) {
    $("comparisonTotal").replaceChildren(
      el("span", "Total prévu : "),
      el("strong", formatDuration(plannedTotal)),
      el(
        "span",
        `Total réel pointé : ${formatDuration(actualTotal)} (${actualKnown} journée(s) complète(s))`
      ),
      el("span", `Écart sur journées complètes : ${formatDuration(totalDiff)}`),
      el(
        "span",
        `Estimation brut : ${(actualTotal / 60 * RATES.grossHourly).toFixed(2).replace(".", ",")} €`
      ),
      el(
        "span",
        `Estimation net : ${(actualTotal / 60 * RATES.netHourlyEstimate).toFixed(2).replace(".", ",")} €`
      )
    );
  }

  updateHomeStats();
}

function updateHomeStats() {
  const weekStart = new Date();
  const day = (weekStart.getDay() + 6) % 7;

  weekStart.setDate(weekStart.getDate() - day);

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  const weekRows = mySchedules.filter(schedule => {
    const date = new Date(`${schedule.work_date}T12:00:00`);
    return date >= weekStart && date <= weekEnd;
  });

  const planned = weekRows.reduce(
    (sum, row) => sum + plannedMinutes(row),
    0
  );

  if ($("homePlannedHours")) {
    $("homePlannedHours").textContent = formatDuration(planned);
  }

  if (!currentUser) return;

  supabaseClient
    .from(TABLES.punches)
    .select("work_date,clock_in,break_start,break_end,clock_out")
    .eq("user_id", currentUser.id)
    .gte("work_date", localDate(weekStart))
    .lte("work_date", localDate(weekEnd))
    .then(({ data, error }) => {
      if (error) return;

      const complete = (data || []).filter(
        punch => actualMinutes(punch) !== null
      );

      const actual = complete.reduce(
        (sum, punch) => sum + actualMinutes(punch),
        0
      );

      const plannedComplete = weekRows
        .filter(schedule =>
          complete.some(punch => punch.work_date === schedule.work_date)
        )
        .reduce((sum, schedule) => sum + plannedMinutes(schedule), 0);

      if ($("homeActualHours")) {
        $("homeActualHours").textContent = formatDuration(actual);
      }

      if ($("homeDifference")) {
        $("homeDifference").textContent =
          formatDuration(actual - plannedComplete);
      }
    });
}

/* ==========================================================
   CONGÉS ET ABSENCES
   ========================================================== */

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

  message("leaveMessage", "Votre demande a été envoyée.", "success");

  await loadLeaves();
}

async function loadLeaves() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from(TABLES.leaves)
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  const box = $("leaveHistory");
  if (!box) return;

  box.replaceChildren();

  if (error) {
    return box.append(
      el("p", "Impossible de charger vos demandes.", "muted")
    );
  }

  if (!data?.length) {
    return box.append(
      el("p", "Aucune demande pour le moment.", "muted")
    );
  }

  data.forEach(item => {
    const card = el("article", "", "history-item");

    card.append(el("h4", item.leave_type || "Demande de congé"));

    card.append(
      el("p", `${formatDate(item.start_date)} au ${formatDate(item.end_date)}`)
    );

    card.append(
      el("span", statusLabel(item.status), `status ${statusClass(item.status)}`)
    );

    if (item.comment) {
      card.append(el("p", item.comment));
    }

    box.append(card);
  });
}

/* ==========================================================
   ÉCHANGES D'HORAIRES
   Sélection de créneaux existants du planning collectif
   ========================================================== */

async function loadExchangeFormOptions() {
  if (!currentUser) return;

  if (!mySchedules.length) {
    const result = await supabaseClient
      .from(TABLES.schedules)
      .select("id,user_id,work_date,start_time,end_time,break_minutes")
      .eq("user_id", currentUser.id)
      .order("work_date");

    if (result.error) {
      return message(
        "exchangeMessage",
        "Impossible de charger vos créneaux."
      );
    }

    mySchedules = result.data || [];
  }

  const mySelect = $("myShiftSelect");
  const colleagueSelect = $("colleagueShiftSelect");

  if (!mySelect || !colleagueSelect) return;

  mySelect.replaceChildren(
    new Option("Choisir l'un de mes créneaux", "")
  );

  mySchedules
    .filter(schedule => schedule.work_date >= localDate())
    .forEach(schedule => {
      mySelect.add(
        new Option(
          `${formatDate(schedule.work_date)} · ${formatTime(schedule.start_time)}–${formatTime(schedule.end_time)}`,
          schedule.id
        )
      );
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
      colleagueSelect.add(
        new Option(
          `${schedule.colleague_name} · ${formatDate(schedule.work_date)} · ${formatTime(schedule.start_time)}–${formatTime(schedule.end_time)}`,
          schedule.id
        )
      );
    });

  const preview = () => {
    const a = mySchedules.find(
      schedule => schedule.id === mySelect.value
    );

    const b = teamSchedules.find(
      schedule => schedule.id === colleagueSelect.value
    );

    const box = $("exchangePreview");
    if (!box) return;

    if (!a || !b) {
      box.classList.add("hidden");
      return;
    }

    box.classList.remove("hidden");

    box.textContent =
      `Vous proposez d'échanger votre créneau du ${formatDate(a.work_date)} (${formatTime(a.start_time)}–${formatTime(a.end_time)}) avec celui de ${b.colleague_name} du ${formatDate(b.work_date)} (${formatTime(b.start_time)}–${formatTime(b.end_time)}).`;
  };

  mySelect.onchange = preview;
  colleagueSelect.onchange = preview;
}

async function onExchangeSubmit(event) {
  event.preventDefault();

  if (!currentUser) return;

  const myShift = mySchedules.find(
    schedule => schedule.id === $("myShiftSelect").value
  );

  const colleagueShift = teamSchedules.find(
    schedule => schedule.id === $("colleagueShiftSelect").value
  );

  if (!myShift || !colleagueShift) {
    return message(
      "exchangeMessage",
      "Sélectionnez un de vos créneaux et un créneau appartenant à un collègue."
    );
  }

  if (
    myShift.user_id !== currentUser.id ||
    colleagueShift.user_id === currentUser.id
  ) {
    return message(
      "exchangeMessage",
      "Les créneaux sélectionnés ne sont pas valides."
    );
  }

  if (myShift.id === colleagueShift.id) {
    return message(
      "exchangeMessage",
      "Vous ne pouvez pas échanger un créneau avec lui-même."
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
      `Demande impossible : ${error.message}. Vérifiez la migration SQL et les droits Supabase.`
    );
  }

  $("exchangeForm").reset();
  $("exchangePreview")?.classList.add("hidden");

  message(
    "exchangeMessage",
    "Demande envoyée au collègue. Les plannings ne changeront qu'après son accord et la validation de la direction.",
    "success"
  );

  await loadExchanges();
}

async function loadExchanges() {
  if (!currentUser) return;

  const box = $("exchangeHistory");
  if (!box) return;

  box.replaceChildren();

  const { data, error } = await supabaseClient
    .from(TABLES.exchanges)
    .select("id,requester_id,colleague_id,requester_schedule_id,colleague_schedule_id,comment,status,created_at")
    .or(`requester_id.eq.${currentUser.id},colleague_id.eq.${currentUser.id}`)
    .order("created_at", { ascending: false });

  if (error) {
    return box.append(
      el("p", "Impossible de charger les échanges. Vérifiez la migration SQL.", "muted")
    );
  }

  if (!data?.length) {
    return box.append(el("p", "Aucune demande d'échange.", "muted"));
  }

  const ids = [
    ...new Set(data.flatMap(row => [row.requester_id, row.colleague_id]))
  ];

  const prof = await supabaseClient
    .from(TABLES.profiles)
    .select("id,nom_complet")
    .in("id", ids);

  const names = new Map(
    (prof.data || []).map(profile => [profile.id, profile.nom_complet])
  );

  const schedIds = [
    ...new Set(
      data.flatMap(row => [
        row.requester_schedule_id,
        row.colleague_schedule_id
      ])
    )
  ];

  const sched = await supabaseClient
    .from(TABLES.schedules)
    .select("id,work_date,start_time,end_time")
    .in("id", schedIds);

  const shifts = new Map(
    (sched.data || []).map(schedule => [schedule.id, schedule])
  );

  data.forEach(row => {
    const card = el("article", "", "history-item");

    const mine = row.requester_id === currentUser.id;

    const otherName =
      names.get(mine ? row.colleague_id : row.requester_id) || "Collègue";

    const a = shifts.get(row.requester_schedule_id);
    const b = shifts.get(row.colleague_schedule_id);

    card.append(el("h4", `Échange avec ${otherName}`));

    if (a) {
      card.append(
        el(
          "p",
          `Créneau proposé : ${formatDate(a.work_date)} · ${formatTime(a.start_time)}–${formatTime(a.end_time)}`
        )
      );
    }

    if (b) {
      card.append(
        el(
          "p",
          `Créneau du collègue : ${formatDate(b.work_date)} · ${formatTime(b.start_time)}–${formatTime(b.end_time)}`
        )
      );
    }

    card.append(
      el("span", statusLabel(row.status), `status ${statusClass(row.status)}`)
    );

    if (row.comment) {
      card.append(el("p", row.comment));
    }

    if (!mine && row.status === "pending_colleague") {
      const actions = el("div", "", "inline-actions");

      const yes = el("button", "Accepter");
      yes.className = "approve-button";
      yes.addEventListener("click", () => respondExchange(row.id, true));

      const no = el("button", "Refuser");
      no.className = "reject-button";
      no.addEventListener("click", () => respondExchange(row.id, false));

      actions.append(yes, no);
      card.append(actions);
    }

    box.append(card);
  });
}

async function respondExchange(id, accepted) {
  const { error } = await supabaseClient.rpc(
    "respond_shift_exchange",
    {
      target_request_id: id,
      accept_request: accepted
    }
  );

  if (error) {
    return notify(`Impossible de répondre : ${error.message}`);
  }

  notify(
    accepted
      ? "Votre accord est enregistré. La direction doit encore valider l'échange."
      : "Vous avez refusé cet échange."
  );

  await loadExchanges();
}

/* ==========================================================
   ADMINISTRATION DES ÉCHANGES
   ========================================================== */

async function loadAdminExchanges() {
  if (currentProfile?.["rôle"] !== "admin") return;

  const box = $("adminExchangeRequests");
  if (!box) return;

  box.replaceChildren();

  const { data, error } = await supabaseClient
    .from(TABLES.exchanges)
    .select("id,requester_id,colleague_id,requester_schedule_id,colleague_schedule_id,comment,status")
    .eq("status", "pending_admin")
    .order("created_at", { ascending: true });

  if (error) {
    return box.append(
      el("p", "Impossible de charger les demandes à valider.", "muted")
    );
  }

  if (!data?.length) {
    return box.append(
      el("p", "Aucun échange en attente de validation.", "muted")
    );
  }

  const ids = [
    ...new Set(data.flatMap(row => [row.requester_id, row.colleague_id]))
  ];

  const prof = await supabaseClient
    .from(TABLES.profiles)
    .select("id,nom_complet")
    .in("id", ids);

  const names = new Map(
    (prof.data || []).map(profile => [profile.id, profile.nom_complet])
  );

  data.forEach(row => {
    const card = el("article", "", "request-card");

    card.append(
      el(
        "h3",
        `${names.get(row.requester_id) || "Collaborateur"} ↔ ${names.get(row.colleague_id) || "Collègue"}`
      ),
      el(
        "p",
        "Le collègue a accepté. Vérifiez les deux créneaux avant validation."
      )
    );

    if (row.comment) {
      card.append(el("p", row.comment));
    }

    const actions = el("div", "", "inline-actions");

    const yes = el("button", "Valider l'échange");
    yes.className = "approve-button";
    yes.addEventListener("click", () => approveExchange(row.id, true));

    const no = el("button", "Refuser");
    no.className = "reject-button";
    no.addEventListener("click", () => approveExchange(row.id, false));

    actions.append(yes, no);
    card.append(actions);
    box.append(card);
  });
}

async function approveExchange(id, approved) {
  const { error } = await supabaseClient.rpc(
    "approve_shift_exchange",
    {
      target_request_id: id,
      approve_request: approved
    }
  );

  if (error) {
    return notify(`Validation impossible : ${error.message}`);
  }

  notify(
    approved
      ? "Échange validé. Les deux plannings ont été mis à jour."
      : "Échange refusé."
  );

  await loadAdminExchanges();
  await loadMySchedules();
  await loadTeamSchedules();
}

/* ==========================================================
   ADMINISTRATION DES COMPTES
   ========================================================== */

async function loadAccessRequests() {
  if (currentProfile?.["rôle"] !== "admin") return;

  const box = $("accessRequests");
  if (!box) return;

  box.replaceChildren();

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select("id,nom_complet,rôle,statut")
    .eq("statut", "pending");

  if (error) {
    return box.append(
      el("p", "Impossible de charger les demandes d'accès.", "muted")
    );
  }

  if (!data?.length) {
    return box.append(
      el("p", "Aucune demande en attente.", "muted")
    );
  }

  data.forEach(profile => {
    const card = el("article", "", "request-card");

    card.append(
      el("h3", profile.nom_complet || "Collaborateur"),
      el("p", "Compte en attente de validation")
    );

    const actions = el("div", "", "inline-actions");

    const yes = el("button", "Autoriser l'accès");
    yes.className = "approve-button";
    yes.addEventListener("click", () => updateAccess(profile.id, true));

    const no = el("button", "Refuser l'accès");
    no.className = "reject-button";
    no.addEventListener("click", () => updateAccess(profile.id, false));

    actions.append(yes, no);
    card.append(actions);
    box.append(card);
  });
}

async function updateAccess(userId, approved) {
  const procedure = approved
    ? "approve_user_access"
    : "reject_user_access";

  const { error } = await supabaseClient.rpc(
    procedure,
    {
      target_user_id: userId
    }
  );

  if (error) {
    return notify(`Action impossible : ${error.message}`);
  }

  notify(
    approved
      ? "Accès autorisé."
      : "Demande refusée."
  );

  await loadAccessRequests();
}

