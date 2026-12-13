'use strict';

/**
 * KEWA — configuration centrale. Aucun fichier .env : tous les paramètres et secrets sont ici.
 *
 * Les champs marqués « SECRET » sont laissés vides dans le dépôt (il est public). Renseignez-les
 * uniquement sur le serveur. Pour reprendre l'ancien KEWA sans perdre les sessions WhatsApp ni les
 * comptes, recopiez les valeurs de l'ancien settings.js :
 *   supabase.url / supabase.serviceKey, auth.jwtSecret, security.sessionKey, mail.accounts.
 * security.sessionKey déchiffre les sessions WhatsApp existantes : ne la changez jamais.
 */

module.exports = {
    brand: 'KEWA',

    server: {
        port: 3001,
        host: '0.0.0.0',
        nodeEnv: 'production',                 // 'production' | 'development'
        trustProxy: 1,                         // 1 derrière Nginx / Cloudflare ; 0 si exposé directement
        publicBaseUrl: 'https://kewaa.site',   // utilisé dans les liens des e-mails
        pm2Name: 'kewa',
        timezone: 'Africa/Libreville',
        maxJsonBody: '256kb'
    },

    // Marque et site public (affichés dans le pied de page ; un réseau vide n'est pas affiché).
    brand: {
        name: 'KEWA',
        legalName: 'KEWA',
        contactEmail: '',
        country: 'Gabon',
        social: { facebook: '', instagram: '', linkedin: '', x: '', tiktok: '', youtube: '' }
    },

    supabase: {
        url: '',          // SECRET — ex. https://xxxx.supabase.co
        serviceKey: ''    // SECRET — clé service_role (jamais envoyée au navigateur)
    },

    // Envoi des e-mails d'approbation (connexion, création, récupération). Rotation + repli automatique.
    mail: {
        fromName: 'KEWA',
        accounts: [
            // { id: 'account1', user: 'adresse@gmail.com', pass: 'mot de passe d’application', host: 'smtp.gmail.com', port: 587 }   // SECRET
        ]
    },

    auth: {
        jwtSecret: '',    // SECRET — 32+ caractères. Le changer déconnecte tout le monde.
        cfg: {
            SESSION_COOKIE: 'kewa_session',
            LANG_COOKIE: 'kewa_lang',
            SESSION_TTL: '30d',
            SESSION_MAX_AGE_MS: 30 * 24 * 60 * 60 * 1000,
            REQUEST_TTL_MS: 10 * 60 * 1000,      // validité d'une demande envoyée par e-mail (usage unique)
            APPROVED_GRACE_MS: 2 * 60 * 1000,    // délai laissé à l'appareil demandeur pour récupérer une demande acceptée
            MAX_PENDING_PER_EMAIL: 5,
            EMAIL_COOLDOWN_MS: 45 * 1000,
            EMAIL_PER_HOUR: 8,
            CREATE_PER_IP_PER_DAY: 3,
            PASSWORD_MIN: 10,
            LOGIN_FAILS_BEFORE_LOCK: 8,          // échecs de mot de passe / code 2FA avant blocage temporaire
            LOCK_MS: 15 * 60 * 1000,
            SESSION_RENEW_MS: 24 * 60 * 60 * 1000, // session utilisée : prolongée de 30 j au plus une fois par jour (jamais d'expiration en cours d'usage)
            SESSION_TOUCH_MS: 10 * 60 * 1000     // fréquence maximale de mise à jour de « dernière activité » d'une session
        },
        totpIssuer: 'KEWA'
    },

    // Comptes administrateurs : rôle « admin » dans owners.role. Cette liste promeut les adresses au démarrage.
    admin: {
        emails: []        // ex. ['vous@exemple.com']
    },

    security: {
        sessionKey: '',   // SECRET — chiffre les sauvegardes WhatsApp et déchiffre les anciennes sessions KEWA1:
        dirMode: 0o700,
        fileMode: 0o600
    },

    // Fournisseur IA principal : FreeModel.in (API compatible OpenAI).
    ai: {
        baseUrl: 'https://freemodel.in/v1',
        apiKey: '',              // SECRET — clé fm_… (Dashboard FreeModel > API Keys)
        defaultModel: '',        // vide = choisi dans Administration > IA parmi les modèles réellement listés par /models
        maxConcurrent: 3,        // 3 requêtes parallèles sur l'offre gratuite FreeModel, 10 sur les offres payantes
        queueMax: 200,           // demandes en attente au-delà desquelles on refuse poliment
        queueTimeoutMs: 45000,   // durée maximale d'attente dans la file
        requestTimeoutMs: 60000, // délai d'expiration d'un appel non diffusé
        streamTimeoutMs: 180000,
        maxRetries: 2,           // 429 / 502 / 503 / 529 uniquement, en respectant Retry-After
        quotaPauseMs: 5 * 60 * 1000,   // jetons épuisés (402) : pause puis reprise automatique, doublée tant que le quota reste épuisé…
        maxPauseMs: 60 * 60 * 1000,    // …sans dépasser ce plafond. Une clé remplacée dans settings.js est relue sans redémarrage.
        retryWindowHours: 24,          // une réponse WhatsApp retardée est relancée automatiquement pendant cette durée
        modelsCacheMs: 10 * 60 * 1000,
        maxToolRounds: 3,
        replyMaxTokens: 2048,    // FreeModel relève toute valeur inférieure à 2048
        temperature: 0.6
    },

    whatsapp: {
        // Moteur unique : Baileys 7.2.0 (@whiskeysockets/baileys), appareil lié (QR ou code à 8 caractères).
        sessionsDir: 'sessions/baileys',    // un dossier isolé par numéro (creds.json + clés Signal)
        backupsDir: 'sessions/baileys/.backups',
        // Couple système/navigateur reconnu par WhatsApp (obligatoire pour la liaison par code) ; affiché sur le
        // téléphone dans « Appareils connectés » sous la forme « Chrome (Ubuntu) ».
        browser: ['Ubuntu', 'Chrome', '22.04.4'],
        pairingCodePrefix: 'KEWA',          // 0 à 8 caractères parmi 1-9 et A-Z sans I, O, U ; vide = code entièrement aléatoire
        pairingTimeoutMs: 3 * 60 * 1000,    // validité affichée d'un code ; aucun fichier n'est supprimé à l'expiration
        qrTimeoutMs: 30 * 1000,             // durée d'affichage de chaque QR (WhatsApp fournit une série de QR)
        qrRefreshCycles: 2,                 // séries de QR renouvelées automatiquement avant de demander une action
        linkWindowMs: 6 * 60 * 1000,        // durée maximale d'une tentative de liaison
        syncFullHistory: false,             // KEWA n'a pas besoin de l'historique complet : liaison plus rapide
        connectTimeoutMs: 30 * 1000,
        queryTimeoutMs: 60 * 1000,
        keepAliveMs: 25 * 1000,
        restoreConcurrency: 2,              // reconnexions simultanées au démarrage
        restoreSpacingMs: 1500,
        reconnectBaseMs: 5000,
        reconnectMaxMs: 5 * 60 * 1000,
        logoutConfirmations: 2,             // refus 401 consécutifs avant de considérer la liaison révoquée (jamais supprimée)
        sendsPerMinute: 25                  // plafond d'envois par numéro
    },

    limits: {
        maxNumbersPerUser: 5,
        maxInstallationsPerUser: 20,
        maxCustomAgentsPerUser: 15,
        maxKnowledgePerInstallation: 300,
        knowledgeItemMaxChars: 4000,
        repliesPerContactPerHour: 40,
        defaultDailyReplies: 500
    },

    // Conservation des données (optimisation Supabase).
    retention: {
        activityDays: 30,
        moderationDays: 90,                  // historique des actions de modération
        conversationMessagesKept: 14,        // fenêtre glissante conservée par conversation
        conversationIdleDays: 90,
        recordsClosedDays: 365,
        cleanupIntervalMs: 6 * 60 * 60 * 1000
    },

    identity: {
        autoGenerate: true,      // génère au démarrage les identités manquantes (si l'IA est configurée)
        recentRenameDays: 45     // durée d'affichage de l'ancien nom après une évolution du vocabulaire
    }
};
