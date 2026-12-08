
/* =====================================================
   SMART COLLABORATEUR
   1. CONFIGURATION SUPABASE
===================================================== */

// REMPLACER PAR LES INFORMATIONS DE TON PROJET SUPABASE
const SUPABASE_URL = "TON_URL_SUPABASE";
const SUPABASE_ANON_KEY = "TA_CLE_PUBLIQUE_SUPABASE";

if (!window.supabase) {
  alert("Erreur : Supabase n'est pas chargé.");
  throw new Error("Supabase JS introuvable.");
}

if (
  SUPABASE_URL === "TON_URL_SUPABASE" ||
  SUPABASE_ANON_KEY === "TA_CLE_PUBLIQUE_SUPABASE"
) {
  alert("Configure d'abord l'URL et la clé publique Supabase dans script.js.");
  throw new Error("Configuration Supabase manquante.");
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

function message(id, text, type = "error") {
  const element = $(id);
  if (!element) {
    console.log(text);
    return;
  }

  element.textContent = text;
  element.style.color =
    type === "success" ? "#16803c" :
    type === "info" ? "#2457a6" : "#c62828";
}

function notify(text) {
  alert(text);
}

function showLogin() {
  const login = $("loginSection");
  const register = $("registerSection");
  const application = $("application");

  if (login) login.style.display = "block";
  if (register) register.style.display = "none";
  if (application) application.style.display = "none";
}

function showRegister() {
  const login = $("loginSection");
  const register = $("registerSection");

  if (login) login.style.display = "none";
  if (register) register.style.display = "block";
}

function showApplication() {
  const login = $("loginSection");
  const register = $("registerSection");
  const application = $("application");

  if (login) login.style.display = "none";
  if (register) register.style.display = "none";
  if (application) application.style.display = "block";
}

/* =====================================================
   4. CONNEXION
===================================================== */

async function onLogin(event) {
  event.preventDefault();

  const email = $("email")?.value.trim().toLowerCase();
  const password = $("password")?.value;

  if (!email || !password) {
    return message("loginMessage", "Saisis ton e-mail et ton mot de passe.");
  }

  message("loginMessage", "Connexion en cours...", "info");

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    currentUser = data.user;
    await loadCurrentProfile();

  } catch (error) {
    console.error("CONNEXION :", error);
    message("loginMessage", "Connexion impossible : " + error.message);
  }
}

/* =====================================================
   5. INSCRIPTION
===================================================== */

async function onRegister(event) {
  event.preventDefault();

  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim().toLowerCase();
  const password = $("registerPassword")?.value;

  if (!name || !email || !password) {
    return message("registerMessage", "Remplis tous les champs.");
  }

  if (password.length < 8) {
    return message("registerMessage", "Le mot de passe doit contenir 8 caractères minimum.");
  }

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
        ? "Inscription réussie. Ton compte attend la validation."
        : "Inscription réussie. Vérifie tes e-mails pour confirmer ton compte.",
      "success"
    );

  } catch (error) {
    console.error("INSCRIPTION :", error);
    message("registerMessage", error.message);
  }
}

/* =====================================================
   6. CHARGEMENT DU PROFIL
   Colonnes : id, nom_complet, rôle, statut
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
      showLogin();

      return message(
        "loginMessage",
        "Aucun profil trouvé pour ce compte. Contacte l'administrateur."
      );
    }

    currentProfile = {
      id: data.id,
      email: currentUser.email,
      full_name: data.nom_complet,
      role: data.rôle,
      status: data.statut
    };

    console.log("PROFIL :", currentProfile);

    if (data.statut !== "approved") {
      await supabaseClient.auth.signOut();
      currentUser = null;
      currentProfile = null;
      showLogin();

      return message(
        "loginMessage",
        "Ton compte est en attente de validation."
      );
    }

    showApplication();
    displayProfile();

  } catch (error) {
    console.error("PROFIL :", error);
    message("loginMessage", "Impossible de charger le profil : " + error.message);
  }
}

/* =====================================================
   7. AFFICHAGE DU PROFIL
===================================================== */

function displayProfile() {
  if (!currentProfile) return;

  const name = $("profileName");
  const email = $("profileEmail");
  const role = $("profileRole");

  if (name) name.textContent = currentProfile.full_name || "Collaborateur";
  if (email) email.textContent = currentProfile.email || "";
  if (role) role.textContent = currentProfile.role || "Salarié";

  const adminPanel = $("adminPanel");

  if (adminPanel) {
    adminPanel.style.display =
      currentProfile.role === "admin" ? "block" : "none";
  }

  loadMySchedules();
}

/* =====================================================
   8. RESTAURATION DE SESSION
===================================================== */

async function restoreSession() {
  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      showLogin();
      return;
    }

    currentUser = data.session.user;
    await loadCurrentProfile();

  } catch (error) {
    console.error("SESSION :", error);
    showLogin();
  }
}

/* =====================================================
   9. DÉCONNEXION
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

    showLogin();

  } catch (error) {
    console.error("DÉCONNEXION :", error);
    notify(error.message);
  }
}

/* =====================================================
   10. PLANNING PERSONNEL
===================================================== */

// Cette fonction sera reliée à la table de planning
// dès que sa structure sera définie dans Supabase.

async function loadMySchedules() {
  const container = $("myPlanning");

  if (!container) return;

  container.innerHTML = `
    <p>Le planning personnel sera affiché ici.</p>
    <p>La connexion au compte est active.</p>
  `;
}

/* =====================================================
   11. NAVIGATION
===================================================== */

function openSection(sectionId) {
  document.querySelectorAll(".app-section").forEach(section => {
    section.style.display = "none";
  });

  const section = $(sectionId);

  if (section) {
    section.style.display = "block";
  }
}

/* =====================================================
   12. INITIALISATION
===================================================== */

function initializeApp() {
  const loginForm = $("loginForm");
  const registerForm = $("registerForm");

  if (loginForm) {
    loginForm.addEventListener("submit", onLogin);
  }

  if (registerForm) {
    registerForm.addEventListener("submit", onRegister);
  }

  $("logoutButton")?.addEventListener("click", logout);
  $("showRegisterButton")?.addEventListener("click", showRegister);
  $("backToLoginButton")?.addEventListener("click", showLogin);

  document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
      openSection(button.dataset.section);
    });
  });

  console.log("SMART COLLABORATEUR INITIALISÉ");

  restoreSession();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}

