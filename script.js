
/* =====================================================
   CONNEXION UTILISATEUR
===================================================== */

async function onLogin(event) {
  event.preventDefault();

  const emailInput = $("email");
  const passwordInput = $("password");

  if (!emailInput || !passwordInput) {
    return message(
      "loginMessage",
      "Les champs e-mail et mot de passe sont introuvables."
    );
  }

  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  if (!email || !password) {
    return message(
      "loginMessage",
      "Veuillez saisir votre adresse e-mail et votre mot de passe."
    );
  }

  message("loginMessage", "Connexion en cours…", "success");

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) {
      console.error("ERREUR SUPABASE AUTH :", error);

      let errorMessage = error.message;

      if (error.message === "Invalid login credentials") {
        errorMessage =
          "Adresse e-mail ou mot de passe incorrect.";
      }

      if (error.message === "Email not confirmed") {
        errorMessage =
          "Votre adresse e-mail n'est pas encore confirmée.";
      }

      return message("loginMessage", errorMessage);
    }

    if (!data.user) {
      return message(
        "loginMessage",
        "Supabase n'a retourné aucun utilisateur."
      );
    }

    currentUser = data.user;

    await loadCurrentProfile();

  } catch (error) {
    console.error("ERREUR CONNEXION :", error);

    message(
      "loginMessage",
      "Erreur pendant la connexion : " + error.message
    );
  }
}


/* =====================================================
   INSCRIPTION UTILISATEUR
===================================================== */

async function onRegister(event) {
  event.preventDefault();

  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim().toLowerCase();
  const password = $("registerPassword")?.value;

  if (!name || name.length < 2) {
    return message(
      "registerMessage",
      "Veuillez saisir votre nom et prénom."
    );
  }

  if (!email || !password) {
    return message(
      "registerMessage",
      "Veuillez renseigner tous les champs."
    );
  }

  if (password.length < 8) {
    return message(
      "registerMessage",
      "Le mot de passe doit contenir au moins 8 caractères."
    );
  }

  message(
    "registerMessage",
    "Création de votre compte en cours…",
    "success"
  );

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
      console.error("ERREUR INSCRIPTION :", error);

      return message(
        "registerMessage",
        "Inscription impossible : " + error.message
      );
    }

    $("registerForm")?.reset();

    message(
      "registerMessage",
      data.session
        ? "Compte créé. Votre profil doit maintenant être validé par la direction."
        : "Compte créé. Consultez votre boîte mail pour confirmer votre adresse. Votre profil devra ensuite être validé par la direction.",
      "success"
    );

  } catch (error) {
    console.error("ERREUR INSCRIPTION :", error);

    message(
      "registerMessage",
      "Erreur pendant l'inscription : " + error.message
    );
  }
}


/* =====================================================
   CHARGEMENT DU PROFIL
   Colonnes Supabase : full_name, role, status
===================================================== */

async function loadCurrentProfile() {

  if (!currentUser) {
    return message(
      "loginMessage",
      "Aucun utilisateur connecté."
    );
  }

  message(
    "loginMessage",
    "Chargement de votre profil…",
    "success"
  );

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) {
      console.error("ERREUR LECTURE PROFIL :", error);

      return message(
        "loginMessage",
        "Impossible de lire votre profil : " + error.message
      );
    }

    if (!data) {
      console.error(
        "Profil absent pour l'utilisateur :",
        currentUser.id
      );

      return message(
        "loginMessage",
        "Connexion réussie, mais votre profil est introuvable dans la table profiles."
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
        "Votre compte n'est pas encore validé. Statut actuel : " +
        (data.status || "non renseigné")
      );
    }

    message(
      "loginMessage",
      "Connexion réussie !",
      "success"
    );

    await openApplication();

  } catch (error) {
    console.error("ERREUR PROFIL :", error);

    message(
      "loginMessage",
      "Erreur lors du chargement du profil : " + error.message
    );
  }
}


/* =====================================================
   RESTAURATION DE SESSION
===================================================== */

async function restoreSession() {

  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) {
      console.error(
        "ERREUR RESTAURATION SESSION :",
        error
      );

      showLogin();
      return;
    }

    if (!data.session) {
      showLogin();
      return;
    }

    currentUser = data.session.user;

    await loadCurrentProfile();

  } catch (error) {
    console.error(
      "ERREUR SESSION :",
      error
    );

    showLogin();
  }
}


/* =====================================================
   DÉCONNEXION
===================================================== */

async function logout() {

  try {
    const { error } =
      await supabaseClient.auth.signOut();

    if (error) {
      console.error("ERREUR DÉCONNEXION :", error);

      return notify(
        "Impossible de vous déconnecter : " + error.message
      );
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

  } catch (error) {
    console.error("ERREUR DÉCONNEXION :", error);

    notify(
      "Erreur pendant la déconnexion : " + error.message
    );
  }
}


/* =====================================================
   ÉCOUTE DES CHANGEMENTS DE SESSION
===================================================== */

supabaseClient.auth.onAuthStateChange((event, session) => {

  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;

    showLogin();
  }

});


/* =====================================================
   BRANCHEMENT DES FORMULAIRES
===================================================== */

document.addEventListener("DOMContentLoaded", () => {

  const loginForm = $("loginForm");
  const registerForm = $("registerForm");

  if (loginForm) {
    loginForm.addEventListener("submit", onLogin);
  } else {
    console.error("Formulaire loginForm introuvable.");
  }

  if (registerForm) {
    registerForm.addEventListener("submit", onRegister);
  } else {
    console.error("Formulaire registerForm introuvable.");
  }

  console.log(
    "SMART COLLABORATEUR : formulaires initialisés."
  );

  restoreSession();

});

