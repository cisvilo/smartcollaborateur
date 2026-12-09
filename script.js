
/* =====================================================
   SMART COLLABORATEUR
   SCRIPT PRINCIPAL
   LA MAISON BLEUE - SAINT-ANDRÉ
===================================================== */


/* =====================================================
   1. CONFIGURATION SUPABASE
===================================================== */

const SUPABASE_URL = "https://xtqmwvmjzthtpkcakudl.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_sx20iwBdH4jGqBGjpgOSYQ_5J0-xBO9";

let supabaseClient = null;

let currentUser = null;
let currentProfile = null;
let mySchedules = [];
let teamSchedules = [];
let liveClockTimer = null;


/* =====================================================
   2. OUTILS GÉNÉRAUX
===================================================== */

function $(id) {
  return document.getElementById(id);
}

function show(id) {
  $(id)?.classList.remove("hidden");
}

function hide(id) {
  $(id)?.classList.add("hidden");
}

function message(id, text, type = "error") {
  const element = $(id);

  if (!element) {
    console.log(text);
    return;
  }

  element.textContent = text;
  element.classList.remove("message-success", "message-error");

  if (type === "success") {
    element.classList.add("message-success");
    element.style.color = "#16803c";
  } else if (type === "info") {
    element.style.color = "#2457a6";
  } else {
    element.classList.add("message-error");
    element.style.color = "#c62828";
  }
}

function notify(text) {
  alert(text);
}

function formatDate(date) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function parseScheduleDate(value) {
  if (!value) return new Date(NaN);

  const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatScheduleHours(minutes) {
  const safeMinutes = Math.max(0, Number(minutes) || 0);
  const hours = Math.floor(safeMinutes / 60);
  const remaining = safeMinutes % 60;

  return remaining
    ? `${hours} h ${remaining} min`
    : `${hours} h`;
}

function createCell(tag, value, className = "") {
  const element = document.createElement(tag);
  element.textContent = String(value ?? "");

  if (className) element.className = className;

  return element;
}


/* =====================================================
   3. INITIALISATION SUPABASE
===================================================== */

function initializeSupabase() {
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error(
      "La bibliothèque Supabase ne se charge pas. Vérifie le script CDN dans index.html."
    );
  }

  supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );

  console.log("Supabase initialisé.");
}


/* =====================================================
   4. AFFICHAGE DES PAGES
===================================================== */

function showLogin() {
  show("loginPage");
  hide("registerPage");
  hide("app");
}

function showRegister() {
  hide("loginPage");
  show("registerPage");
  hide("app");
}

function showApplication() {
  hide("loginPage");
  hide("registerPage");
  show("app");

  openSection("home");
  startLiveClock();
}


/* =====================================================
   5. CONNEXION
===================================================== */

async function onLogin(event) {
  event.preventDefault();

  const email = $("email")?.value.trim().toLowerCase();
  const password = $("password")?.value;
  const button = $("loginForm")?.querySelector('button[type="submit"]');

  if (!supabaseClient) {
    message("loginMessage", "Connexion impossible : Supabase n'est pas initialisé.");
    return;
  }

  if (!email || !password) {
    message("loginMessage", "Saisis ton adresse e-mail et ton mot de passe.");
    return;
  }

  if (button) button.disabled = true;

  message("loginMessage", "Connexion en cours...", "info");

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    if (!data.user) {
      throw new Error("Aucun utilisateur retourné par Supabase.");
    }

    currentUser = data.user;

    // Profil salarié par défaut : aucune table profiles obligatoire.
    currentProfile = {
      id: data.user.id,
      email: data.user.email,
      full_name:
        data.user.user_metadata?.full_name ||
        data.user.email ||
        "Collaborateur",
      role: "salarié",
      status: "authentifié"
    };

    displayProfile();
    showApplication();

    message("loginMessage", "Connexion réussie.", "success");
    $("loginForm")?.reset();

    // Les données complémentaires sont chargées séparément.
    // Elles ne doivent jamais empêcher l'ouverture de l'application.
    loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR CONNEXION :", error);

    message(
      "loginMessage",
      "Connexion impossible : " + (error.message || "Erreur inconnue.")
    );

  } finally {
    if (button) button.disabled = false;
  }
}


/* =====================================================
   6. CRÉATION DE COMPTE
===================================================== */

async function onRegister(event) {
  event.preventDefault();

  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim().toLowerCase();
  const password = $("registerPassword")?.value;
  const button = $("registerForm")?.querySelector('button[type="submit"]');

  if (!name || !email || !password) {
    message("registerMessage", "Veuillez remplir tous les champs.");
    return;
  }

  if (password.length < 8) {
    message("registerMessage", "Le mot de passe doit contenir au moins 8 caractères.");
    return;
  }

  if (button) button.disabled = true;
  message("registerMessage", "Création du compte en cours...", "info");

  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: name
        }
      }
    });

    if (error) throw error;

    $("registerForm")?.reset();

    message(
      "registerMessage",
      data.session
        ? "Compte créé. Vous pouvez accéder à votre espace."
        : "Demande envoyée. Consultez votre boîte e-mail pour confirmer votre inscription.",
      "success"
    );

  } catch (error) {
    console.error("ERREUR INSCRIPTION :", error);
    message("registerMessage", "Création impossible : " + error.message);

  } finally {
    if (button) button.disabled = false;
  }
}


/* =====================================================
   7. PROFIL UTILISATEUR
   TABLE profiles FACULTATIVE
===================================================== */

async function loadCurrentProfile() {
  if (!currentUser || !supabaseClient) return;

  // On conserve le profil Auth par défaut.
  // L'absence de la table profiles ne bloque pas l'accès.
  const authProfile = {
    id: currentUser.id,
    email: currentUser.email,
    full_name:
      currentUser.user_metadata?.full_name ||
      currentUser.email ||
      "Collaborateur",
    role: "salarié",
    status: "authentifié"
  };

  currentProfile = authProfile;
  displayProfile();

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id, nom_complet, rôle, statut")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) {
      console.warn("Profil Supabase non disponible :", error.message);
      return;
    }

    if (data) {
      const status = String(data.statut || "").trim().toLowerCase();

      // Si un statut est renseigné, on vérifie qu'il est autorisé.
      const acceptedStatuses = [
        "approved",
        "validé",
        "valide",
        "actif",
        "active",
        "authentifié"
      ];

      if (status && !acceptedStatuses.includes(status)) {
        await supabaseClient.auth.signOut();

        currentUser = null;
        currentProfile = null;

        showLogin();
        message(
          "loginMessage",
          "Votre compte est en attente de validation par la direction."
        );
        return;
      }

      currentProfile = {
        id: currentUser.id,
        email: currentUser.email,
        full_name:
          data.nom_complet ||
          authProfile.full_name,
        role: data.rôle || "salarié",
        status: data.statut || "authentifié"
      };

      displayProfile();
    }

  } catch (error) {
    console.warn("Chargement du profil ignoré :", error.message);
  }

  // Ces chargements sont indépendants du profil.
  await loadMySchedules();
  await refreshPunchStatus();
}


/* =====================================================
   8. AFFICHAGE DU PROFIL
===================================================== */

function displayProfile() {
  if (!currentProfile) return;

  const name = currentProfile.full_name || "Collaborateur";

  if ($("profileName")) {
    $("profileName").textContent = "Nom : " + name;
  }

  if ($("profileEmail")) {
    $("profileEmail").textContent = "E-mail : " + (currentProfile.email || "");
  }

  if ($("profileRole")) {
    $("profileRole").textContent = "Fonction : " + (currentProfile.role || "Salarié");
  }

  if ($("userDisplay")) {
    $("userDisplay").textContent = name;
  }

  const isAdmin =
    String(currentProfile.role || "").trim().toLowerCase() === "admin";

  if (isAdmin) show("adminMenu");
  else hide("adminMenu");
}


/* =====================================================
   9. RESTAURATION DE SESSION
===================================================== */

async function restoreSession() {
  if (!supabaseClient) return;

  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      showLogin();
      return;
    }

    currentUser = data.session.user;

    currentProfile = {
      id: currentUser.id,
      email: currentUser.email,
      full_name:
        currentUser.user_metadata?.full_name ||
        currentUser.email ||
        "Collaborateur",
      role: "salarié",
      status: "authentifié"
    };

    displayProfile();
    showApplication();

    await loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR RESTAURATION SESSION :", error);
    showLogin();
    message("loginMessage", "Impossible de restaurer votre session : " + error.message);
  }
}


/* =====================================================
   10. DÉCONNEXION
===================================================== */

async function logout() {
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;

    currentUser = null;
    currentProfile = null;
    mySchedules = [];
    teamSchedules = [];

    if (liveClockTimer) {
      clearInterval(liveClockTimer);
      liveClockTimer = null;
    }

    $("loginForm")?.reset();
    showLogin();
    message("loginMessage", "Vous êtes déconnecté.", "success");

  } catch (error) {
    console.error("ERREUR DÉCONNEXION :", error);
    notify("Déconnexion impossible : " + error.message);
  }
}


/* =====================================================
   11. NAVIGATION
===================================================== */

const sectionTitles = {
  home: "Mon espace professionnel",
  planning: "Planning & pointeuse",
  team: "Planning collectif",
  leave: "Mes congés et absences",
  exchange: "Échange d'horaires",
  profile: "Mon profil",
  admin: "Administration"
};

function openSection(sectionId) {
  if (sectionId === "admin") {
    const isAdmin =
      String(currentProfile?.role || "").trim().toLowerCase() === "admin";

    if (!isAdmin) {
      notify("Accès réservé à la direction.");
      return;
    }
  }

  document.querySelectorAll(".section").forEach(section => {
    section.classList.add("hidden");
  });

  show(sectionId);

  document.querySelectorAll(".nav-button[data-section]").forEach(button => {
    button.classList.toggle("active", button.dataset.section === sectionId);
  });

  if ($("pageTitle")) {
    $("pageTitle").textContent =
      sectionTitles[sectionId] || "SMART COLLABORATEUR";
  }

  if (sectionId === "planning") {
    updatePunchDate();
    refreshPunchStatus();
  }

  if (sectionId === "team") {
    loadTeamSchedules();
  }
}

function initializeNavigation() {
  document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
      openSection(button.dataset.section);
    });
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
      openSection(button.dataset.go);
    });
  });
}


/* =====================================================
   12. ONGLETS PLANNING
===================================================== */

function initializeTabs() {
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const panelId = button.dataset.tab;

      document.querySelectorAll(".tab-panel").forEach(panel => {
        panel.classList.add("hidden");
      });

      document.querySelectorAll(".tab-button").forEach(tab => {
        tab.classList.remove("active");
      });

      show(panelId);
      button.classList.add("active");

      if (panelId === "punchPanel") {
        updatePunchDate();
        refreshPunchStatus();
      }
    });
  });
}


/* =====================================================
   13. HORLOGE
===================================================== */

function updateClock() {
  if ($("liveClock")) {
    $("liveClock").textContent = formatTime();
  }
}

function startLiveClock() {
  updateClock();

  if (liveClockTimer) clearInterval(liveClockTimer);

  liveClockTimer = setInterval(updateClock, 1000);
}

function updatePunchDate() {
  if ($("punchDateLabel")) {
    $("punchDateLabel").textContent = formatDate(new Date());
  }
}


/* =====================================================
   14. CALCUL DES HORAIRES
===================================================== */

function getScheduleMinutes(schedule) {
  if (!schedule?.heure_debut || !schedule?.heure_fin) return 0;

  const [startHour, startMinute] = schedule.heure_debut.split(":").map(Number);
  const [endHour, endMinute] = schedule.heure_fin.split(":").map(Number);

  let total =
    endHour * 60 + endMinute -
    startHour * 60 - startMinute;

  if (total < 0) total += 24 * 60;

  return Math.max(0, total - Number(schedule.pause_minutes || 0));
}


/* =====================================================
   15. AFFICHAGE DU PLANNING
===================================================== */

function displayScheduleTable(container, schedules, options = {}) {
  if (!container) return;

  const withFilters = options.withFilters !== false;
  container.replaceChildren();

  if (!schedules || schedules.length === 0) {
    container.appendChild(
      createCell("p", "Aucun horaire prévisionnel enregistré.", "muted")
    );
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "schedule-excel-wrapper";

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Rechercher un horaire...";
  search.className = "schedule-filter-input";

  const dayFilter = document.createElement("select");
  dayFilter.className = "schedule-filter-input";

  [
    ["", "Tous les jours"],
    ["1", "Lundi"],
    ["2", "Mardi"],
    ["3", "Mercredi"],
    ["4", "Jeudi"],
    ["5", "Vendredi"]
  ].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    dayFilter.appendChild(option);
  });

  const dateFrom = document.createElement("input");
  dateFrom.type = "date";
  dateFrom.className = "schedule-filter-input";

  const dateTo = document.createElement("input");
  dateTo.type = "date";
  dateTo.className = "schedule-filter-input";

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Réinitialiser";
  reset.className = "schedule-reset-button";

  const filterBar = document.createElement("div");
  filterBar.className = "schedule-filter-bar";
  filterBar.append(search, dayFilter, dateFrom, dateTo, reset);

  if (withFilters) wrapper.appendChild(filterBar);

  const resultCount = document.createElement("p");
  resultCount.className = "schedule-result-count";

  const tableContainer = document.createElement("div");
  tableContainer.className = "schedule-table-scroll";

  const table = document.createElement("table");
  table.className = "schedule-excel-table";

  const columns = [
    { key: "date_jour", label: "Date" },
    { key: "jour", label: "Jour" },
    { key: "heure_debut", label: "Début" },
    { key: "heure_fin", label: "Fin" },
    { key: "pause_minutes", label: "Pause" },
    { key: "duree", label: "Durée prévue" }
  ];

  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");

  let sortColumn = "date_jour";
  let sortDirection = 1;

  columns.forEach(column => {
    const th = document.createElement("th");
    const sortButton = document.createElement("button");

    sortButton.type = "button";
    sortButton.className = "schedule-sort-button";
    sortButton.textContent = column.label + " ↕";

    sortButton.addEventListener("click", () => {
      if (sortColumn === column.key) {
        sortDirection *= -1;
      } else {
        sortColumn = column.key;
        sortDirection = 1;
      }
      renderRows();
    });

    th.appendChild(sortButton);
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  table.appendChild(tbody);

  function getValue(schedule, key) {
    if (key === "jour") return parseScheduleDate(schedule.date_jour).getDay();
    if (key === "duree") return getScheduleMinutes(schedule);
    return schedule[key] ?? "";
  }

  function renderRows() {
    tbody.replaceChildren();

    let results = [...schedules];

    if (withFilters) {
      const query = search.value.trim().toLowerCase();

      results = results.filter(schedule => {
        const date = parseScheduleDate(schedule.date_jour);
        const weekday = date.toLocaleDateString("fr-FR", { weekday: "long" });

        const searchable =
          `${schedule.date_jour} ${weekday} ${schedule.heure_debut} ` +
          `${schedule.heure_fin} ${schedule.pause_minutes}`;

        return (
          searchable.toLowerCase().includes(query) &&
          (!dayFilter.value || date.getDay() === Number(dayFilter.value)) &&
          (!dateFrom.value || schedule.date_jour >= dateFrom.value) &&
          (!dateTo.value || schedule.date_jour <= dateTo.value)
        );
      });
    }

    results.sort((a, b) => {
      const first = getValue(a, sortColumn);
      const second = getValue(b, sortColumn);

      if (first < second) return -1 * sortDirection;
      if (first > second) return 1 * sortDirection;
      return 0;
    });

    if (results.length === 0) {
      const row = document.createElement("tr");
      const cell = createCell("td", "Aucun résultat pour ces filtres.");
      cell.colSpan = 6;
      row.appendChild(cell);
      tbody.appendChild(row);
    }

    results.forEach(schedule => {
      const row = document.createElement("tr");
      const date = parseScheduleDate(schedule.date_jour);

      const dateLabel = date.toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });

      const dayLabel = date.toLocaleDateString("fr-FR", {
        weekday: "long"
      });

      const values = [
        dateLabel,
        dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1),
        String(schedule.heure_debut || "").slice(0, 5),
        String(schedule.heure_fin || "").slice(0, 5),
        `${schedule.pause_minutes ?? 0} min`,
        formatScheduleHours(getScheduleMinutes(schedule))
      ];

      values.forEach((value, index) => {
        const cell = createCell("td", value);

        if (index === 5) cell.className = "schedule-duration";
        if (index === 2 || index === 3) cell.className = "schedule-time";

        row.appendChild(cell);
      });

      tbody.appendChild(row);
    });

    if (withFilters) {
      resultCount.textContent =
        `${results.length} résultat(s) sur ${schedules.length}`;
    }
  }

  if (withFilters) {
    [search, dayFilter, dateFrom, dateTo].forEach(input => {
      input.addEventListener("input", renderRows);
      input.addEventListener("change", renderRows);
    });

    reset.addEventListener("click", () => {
      search.value = "";
      dayFilter.value = "";
      dateFrom.value = "";
      dateTo.value = "";
      renderRows();
    });

    wrapper.appendChild(resultCount);
  }

  tableContainer.appendChild(table);
  wrapper.appendChild(tableContainer);
  container.appendChild(wrapper);

  renderRows();
}


/* =====================================================
   16. CHARGEMENT DU PLANNING PERSONNEL
===================================================== */

async function loadMySchedules() {
  if (!currentUser || !supabaseClient) return;

  const personalContainer = $("mySchedule");
  const homeContainer = $("homeSchedule");

  if (personalContainer) personalContainer.textContent = "Chargement de votre planning...";
  if (homeContainer) homeContainer.textContent = "Chargement...";

  try {
    const { data, error } = await supabaseClient
      .from("plannings_personnels")
      .select("id, date_jour, heure_debut, heure_fin, pause_minutes")
      .eq("user_id", currentUser.id)
      .order("date_jour", { ascending: true });

    if (error) throw error;

    mySchedules = data || [];

    displayScheduleTable(personalContainer, mySchedules);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const upcoming = mySchedules.filter(schedule => {
      return parseScheduleDate(schedule.date_jour) >= today;
    });

    displayScheduleTable(
      homeContainer,
      upcoming.slice(0, 5),
      { withFilters: false }
    );

    const monday = new Date(today);
    const weekday = monday.getDay();

    monday.setDate(monday.getDate() - (weekday === 0 ? 6 : weekday - 1));

    const nextMonday = new Date(monday);
    nextMonday.setDate(nextMonday.getDate() + 7);

    const weeklyMinutes = mySchedules
      .filter(schedule => {
        const date = parseScheduleDate(schedule.date_jour);
        return date >= monday && date < nextMonday;
      })
      .reduce((total, schedule) => total + getScheduleMinutes(schedule), 0);

    if ($("homePlannedHours")) {
      $("homePlannedHours").textContent = formatScheduleHours(weeklyMinutes);
    }

  } catch (error) {
    console.error("ERREUR PLANNING :", error);

    if (personalContainer) {
      personalContainer.textContent =
        "Impossible de charger votre planning : " + error.message;
    }

    if (homeContainer) {
      homeContainer.textContent = "Impossible de charger votre planning.";
    }

    if ($("homePlannedHours")) $("homePlannedHours").textContent = "—";
  }
}


/* =====================================================
   17. PLANNING COLLECTIF
===================================================== */

async function loadTeamSchedules() {
  const container = $("teamSchedule");
  if (!container) return;

  container.replaceChildren();

  container.appendChild(
    createCell(
      "p",
      "Le planning collectif nécessite une table partagée et les autorisations de lecture correspondantes.",
      "muted"
    )
  );
}


/* =====================================================
   18. POINTEUSE
===================================================== */

function getTodayPunchRange() {
  const now = new Date();

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  return {
    start: start.toISOString(),
    end: end.toISOString()
  };
}

async function getTodayPunches() {
  if (!currentUser) throw new Error("Vous devez être connecté.");

  const { start, end } = getTodayPunchRange();

  const { data, error } = await supabaseClient
    .from("pointages")
    .select("id, user_id, type_pointage, pointe_at")
    .eq("user_id", currentUser.id)
    .gte("pointe_at", start)
    .lt("pointe_at", end)
    .order("pointe_at", { ascending: true });

  if (error) throw error;

  return data || [];
}

function getPunchLabel(type) {
  const labels = {
    arrivee: "Arrivée",
    debut_pause: "Début de pause",
    fin_pause: "Reprise",
    depart: "Départ"
  };

  return labels[type] || type;
}

function calculateActualMinutes(punches) {
  let total = 0;
  let workStart = null;

  punches.forEach(punch => {
    const time = new Date(punch.pointe_at);

    if (punch.type_pointage === "arrivee" ||
        punch.type_pointage === "fin_pause") {
      workStart = time;
    }

    if (punch.type_pointage === "debut_pause" ||
        punch.type_pointage === "depart") {
      if (workStart) {
        total += Math.max(0, time - workStart) / 60000;
        workStart = null;
      }
    }
  });

  if (workStart) {
    total += Math.max(0, Date.now() - workStart) / 60000;
  }

  return Math.floor(total);
}

function updatePunchButtons(punches) {
  const last = punches.length
    ? punches[punches.length - 1].type_pointage
    : null;

  if ($("clockInButton")) $("clockInButton").disabled = last !== null;

  if ($("breakStartButton")) {
    $("breakStartButton").disabled =
      !["arrivee", "fin_pause"].includes(last);
  }

  if ($("breakEndButton")) {
    $("breakEndButton").disabled = last !== "debut_pause";
  }

  if ($("clockOutButton")) {
    $("clockOutButton").disabled =
      !["arrivee", "fin_pause"].includes(last);
  }

  if (last === "depart") {
    if ($("breakStartButton")) $("breakStartButton").disabled = true;
    if ($("breakEndButton")) $("breakEndButton").disabled = true;
    if ($("clockOutButton")) $("clockOutButton").disabled = true;
  }
}

function displayTodayPunches(punches) {
  const container = $("todayPunchSummary");
  if (!container) return;

  container.replaceChildren();

  if (!punches.length) {
    container.appendChild(
      createCell("p", "Aucun pointage enregistré aujourd'hui.", "muted")
    );
  } else {
    punches.forEach(punch => {
      const line = document.createElement("div");
      line.className = "punch-line";

      const label = createCell("span", getPunchLabel(punch.type_pointage));
      const time = new Date(punch.pointe_at).toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit"
      });

      line.append(label, createCell("strong", time));
      container.appendChild(line);
    });
  }

  const total = calculateActualMinutes(punches);
  const totalLine = document.createElement("div");
  totalLine.className = "punch-line";

  totalLine.append(
    createCell("span", "Temps de travail calculé"),
    createCell("strong", formatScheduleHours(total))
  );

  container.appendChild(totalLine);

  if ($("homeActualHours")) {
    $("homeActualHours").textContent = formatScheduleHours(total);
  }
}

function updatePunchStatus(punches) {
  displayTodayPunches(punches);
  updatePunchButtons(punches);
}

async function refreshPunchStatus() {
  if (!currentUser) return;

  try {
    const punches = await getTodayPunches();
    updatePunchStatus(punches);
  } catch (error) {
    console.error("ERREUR POINTAGES :", error);
    message("punchMessage", "Erreur de chargement des pointages : " + error.message);
  }
}

function isPunchActionAllowed(punches, action) {
  if (punches.length === 0) return action === "arrivee";

  const last = punches[punches.length - 1].type_pointage;

  if (last === "arrivee") {
    return action === "debut_pause" || action === "depart";
  }

  if (last === "debut_pause") return action === "fin_pause";

  if (last === "fin_pause") {
    return action === "debut_pause" || action === "depart";
  }

  return false;
}

async function registerPunch(action, button) {
  if (!currentUser) {
    message("punchMessage", "Vous devez être connecté pour pointer.");
    return;
  }

  if (button) button.disabled = true;
  message("punchMessage", "Enregistrement en cours...", "info");

  try {
    const punches = await getTodayPunches();

    if (!isPunchActionAllowed(punches, action)) {
      message("punchMessage", "Cette action n'est pas autorisée dans l'ordre actuel.");
      updatePunchButtons(punches);
      return;
    }

    const { error } = await supabaseClient
      .from("pointages")
      .insert({
        user_id: currentUser.id,
        type_pointage: action
      });

    if (error) throw error;

    await refreshPunchStatus();

    message(
      "punchMessage",
      getPunchLabel(action) + " enregistrée à " +
      new Date().toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit"
      }) + ".",
      "success"
    );

  } catch (error) {
    console.error("ERREUR POINTEUSE :", error);
    message("punchMessage", "Impossible d'enregistrer : " + error.message);

  } finally {
    await refreshPunchStatus();
  }
}

function initializePunchButtons() {
  $("clockInButton")?.addEventListener("click", event => {
    registerPunch("arrivee", event.currentTarget);
  });

  $("breakStartButton")?.addEventListener("click", event => {
    registerPunch("debut_pause", event.currentTarget);
  });

  $("breakEndButton")?.addEventListener("click", event => {
    registerPunch("fin_pause", event.currentTarget);
  });

  $("clockOutButton")?.addEventListener("click", event => {
    registerPunch("depart", event.currentTarget);
  });
}


/* =====================================================
   19. DEMANDES DE CONGÉS
===================================================== */

function initializeLeaveForm() {
  $("leaveForm")?.addEventListener("submit", event => {
    event.preventDefault();

    const start = $("leaveStart")?.value;
    const end = $("leaveEnd")?.value;

    if (!start || !end) {
      message("leaveMessage", "Veuillez renseigner les deux dates.");
      return;
    }

    if (end < start) {
      message("leaveMessage", "La date de fin doit être postérieure à la date de début.");
      return;
    }

    message(
      "leaveMessage",
      "Les dates sont valides. L'envoi nécessite encore la table Supabase des demandes de congés.",
      "info"
    );
  });
}


/* =====================================================
   20. ÉCHANGES D'HORAIRES
===================================================== */

function initializeExchangeForm() {
  $("exchangeForm")?.addEventListener("submit", event => {
    event.preventDefault();

    if (!$("myShiftSelect")?.value) {
      message("exchangeMessage", "Veuillez sélectionner votre créneau.");
      return;
    }

    if (!$("colleagueShiftSelect")?.value) {
      message("exchangeMessage", "Veuillez sélectionner le créneau du collègue.");
      return;
    }

    message(
      "exchangeMessage",
      "Les créneaux sont sélectionnés. L'envoi nécessite encore les tables Supabase des échanges.",
      "info"
    );
  });
}


/* =====================================================
   21. COMPARAISON PRÉVU / RÉEL
===================================================== */

function initializeComparison() {
  $("refreshComparisonButton")?.addEventListener("click", () => {
    const container = $("comparisonRows");

    if (container) {
      container.replaceChildren();

      const row = document.createElement("tr");
      const cell = createCell(
        "td",
        "La comparaison détaillée nécessite le calcul des pointages sur chaque journée."
      );

      cell.colSpan = 7;
      row.appendChild(cell);
      container.appendChild(row);
    }

    if ($("comparisonTotal")) {
      $("comparisonTotal").textContent =
        "Les heures pointées du jour sont calculées dans la rubrique Pointeuse.";
    }
  });
}


/* =====================================================
   22. INITIALISATION DE L'APPLICATION
===================================================== */

function initializeApp() {
  console.log("SMART COLLABORATEUR : démarrage");

  try {
    initializeSupabase();
  } catch (error) {
    console.error("ERREUR SUPABASE :", error);
    showLogin();
    message("loginMessage", error.message);
    return;
  }

  // Connexion et inscription
  $("loginForm")?.addEventListener("submit", onLogin);
  $("registerForm")?.addEventListener("submit", onRegister);

  // Boutons principaux
  $("logoutButton")?.addEventListener("click", logout);
  $("showRegisterButton")?.addEventListener("click", showRegister);
  $("backToLoginButton")?.addEventListener("click", showLogin);

  // Modules
  initializeNavigation();
  initializeTabs();
  initializePunchButtons();
  initializeLeaveForm();
  initializeExchangeForm();
  initializeComparison();

  showLogin();

  // La restauration de session ne bloque pas l'initialisation.
  restoreSession().catch(error => {
    console.error("ERREUR RESTAURATION :", error);
    showLogin();
    message("loginMessage", "Erreur de restauration : " + error.message);
  });

  console.log("SMART COLLABORATEUR : prêt");
}


/* =====================================================
   23. DÉMARRAGE SÉCURISÉ
===================================================== */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}

