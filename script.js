
/* ==========================================================
   SMART COLLABORATEUR
   La Maison Bleue - Saint-André
   Application interne de gestion des collaborateurs
   ========================================================== */

/* 1. CONFIGURATION SUPABASE */

const SUPABASE_URL = "https://xtqmwvmjzthtpkcakudl.supabase.co";

const SUPABASE_KEY = "sb_publishable_sx20iwBdH4jGqBGjpgOSYQ_5J0-xBO9";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

/* 2. CONFIGURATION GENERALE */

const TABLES = {
    profiles: "profiles",
    schedules: "schedules",
    leaves: "leave_requests",
    exchanges: "exchange_requests"
};

let currentUser = null;
let currentProfile = null;

const $ = id => document.getElementById(id);

/* 3. OUTILS */

function showMessage(elementId, message, type = "error") {
    const element = $(elementId);
    if (!element) return;

    element.textContent = message;
    element.className = type === "success"
        ? "message-success"
        : "message-error";
}

function setVisible(id, visible) {
    const element = $(id);
    if (element) {
        element.classList.toggle("hidden", !visible);
    }
}

function createElement(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text || "";

    if (className) {
        element.className = className;
    }

    return element;
}

function formatDate(date) {
    if (!date) return "Non renseignée";

    return new Date(date + "T12:00:00").toLocaleDateString(
        "fr-FR",
        {
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );
}

function formatStatus(status) {
    const statuses = {
        pending: "En attente",
        approved: "Acceptée",
        rejected: "Refusée"
    };

    return statuses[status] || status || "Non renseigné";
}

function showError(message) {
    alert(message);
}

/* 4. NAVIGATION */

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

function showSection(section) {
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

    const titles = {
        home: "Mon espace professionnel",
        planning: "Mon planning",
        team: "Planning collectif",
        leave: "Gestion de mes congés",
        exchange: "Échange d'horaires",
        profile: "Mon profil",
        admin: "Administration des accès"
    };

    if ($("pageTitle")) {
        $("pageTitle").textContent =
            titles[section] || "SMART COLLABORATEUR";
    }

    if (section === "planning") loadSchedule();
    if (section === "team") loadTeamSchedule();
    if (section === "leave") loadLeaves();
    if (section === "exchange") loadExchanges();
    if (section === "admin") loadAccessRequests();
}

/* 5. CONNEXION */

async function login(email, password) {
    showMessage(
        "loginMessage",
        "Connexion en cours...",
        "success"
    );

    const { data, error } =
        await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

    if (error) {
        showMessage(
            "loginMessage",
            "Connexion impossible. Vérifiez votre adresse e-mail et votre mot de passe."
        );
        return;
    }

    currentUser = data.user;

    await loadCurrentProfile();
}

$("loginForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    await login(
        $("email").value.trim(),
        $("password").value
    );
});

/* 6. CHARGEMENT DU PROFIL */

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

        showMessage(
            "loginMessage",
            "Profil introuvable. Contactez la direction."
        );
        return;
    }

    currentProfile = data;

    if (currentProfile.status !== "approved") {
        await supabaseClient.auth.signOut();

        currentUser = null;
        currentProfile = null;

        showLogin();

        showMessage(
            "loginMessage",
            "Votre compte est en attente de validation par la direction."
        );
        return;
    }

    await openApplication();
}

/* 7. CREATION DE COMPTE */

$("registerForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const name = $("registerName").value.trim();
    const email = $("registerEmail").value.trim();
    const password = $("registerPassword").value;

    if (name.length < 2) {
        showMessage(
            "registerMessage",
            "Veuillez saisir votre nom et prénom."
        );
        return;
    }

    if (password.length < 8) {
        showMessage(
            "registerMessage",
            "Le mot de passe doit contenir au moins 8 caractères."
        );
        return;
    }

    showMessage(
        "registerMessage",
        "Création de votre demande...",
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
        showMessage(
            "registerMessage",
            "Erreur : " + error.message
        );
        return;
    }

    /*
      IMPORTANT :
      Le profil doit être créé automatiquement
      par un trigger Supabase lors de l'inscription.
      Son statut initial doit être pending.
    */

    if (data.user && !data.session) {
        showMessage(
            "registerMessage",
            "Demande enregistrée. Consultez votre boîte e-mail pour confirmer votre adresse. Votre accès devra ensuite être validé par la direction.",
            "success"
        );
    } else {
        showMessage(
            "registerMessage",
            "Votre demande a été enregistrée. Elle doit être validée par la direction.",
            "success"
        );
    }

    $("registerForm").reset();
});

/* 8. OUVERTURE DE L'APPLICATION */

async function openApplication() {
    if (!currentUser || !currentProfile) return;

    setVisible("loginPage", false);
    setVisible("registerPage", false);
    setVisible("app", true);

    const name =
        currentProfile.full_name || currentUser.email;

    if ($("userDisplay")) {
        $("userDisplay").textContent = "Bonjour, " + name;
    }

    if ($("profileName")) {
        $("profileName").textContent = "Nom : " + name;
    }

    if ($("profileEmail")) {
        $("profileEmail").textContent =
            "Adresse e-mail : " + currentUser.email;
    }

    if ($("profileRole")) {
        $("profileRole").textContent =
            "Fonction : " +
            (currentProfile.role === "admin"
                ? "Administrateur"
                : "Collaborateur");
    }

    setVisible(
        "adminMenu",
        currentProfile.role === "admin"
    );

    showSection("home");

    await loadSchedule();
}

/* 9. DECONNEXION */

async function logout() {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        showError("Impossible de vous déconnecter.");
        return;
    }

    currentUser = null;
    currentProfile = null;

    showLogin();
}

/* 10. RESTAURATION DE SESSION */

async function restoreSession() {
    const { data, error } =
        await supabaseClient.auth.getSession();

    if (error || !data.session) {
        showLogin();
        return;
    }

    currentUser = data.session.user;

    await loadCurrentProfile();
}

/* 11. PLANNING PERSONNEL */

async function loadSchedule() {
    if (!currentUser) return;

    const container = $("mySchedule");
    const home = $("homeSchedule");

    if (!container) return;

    const { data, error } = await supabaseClient
        .from(TABLES.schedules)
        .select("work_date, start_time, end_time, description")
        .eq("user_id", currentUser.id)
        .order("work_date", { ascending: true });

    if (error) {
        console.error("Erreur planning :", error.message);
        return;
    }

    container.replaceChildren();

    if (!data || data.length === 0) {
        container.appendChild(
            createElement(
                "p",
                "Aucun horaire enregistré pour le moment."
            )
        );
    } else {
        data.forEach(item => {
            const card = createElement("div", "", "card");

            card.appendChild(
                createElement("h3", formatDate(item.work_date))
            );

            card.appendChild(
                createElement(
                    "p",
                    "Horaires : " +
                    item.start_time + " – " + item.end_time
                )
            );

            if (item.description) {
                card.appendChild(
                    createElement("p", item.description)
                );
            }

            container.appendChild(card);
        });
    }

    if (home) {
        home.replaceChildren();

        if (!data || data.length === 0) {
            home.appendChild(
                createElement(
                    "p",
                    "Votre programme sera affiché ici."
                )
            );
        } else {
            data.slice(0, 3).forEach(item => {
                home.appendChild(
                    createElement(
                        "p",
                        formatDate(item.work_date) +
                        " : " + item.start_time +
                        " – " + item.end_time
                    )
                );
            });
        }
    }
}

/* 12. PLANNING COLLECTIF */

async function loadTeamSchedule() {
    if (!currentUser) return;

    const container = $("teamSchedule");
    if (!container) return;

    container.replaceChildren();

    const { data, error } = await supabaseClient
        .from(TABLES.schedules)
        .select("work_date, start_time, end_time, description")
        .order("work_date", { ascending: true });

    if (error) {
        container.appendChild(
            createElement(
                "p",
                "Le planning collectif n'est pas encore accessible."
            )
        );
        console.error(error.message);
        return;
    }

    if (!data || data.length === 0) {
        container.appendChild(
            createElement("p", "Aucun planning collectif disponible.")
        );
        return;
    }

    data.forEach(item => {
        const card = createElement("div", "", "card");

        card.appendChild(
            createElement("h3", formatDate(item.work_date))
        );

        card.appendChild(
            createElement(
                "p",
                item.start_time + " – " + item.end_time
            )
        );

        if (item.description) {
            card.appendChild(
                createElement("p", item.description)
            );
        }

        container.appendChild(card);
    });
}

/* 13. DEMANDES DE CONGES */

$("leaveForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser) return;

    const start = $("leaveStart").value;
    const end = $("leaveEnd").value;

    if (end < start) {
        showError(
            "La date de fin doit être postérieure à la date de début."
        );
        return;
    }

    const request = {
        user_id: currentUser.id,
        start_date: start,
        end_date: end,
        leave_type: $("leaveType").value,
        comment: $("leaveComment").value.trim(),
        status: "pending"
    };

    const { error } = await supabaseClient
        .from(TABLES.leaves)
        .insert(request);

    if (error) {
        showError(
            "Impossible d'envoyer la demande : " + error.message
        );
        return;
    }

    $("leaveForm").reset();

    showError("Votre demande a été enregistrée.");

    await loadLeaves();
});

async function loadLeaves() {
    if (!currentUser) return;

    const { data, error } = await supabaseClient
        .from(TABLES.leaves)
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error.message);
        return;
    }

    const container = $("leaveHistory");
    if (!container) return;

    container.replaceChildren();

    (data || []).forEach(item => {
        const card = createElement("div", "", "history-item");

        card.appendChild(
            createElement(
                "h4",
                item.leave_type || "Demande de congé"
            )
        );

        card.appendChild(
            createElement(
                "p",
                formatDate(item.start_date) +
                " au " + formatDate(item.end_date)
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Statut : " + formatStatus(item.status)
            )
        );

        if (item.comment) {
            card.appendChild(
                createElement("p", item.comment)
            );
        }

        container.appendChild(card);
    });
}

/* 14. ECHANGES D'HORAIRES */

$("exchangeForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser) return;

    const request = {
        requester_id: currentUser.id,
        colleague_email: $("colleagueEmail").value.trim(),
        my_date: $("myExchangeDate").value,
        my_hours: $("myExchangeHours").value.trim(),
        colleague_date: $("colleagueDate").value,
        colleague_hours: $("colleagueHours").value.trim(),
        comment: $("exchangeComment").value.trim(),
        status: "pending"
    };

    const { error } = await supabaseClient
        .from(TABLES.exchanges)
        .insert(request);

    if (error) {
        showError(
            "Impossible d'envoyer la proposition : " + error.message
        );
        return;
    }

    $("exchangeForm").reset();

    showError("Votre proposition a été enregistrée.");

    await loadExchanges();
});

async function loadExchanges() {
    if (!currentUser) return;

    const { data, error } = await supabaseClient
        .from(TABLES.exchanges)
        .select("*")
        .eq("requester_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error.message);
        return;
    }

    const container = $("exchangeHistory");
    if (!container) return;

    container.replaceChildren();

    (data || []).forEach(item => {
        const card = createElement("div", "", "history-item");

        card.appendChild(
            createElement(
                "h4",
                "Échange avec " + item.colleague_email
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Mon horaire : " +
                formatDate(item.my_date) +
                " – " + item.my_hours
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Horaire souhaité : " +
                formatDate(item.colleague_date) +
                " – " + item.colleague_hours
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Statut : " + formatStatus(item.status)
            )
        );

        container.appendChild(card);
    });
}

/* 15. ADMINISTRATION DES ACCES */

async function loadAccessRequests() {
    if (!currentProfile ||
        currentProfile.role !== "admin") {
        return;
    }

    const { data, error } = await supabaseClient
        .from(TABLES.profiles)
        .select("id, full_name, role, status")
        .eq("status", "pending");

    const container = $("accessRequests");
    if (!container) return;

    container.replaceChildren();

    if (error) {
        container.appendChild(
            createElement(
                "p",
                "Impossible de charger les demandes d'accès."
            )
        );
        console.error(error.message);
        return;
    }

    if (!data || data.length === 0) {
        container.appendChild(
            createElement("p", "Aucune demande en attente.")
        );
        return;
    }

    data.forEach(profile => {
        const card = createElement("div", "", "request-card");

        card.appendChild(
            createElement(
                "h3",
                profile.full_name || "Collaborateur"
            )
        );

        card.appendChild(
            createElement("p", "Compte en attente de validation")
        );

        const actions = createElement(
            "div",
            "",
            "request-actions"
        );

        const approve = createElement(
            "button",
            "Autoriser l'accès",
            "approve-button"
        );

        approve.type = "button";

        approve.addEventListener("click", () =>
            updateAccess(profile.id, true)
        );

        const reject = createElement(
            "button",
            "Refuser l'accès",
            "reject-button"
        );

        reject.type = "button";

        reject.addEventListener("click", () =>
            updateAccess(profile.id, false)
        );

        actions.append(approve, reject);
        card.appendChild(actions);
        container.appendChild(card);
    });
}

async function updateAccess(userId, approved) {
    if (!currentProfile ||
        currentProfile.role !== "admin") {
        showError("Accès administrateur requis.");
        return;
    }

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
        showError(
            "Action impossible : " + error.message
        );
        return;
    }

    showError(
        approved
            ? "Accès autorisé."
            : "Demande refusée."
    );

    await loadAccessRequests();
}

/* 16. SURVEILLANCE DE LA SESSION */

supabaseClient.auth.onAuthStateChange(
    (event, session) => {
        if (event === "SIGNED_OUT") {
            currentUser = null;
            currentProfile = null;
            showLogin();
        }
    }
);

/* 17. DEMARRAGE DE L'APPLICATION */

document.addEventListener(
    "DOMContentLoaded",
    restoreSession
);

