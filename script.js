
/* ==========================================================
   SMART COLLABORATEUR
   La Maison Bleue - Saint-André
   Application interne de gestion des collaborateurs
   ========================================================== */

/* 1. CONFIGURATION SUPABASE */

const SUPABASE_URL = "COLLE_ICI_TON_PROJECT_URL";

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

/* 3. OUTILS D'AFFICHAGE */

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
    if (className) element.className = className;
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
        admin: "Administration"
    };

    if ($("pageTitle")) {
        $("pageTitle").textContent =
            titles[section] || "SMART COLLABORATEUR";
    }

    if (section === "planning") loadSchedule();
    if (section === "leave") loadLeaves();
    if (section === "exchange") loadExchanges();
    if (section === "admin") loadAccessRequests();
}

/* 5. CONNEXION */

async function login(email, password) {
    showMessage("loginMessage", "Connexion en cours...", "success");

    const { data, error } =
        await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

    if (error) {
        showMessage(
            "loginMessage",
            "Connexion impossible : vérifiez vos identifiants."
        );
        return;
    }

    const { data: profile, error: profileError } =
        await supabaseClient
            .from(TABLES.profiles)
            .select("id, full_name, role, status")
            .eq("id", data.user.id)
            .single();

    if (profileError || !profile) {
        await supabaseClient.auth.signOut();
        showMessage(
            "loginMessage",
            "Votre profil n'est pas encore disponible."
        );
        return;
    }

    if (profile.status !== "approved") {
        await supabaseClient.auth.signOut();

        showMessage(
            "loginMessage",
            "Votre compte est en attente de validation par la direction."
        );
        return;
    }

    currentUser = data.user;
    currentProfile = profile;

    await openApplication();
}

$("loginForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    await login(
        $("email").value.trim(),
        $("password").value
    );
});

/* 6. CREATION D'UN COMPTE */

$("registerForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const name = $("registerName").value.trim();
    const email = $("registerEmail").value.trim();
    const password = $("registerPassword").value;

    showMessage(
        "registerMessage",
        "Enregistrement de votre demande...",
        "success"
    );

    const { error } = await supabaseClient.auth.signUp({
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
            "Impossible de créer la demande : " + error.message
        );
        return;
    }

    showMessage(
        "registerMessage",
        "Votre demande a été enregistrée. Elle doit être validée par la direction avant votre première connexion.",
        "success"
    );

    $("registerForm").reset();
});

/* 7. OUVERTURE DE L'APPLICATION */

async function openApplication() {
    setVisible("loginPage", false);
    setVisible("registerPage", false);
    setVisible("app", true);

    const name = currentProfile.full_name || currentUser.email;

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
            "Fonction : " + currentProfile.role;
    }

    const isAdmin = currentProfile.role === "admin";

    setVisible("adminMenu", isAdmin);

    showSection("home");

    await loadSchedule();
}

/* 8. DECONNEXION */

async function logout() {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        alert("Impossible de vous déconnecter.");
        return;
    }

    currentUser = null;
    currentProfile = null;

    showLogin();
}

async function restoreSession() {
    const { data, error } =
        await supabaseClient.auth.getSession();

    if (error || !data.session) {
        showLogin();
        return;
    }

    currentUser = data.session.user;

    const { data: profile, error: profileError } =
        await supabaseClient
            .from(TABLES.profiles)
            .select("id, full_name, role, status")
            .eq("id", currentUser.id)
            .single();

    if (profileError || !profile || profile.status !== "approved") {
        await supabaseClient.auth.signOut();
        showLogin();
        return;
    }

    currentProfile = profile;
    await openApplication();
}

/* 9. PLANNING PERSONNEL */

async function loadSchedule() {
    if (!currentUser) return;

    const { data, error } = await supabaseClient
        .from(TABLES.schedules)
        .select("work_date, start_time, end_time, description")
        .eq("user_id", currentUser.id)
        .order("work_date", { ascending: true });

    if (error) {
        console.error("Erreur planning :", error.message);
        return;
    }

    if (!data || data.length === 0) {
        return;
    }

    const container = $("mySchedule");
    const home = $("homeSchedule");

    if (!container) return;

    container.replaceChildren();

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

    if (home) {
        home.replaceChildren();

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

/* 10. DEMANDES DE CONGES */

$("leaveForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser) return;

    const start = $("leaveStart").value;
    const end = $("leaveEnd").value;

    if (end < start) {
        alert("La date de fin doit être postérieure à la date de début.");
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
        alert("Erreur : " + error.message);
        return;
    }

    $("leaveForm").reset();

    alert("Votre demande a été envoyée à la direction.");

    await loadLeaves();
});

async function loadLeaves() {
    if (!currentUser) return;

    const { data, error } = await supabaseClient
        .from(TABLES.leaves)
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) return;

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
            createElement("p", "Statut : " + item.status)
        );

        container.appendChild(card);
    });
}

/* 11. ECHANGES D'HORAIRES */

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
        alert("Erreur lors de l'envoi : " + error.message);
        return;
    }

    $("exchangeForm").reset();

    alert("Votre proposition a été enregistrée.");

    await loadExchanges();
});

async function loadExchanges() {
    if (!currentUser) return;

    const { data, error } = await supabaseClient
        .from(TABLES.exchanges)
        .select("*")
        .eq("requester_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) return;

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
                formatDate(item.my_date) +
                " : " + item.my_hours
            )
        );

        card.appendChild(
            createElement(
                "p",
                "Horaire souhaité : " + item.colleague_hours
            )
        );

        card.appendChild(
            createElement("p", "Statut : " + item.status)
        );

        container.appendChild(card);
    });
}

/* 12. ADMINISTRATION DES ACCES */

async function loadAccessRequests() {
    if (!currentProfile || currentProfile.role !== "admin") {
        return;
    }

    const { data, error } = await supabaseClient
        .from(TABLES.profiles)
        .select("id, full_name, role, status")
        .eq("status", "pending");

    if (error) {
        console.error(error.message);
        return;
    }

    const container = $("accessRequests");
    if (!container) return;

    container.replaceChildren();

    if (!data || data.length === 0) {
        container.appendChild(
            createElement("p", "Aucune demande en attente.")
        );
        return;
    }

    data.forEach(profile => {
        const card = createElement("div", "", "request-card");

        card.appendChild(
            createElement("h3", profile.full_name || "Collaborateur")
        );

        card.appendChild(
            createElement("p", "Compte en attente de validation")
        );

        const actions = createElement("div", "", "request-actions");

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
    if (!currentProfile || currentProfile.role !== "admin") {
        alert("Accès administrateur requis.");
        return;
    }

    const { error } = await supabaseClient.rpc(
        approved ? "approve_user_access" : "reject_user_access",
        { target_user_id: userId }
    );

    if (error) {
        alert("Action impossible : " + error.message);
        return;
    }

    alert(
        approved
            ? "Accès autorisé."
            : "Demande refusée."
    );

    await loadAccessRequests();
}

/* 13. SURVEILLANCE DE LA SESSION */

supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
        currentUser = null;
        currentProfile = null;
        showLogin();
    }
});

/* 14. DEMARRAGE */

document.addEventListener("DOMContentLoaded", restoreSession);

