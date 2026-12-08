
/* =====================================================
   1. INITIALISATION SUPABASE
===================================================== */

const SUPABASE_URL = "TON_URL_SUPABASE";
const SUPABASE_ANON_KEY = "TA_CLE_PUBLIQUE_SUPABASE";

if (!window.supabase) {
  throw new Error("Supabase JS n'est pas chargé dans le HTML.");
}

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

console.log("SUPABASE INITIALISÉE");


/* =====================================================
   2. CONNEXION UTILISATEUR
===================================================== */

async function onLogin(event) {
  event.preventDefault();

  const emailInput = $("email");
  const passwordInput = $("password");

  if (!emailInput || !passwordInput) {
    return message("loginMessage", "Champs de connexion introuvables.");
  }

  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  if (!email || !password) {
    return message("loginMessage", "Veuillez saisir votre e-mail et votre mot de passe.");
  }

  message("loginMessage", "Connexion en cours…");

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      console.error("ERREUR AUTH :", error);
      return message("loginMessage", "Erreur de connexion : " + error.message);
    }

    if (!data.user) {
      return message("loginMessage", "Utilisateur introuvable.");
    }

    currentUser = data.user;

    await loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR CONNEXION :", error);
    message("loginMessage", "Erreur : " + error.message);
  }
}


/* =====================================================
   3. INSCRIPTION
===================================================== */

async function onRegister(event) {
  event.preventDefault();

  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim().toLowerCase();
  const password = $("registerPassword")?.value;

  if (!name || name.length < 2) {
    return message("registerMessage", "Veuillez saisir votre nom et prénom.");
  }

  if (!email || !password) {
    return message("registerMessage", "Veuillez remplir tous les champs.");
  }

  if (password.length < 8) {
    return message("registerMessage", "Le mot de passe doit contenir au moins 8 caractères.");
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

    if (error) {
      return message("registerMessage", error.message);
    }

    $("registerForm")?.reset();

    message(
      "registerMessage",
      data.session
        ? "Compte créé. En attente de validation."
        : "Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse.",
      "success"
    );

  } catch (error) {
    console.error("ERREUR INSCRIPTION :", error);
    message("registerMessage", error.message);
  }
}


/* =====================================================
   4. CHARGEMENT DU PROFIL
   Table : profiles
   Colonnes : id, full_name, role, status
===================================================== */

async function loadCurrentProfile() {

  if (!currentUser) {
    return message("loginMessage", "Aucun utilisateur connecté.");
  }

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) {
      console.error("ERREUR PROFIL :", error);
      return message("loginMessage", "Erreur profil : " + error.message);
    }

    if (!data) {
      await supabaseClient.auth.signOut();
      currentUser = null;

      return message(
        "loginMessage",
        "Votre compte existe, mais aucun profil correspondant n'a été trouvé."
      );
    }

    currentProfile = {
      id: data.id,
      email: currentUser.email,
      full_name: data.full_name,
      role: data.role,
      status: data.status
    };

    console.log("PROFIL CHARGÉ :", currentProfile);

    if (data.status !== "approved") {
      await supabaseClient.auth.signOut();

      currentUser = null;
      currentProfile = null;

      showLogin();

      return message(
        "loginMessage",
        "Compte en attente de validation. Statut : " + data.status
      );
    }

    message("loginMessage", "Connexion réussie !", "success");

    await openApplication();

  } catch (error) {
    console.error("ERREUR CHARGEMENT PROFIL :", error);
    message("loginMessage", error.message);
  }
}


/* =====================================================
   5. RESTAURATION SESSION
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
    console.error("ERREUR SESSION :", error);
    showLogin();
  }
}


/* =====================================================
   6. DÉCONNEXION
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
    console.error("ERREUR DÉCONNEXION :", error);
    notify("Erreur : " + error.message);
  }
}


/* =====================================================
   7. ÉCOUTE SESSION
===================================================== */

supabaseClient.auth.onAuthStateChange((event) => {

  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    showLogin();
  }

});


/* =====================================================
   8. BRANCHEMENT FORMULAIRES
===================================================== */

document.addEventListener("DOMContentLoaded", () => {

  const loginForm = $("loginForm");
  const registerForm = $("registerForm");

  if (loginForm) {
    loginForm.addEventListener("submit", onLogin);
  } else {
    console.error("loginForm introuvable.");
  }

  if (registerForm) {
    registerForm.addEventListener("submit", onRegister);
  }

  console.log("SMART COLLABORATEUR INITIALISÉ");

  restoreSession();

});
