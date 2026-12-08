
/* =====================================================
   SMART COLLABORATEUR
   SCRIPT PRINCIPAL - VERSION CORRIGÉE
   LA MAISON BLEUE - SAINT-ANDRÉ
===================================================== */


/* =====================================================
   1. CONFIGURATION SUPABASE
===================================================== */

const SUPABASE_URL =
  "https://xtqmwvmjzthtpkcakudl.supabase.co";

const SUPABASE_ANON_KEY =
  "sb_publishable_sx20iwBdH4jGqBGjpgOSYQ_5J0-xBO9";

if (!window.supabase) {
  throw new Error(
    "Supabase JS n'est pas chargé. Vérifie le HTML."
  );
}

if (
  !SUPABASE_URL.startsWith("https://") ||
  !SUPABASE_ANON_KEY.startsWith("sb_publishable_")
) {
  throw new Error("Configuration Supabase incorrecte.");
}

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);


/* =====================================================
   2. VARIABLES GLOBALES
===================================================== */

let currentUser = null;
let currentProfile = null;

let mySchedules = [];
let teamSchedules = [];

let liveClockTimer = null;


/* =====================================================
   3. OUTILS
===================================================== */

function $(id) {
  return document.getElementById(id);
}

function show(elementId) {
  const element = $(elementId);
  if (element) element.classList.remove("hidden");
}

function hide(elementId) {
  const element = $(elementId);
  if (element) element.classList.add("hidden");
}

function message(id, text, type = "error") {
  const element = $(id);

  if (!element) {
    console.log(text);
    return;
  }

  element.textContent = text;

  element.style.color =
    type === "success" ? "#16803c" :
    type === "info" ? "#2457a6" :
    "#c62828";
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
   5. CONNEXION UTILISATEUR
===================================================== */

async function onLogin(event) {
  event.preventDefault();

  const email = $("email")?.value.trim().toLowerCase();
  const password = $("password")?.value;

  if (!email || !password) {
    message(
      "loginMessage",
      "Veuillez saisir votre adresse e-mail et votre mot de passe."
    );
    return;
  }

  message(
    "loginMessage",
    "Connexion en cours...",
    "info"
  );

  const button = $("loginForm")?.querySelector(
    'button[type="submit"]'
  );

  if (button) button.disabled = true;

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    currentUser = data.user;

    await loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR CONNEXION :", error);

    message(
      "loginMessage",
      "Connexion impossible : " + error.message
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

  if (!name || !email || !password) {
    message(
      "registerMessage",
      "Veuillez remplir tous les champs."
    );
    return;
  }

  if (password.length < 8) {
    message(
      "registerMessage",
      "Le mot de passe doit contenir au moins 8 caractères."
    );
    return;
  }

  message(
    "registerMessage",
    "Envoi de la demande...",
    "info"
  );

  try {
    const { data, error } =
      await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name
          }
        }
      });

    if (error) throw error;

    $("registerForm").reset();

    message(
      "registerMessage",
      data.session
        ? "Compte créé. Votre profil doit être validé par la direction."
        : "Demande envoyée. Vérifiez votre boîte e-mail pour confirmer votre inscription.",
      "success"
    );

  } catch (error) {
    console.error("ERREUR INSCRIPTION :", error);

    message(
      "registerMessage",
      "Impossible de créer le compte : " + error.message
    );
  }
}


/* =====================================================
   7. CHARGEMENT DU PROFIL SUPABASE
   TABLE : profiles
   COLONNES :
   id
   nom_complet
   rôle
   statut
===================================================== */

async function loadCurrentProfile() {
  if (!currentUser) return;

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select('id, nom_complet, "rôle", statut')
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      await supabaseClient.auth.signOut();

      currentUser = null;
      currentProfile = null;

      showLogin();

      message(
        "loginMessage",
        "Aucun profil professionnel n'est associé à ce compte. Contactez la direction."
      );

      return;
    }

    currentProfile = {
      id: data.id,
      email: currentUser.email,
      full_name: data.nom_complet,
      role: data.rôle,
      status: data.statut
    };

    console.log("PROFIL UTILISATEUR :", currentProfile);

    const status = String(data.statut || "")
      .trim()
      .toLowerCase();

    const acceptedStatuses = [
      "approved",
      "validé",
      "valide",
      "actif",
      "active"
    ];

    if (!acceptedStatuses.includes(status)) {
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

    displayProfile();
    showApplication();

    await loadMySchedules();

  } catch (error) {
    console.error("ERREUR PROFIL :", error);

    message(
      "loginMessage",
      "Impossible de charger votre profil : " + error.message
    );
  }
}


/* =====================================================
   8. AFFICHAGE DU PROFIL
===================================================== */

function displayProfile() {
  if (!currentProfile) return;

  const name =
    currentProfile.full_name || "Collaborateur";

  if ($("profileName")) {
    $("profileName").textContent =
      "Nom : " + name;
  }

  if ($("profileEmail")) {
    $("profileEmail").textContent =
      "E-mail : " + currentProfile.email;
  }

  if ($("profileRole")) {
    $("profileRole").textContent =
      "Fonction : " + (currentProfile.role || "Salarié");
  }

  if ($("userDisplay")) {
    $("userDisplay").textContent = name;
  }

  const isAdmin =
    String(currentProfile.role || "")
      .trim()
      .toLowerCase() === "admin";

  if (isAdmin) {
    show("adminMenu");
  } else {
    hide("adminMenu");
  }
}


/* =====================================================
   9. RESTAURATION DE SESSION
===================================================== */

async function restoreSession() {
  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      showLogin();
      return;
    }

    currentUser = data.session.user;

    await loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR SESSION :", error);
    showLogin();

    message(
      "loginMessage",
      "Impossible de restaurer votre session."
    );
  }
}


/* =====================================================
   10. DÉCONNEXION
===================================================== */

async function logout() {
  try {
    const { error } =
      await supabaseClient.auth.signOut();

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

  } catch (error) {
    console.error("ERREUR DÉCONNEXION :", error);
    notify(error.message);
  }
}


/* =====================================================
   11. NAVIGATION ENTRE LES RUBRIQUES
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
      String(currentProfile?.role || "")
        .trim()
        .toLowerCase() === "admin";

    if (!isAdmin) {
      notify("Accès réservé à la direction.");
      return;
    }
  }

  document.querySelectorAll(".section").forEach(section => {
    section.classList.add("hidden");
  });

  const selectedSection = $(sectionId);

  if (selectedSection) {
    selectedSection.classList.remove("hidden");
  }

  document.querySelectorAll(".nav-button[data-section]")
    .forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.section === sectionId
      );
    });

  if ($("pageTitle")) {
    $("pageTitle").textContent =
      sectionTitles[sectionId] || "SMART COLLABORATEUR";
  }

  if (sectionId === "planning") {
    updatePunchDate();
  }

  if (sectionId === "team") {
    loadTeamSchedules();
  }
}


/* =====================================================
   12. NAVIGATION DES BOUTONS
===================================================== */

function initializeNavigation() {

  document.querySelectorAll("[data-section]")
    .forEach(button => {
      button.addEventListener("click", () => {
        openSection(button.dataset.section);
      });
    });

  document.querySelectorAll("[data-go]")
    .forEach(button => {
      button.addEventListener("click", () => {
        openSection(button.dataset.go);
      });
    });
}


/* =====================================================
   13. ONGLETS DU PLANNING
===================================================== */

function initializeTabs() {
  document.querySelectorAll("[data-tab]")
    .forEach(button => {

      button.addEventListener("click", () => {

        const panelId = button.dataset.tab;

        document.querySelectorAll(".tab-panel")
          .forEach(panel => {
            panel.classList.add("hidden");
          });

        document.querySelectorAll(".tab-button")
          .forEach(tab => {
            tab.classList.remove("active");
          });

        show(panelId);
        button.classList.add("active");

        if (panelId === "punchPanel") {
          updatePunchDate();
        }

      });

    });
}


/* =====================================================
   14. HORLOGE EN TEMPS RÉEL
===================================================== */

function updateClock() {
  if ($("liveClock")) {
    $("liveClock").textContent = formatTime();
  }
}

function startLiveClock() {
  updateClock();

  if (liveClockTimer) {
    clearInterval(liveClockTimer);
  }

  liveClockTimer = setInterval(updateClock, 1000);
}

function updatePunchDate() {
  if ($("punchDateLabel")) {
    $("punchDateLabel").textContent =
      formatDate(new Date());
  }
}


/* =====================================================
   15. PLANNING PERSONNEL
===================================================== */


/* =====================================================
   15. PLANNING PERSONNEL
   TABLE SUPABASE : plannings_personnels
   PLANNING INDIVIDUEL UNIQUEMENT
===================================================== */

async function loadMySchedules() {

  if (!currentUser) return;

  const personalContainer = $("mySchedule");
  const homeContainer = $("homeSchedule");

  if (personalContainer) {
    personalContainer.textContent =
      "Chargement de votre planning...";
  }

  if (homeContainer) {
    homeContainer.textContent = "Chargement...";
  }

  try {

    // 1. Récupération du planning personnel
    const { data, error } = await supabaseClient
      .from("plannings_personnels")
      .select("id, date_jour, heure_debut, heure_fin, pause_minutes")
      .eq("user_id", currentUser.id)
      .order("date_jour", { ascending: true });

    if (error) throw error;

    mySchedules = data || [];

    // 2. Conversion des dates sans décalage horaire
    function parseScheduleDate(value) {
      const [year, month, day] = value.split("-").map(Number);
      return new Date(year, month - 1, day);
    }

    // 3. Calcul du temps de travail après pause
    function getScheduleMinutes(schedule) {

      const [startHour, startMinute] =
        schedule.heure_debut.split(":").map(Number);

      const [endHour, endMinute] =
        schedule.heure_fin.split(":").map(Number);

      const total =
        (endHour * 60 + startMinute * 0 + startMinute) -
        (startHour * 60 + startMinute);

      return Math.max(
        0,
        total - Number(schedule.pause_minutes || 0)
      );
    }

    // 4. Formatage des heures
    function formatHours(minutes) {

      const hours = Math.floor(minutes / 60);
      const remaining = minutes % 60;

      return remaining === 0
        ? `${hours} h`
        : `${hours} h ${remaining} min`;
    }

    // 5. Affichage du planning
    function displaySchedule(container, schedules) {

      if (!container) return;

      container.replaceChildren();

      if (!schedules.length) {

        const empty = document.createElement("p");

        empty.className = "muted";
        empty.textContent =
          "Aucun horaire prévisionnel enregistré.";

        container.appendChild(empty);

        return;
      }

      schedules.forEach(schedule => {

        const card = document.createElement("article");
        card.className = "schedule-item";

        const date = parseScheduleDate(schedule.date_jour);

        const title = document.createElement("strong");

        title.textContent = date.toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        });

        const hours = document.createElement("p");

        hours.textContent =
          `Horaires : ${schedule.heure_debut.slice(0, 5)} – ` +
          `${schedule.heure_fin.slice(0, 5)}`;

        const pause = document.createElement("p");

        pause.textContent =
          `Pause : ${schedule.pause_minutes} minutes`;

        const duration = document.createElement("p");

        duration.textContent =
          "Temps de travail prévu : " +
          formatHours(getScheduleMinutes(schedule));

        duration.style.fontWeight = "bold";

        card.append(title, hours, pause, duration);

        container.appendChild(card);

      });
    }

    // 6. Planning individuel complet
    displaySchedule(personalContainer, mySchedules);

    // 7. Aperçu des cinq prochaines journées
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const upcomingSchedules = mySchedules.filter(schedule => {

      return parseScheduleDate(schedule.date_jour) >= today;

    });

    displaySchedule(
      homeContainer,
      upcomingSchedules.slice(0, 5)
    );

    // 8. Calcul des heures prévues cette semaine
    const monday = new Date(today);

    const dayOfWeek = monday.getDay();

    monday.setDate(
      monday.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1)
    );

    const nextMonday = new Date(monday);

    nextMonday.setDate(nextMonday.getDate() + 7);

    const weeklySchedules = mySchedules.filter(schedule => {

      const date = parseScheduleDate(schedule.date_jour);

      return date >= monday && date < nextMonday;

    });

    const weeklyMinutes = weeklySchedules.reduce(
      (total, schedule) =>
        total + getScheduleMinutes(schedule),
      0
    );

    if ($("homePlannedHours")) {
      $("homePlannedHours").textContent =
        formatHours(weeklyMinutes);
    }

    console.log(
      "PLANNING PERSONNEL CHARGÉ :",
      mySchedules
    );

  } catch (error) {

    console.error("ERREUR PLANNING PERSONNEL :", error);

    if (personalContainer) {
      personalContainer.textContent =
        "Impossible de charger votre planning : " +
        error.message;
    }

    if (homeContainer) {
      homeContainer.textContent =
        "Impossible de charger votre planning.";
    }

  }

}



/* =====================================================
   16. PLANNING COLLECTIF
===================================================== */

async function loadTeamSchedules() {
  const container = $("teamSchedule");

  if (!container) return;

  container.textContent =
    "Le planning collectif sera affiché après configuration de la table des plannings.";
}



/* =====================================================
   17. POINTEUSE - CONNEXION SUPABASE
   TABLE : pointages
===================================================== */

function getTodayPunchRange() {
  const now = new Date();

  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const end = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );

  return {
    start: start.toISOString(),
    end: end.toISOString()
  };
}

// Récupérer les pointages du salarié connecté
async function getTodayPunches() {
  if (!currentUser) {
    throw new Error("Vous devez être connecté.");
  }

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

// Traduction des actions
function getPunchLabel(type) {
  const labels = {
    arrivee: "Arrivée",
    debut_pause: "Début de pause",
    fin_pause: "Reprise",
    depart: "Départ"
  };

  return labels[type] || type;
}

// Afficher le dernier pointage
function updatePunchStatus(punches) {
  const element = $("punchStatus");

  if (!element) return;

  if (punches.length === 0) {
    element.textContent =
      "Aucun pointage enregistré aujourd'hui.";
    return;
  }

  const last = punches[punches.length - 1];

  const time = new Date(last.pointe_at)
    .toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit"
    });

  element.textContent =
    "Dernier pointage : " +
    getPunchLabel(last.type_pointage) +
    " à " + time;
}

// Actualiser l'affichage
async function refreshPunchStatus() {
  if (!currentUser) return;

  try {
    const punches = await getTodayPunches();
    updatePunchStatus(punches);
  } catch (error) {
    console.error(error);

    message(
      "punchMessage",
      "Erreur de chargement : " + error.message
    );
  }
}

// Vérifier l'ordre des pointages
function isPunchActionAllowed(punches, action) {
  if (punches.length === 0) {
    return action === "arrivee";
  }

  const last =
    punches[punches.length - 1].type_pointage;

  if (last === "arrivee") {
    return action === "debut_pause" ||
           action === "depart";
  }

  if (last === "debut_pause") {
    return action === "fin_pause";
  }

  if (last === "fin_pause") {
    return action === "debut_pause" ||
           action === "depart";
  }

  return false;
}

// Enregistrer un pointage dans Supabase
async function registerPunch(action, button) {
  if (!currentUser) {
    message(
      "punchMessage",
      "Vous devez être connecté pour pointer."
    );
    return;
  }

  if (button) button.disabled = true;

  message(
    "punchMessage",
    "Enregistrement en cours...",
    "info"
  );

  try {
    const punches = await getTodayPunches();

    if (!isPunchActionAllowed(punches, action)) {
      let explanation =
        "Cette action n'est pas autorisée.";

      if (punches.length === 0) {
        explanation =
          "Vous devez d'abord pointer votre arrivée.";
      } else if (
        punches[punches.length - 1].type_pointage === "debut_pause"
      ) {
        explanation =
          "Vous devez enregistrer votre reprise.";
      } else if (
        punches[punches.length - 1].type_pointage === "depart"
      ) {
        explanation =
          "Votre départ est déjà enregistré.";
      }

      message("punchMessage", explanation);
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

    const time = new Date().toLocaleTimeString(
      "fr-FR",
      {
        hour: "2-digit",
        minute: "2-digit"
      }
    );

    message(
      "punchMessage",
      getPunchLabel(action) +
      " enregistrée à " + time + ".",
      "success"
    );

  } catch (error) {
    console.error("ERREUR POINTEUSE :", error);

    message(
      "punchMessage",
      "Impossible d'enregistrer : " + error.message
    );

  } finally {
    if (button) button.disabled = false;
  }
}

// Connexion des quatre boutons
function initializePunchButtons() {

  $("clockInButton")?.addEventListener(
    "click",
    event => registerPunch(
      "arrivee",
      event.currentTarget
    )
  );

  $("breakStartButton")?.addEventListener(
    "click",
    event => registerPunch(
      "debut_pause",
      event.currentTarget
    )
  );

  $("breakEndButton")?.addEventListener(
    "click",
    event => registerPunch(
      "fin_pause",
      event.currentTarget
    )
  );

  $("clockOutButton")?.addEventListener(
    "click",
    event => registerPunch(
      "depart",
      event.currentTarget
    )
  );

}



/* =====================================================
   18. DEMANDES DE CONGÉS
===================================================== */

function initializeLeaveForm() {

  $("leaveForm")?.addEventListener("submit", event => {
    event.preventDefault();

    message(
      "leaveMessage",
      "Le formulaire est prêt. Il reste à connecter la table des demandes de congés dans Supabase.",
      "info"
    );
  });

}


/* =====================================================
   19. ÉCHANGES D'HORAIRES
===================================================== */

function initializeExchangeForm() {

  $("exchangeForm")?.addEventListener("submit", event => {
    event.preventDefault();

    message(
      "exchangeMessage",
      "Le formulaire est prêt. Il reste à connecter les tables des échanges et des plannings dans Supabase.",
      "info"
    );
  });

}


/* =====================================================
   20. COMPARAISON DES HEURES
===================================================== */

$("refreshComparisonButton")?.addEventListener("click", () => {

  const container = $("comparisonRows");

  if (container) {
    container.innerHTML = `
      <tr>
        <td colspan="7">
          Les données seront disponibles après connexion
          des tables de planning et de pointage.
        </td>
      </tr>
    `;
  }

  if ($("comparisonTotal")) {
    $("comparisonTotal").textContent =
      "Comparaison en attente de configuration.";
  }

});


/* =====================================================
   21. INITIALISATION GÉNÉRALE
===================================================== */

function initializeApp() {

  console.log("SMART COLLABORATEUR : INITIALISATION");

  $("loginForm")?.addEventListener(
    "submit",
    onLogin
  );

  $("registerForm")?.addEventListener(
    "submit",
    onRegister
  );

  $("logoutButton")?.addEventListener(
    "click",
    logout
  );

  $("showRegisterButton")?.addEventListener(
    "click",
    showRegister
  );

  $("backToLoginButton")?.addEventListener(
    "click",
    showLogin
  );

  initializeNavigation();
  initializeTabs();
  initializePunchButtons();
  initializeLeaveForm();
  initializeExchangeForm();

  showLogin();

  restoreSession();

}


/* =====================================================
   22. DÉMARRAGE
===================================================== */

if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    initializeApp
  );

} else {

  initializeApp();

}


/* =====================================================
   FIN DU SCRIPT
===================================================== */


