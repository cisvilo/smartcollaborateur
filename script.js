
/* =========================================================
   CONNEXION ET COMPTES - VERSION CORRIGÉE
   ========================================================= */
console.log("1 - SCRIPT JS CHARGÉ");

console.log("2 - SUPABASE DISPONIBLE :", !!window.supabase);

console.log("3 - CLIENT SUPABASE :", typeof supabaseClient);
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

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    console.error("ERREUR SUPABASE AUTH :", error);

    let errorMessage = error.message;

    if (error.message === "Invalid login credentials") {
      errorMessage =
        "Adresse e-mail ou mot de passe incorrect. Vérifiez vos identifiants ou réinitialisez votre mot de passe.";
    }

    if (error.message === "Email not confirmed") {
      errorMessage =
        "Votre adresse e-mail n'est pas encore confirmée. Consultez votre boîte mail.";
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
}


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
      `Inscription impossible : ${error.message}`
    );
  }

  $("registerForm")?.reset();

  message(
    "registerMessage",
    data.session
      ? "Compte créé. Votre profil doit maintenant être créé et validé par la direction."
      : "Compte créé. Consultez votre boîte mail pour confirmer votre adresse. Votre profil devra ensuite être validé par la direction.",
    "success"
  );
}


async function loadCurrentProfile() {
  if (!currentUser) {
    return message(
      "loginMessage",
      "Aucun utilisateur connecté."
    );
  }

  const { data, error } = await supabaseClient
    .from(TABLES.profiles)
    .select('id, nom_complet, "rôle", statut')
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error("ERREUR LECTURE PROFIL :", error);

    return message(
      "loginMessage",
      `Impossible de lire votre profil : ${error.message}`
    );
  }

  if (!data) {
    console.error(
      "Profil absent pour l'utilisateur :",
      currentUser.id
    );

    return message(
      "loginMessage",
      "Connexion Auth réussie, mais votre profil est introuvable dans la table profiles. Contactez la direction."
    );
  }

  currentProfile = {
    id: data.id,
    email: currentUser.email,
    full_name: data.nom_complet,
    role: data["rôle"],
    status: data.statut
  };

  console.log("PROFIL CHARGÉ :", currentProfile);

  if (!isApproved(currentProfile.status)) {
    await supabaseClient.auth.signOut();

    currentUser = null;
    currentProfile = null;

    showLogin();

    return message(
      "loginMessage",
      `Votre compte n'est pas encore validé. Statut actuel : ${data.statut || "non renseigné"}.`
    );
  }

  await openApplication();
}


async function restoreSession() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    console.error("ERREUR RESTAURATION SESSION :", error);
    return showLogin();
  }

  if (!data.session) {
    return showLogin();
  }

  currentUser = data.session.user;

  await loadCurrentProfile();
}


async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    console.error("ERREUR DÉCONNEXION :", error);

    return notify(
      `Impossible de vous déconnecter : ${error.message}`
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
}


/* Écoute des changements de session */

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    currentProfile = null;
    showLogin();
  }
});
