/**
 * settings.js — configuration centrale de la plateforme Ondo.
 *
 * Toutes les valeurs réglables sont ici, et nulle part ailleurs.
 * Les SECRETS ne sont jamais écrits dans ce fichier : ils sont lus depuis
 * l'environnement du processus (variables fournies par le mécanisme de
 * déploiement : systemd EnvironmentFile, secrets Docker, gestionnaire du PaaS…).
 * En local, un fichier `.env` (non versionné) peut être chargé avec
 * `node --env-file=.env index.js`.
 *
 * Seule la fonction `publicConfig()` produit des valeurs destinées au navigateur.
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const str = (name, fallback = '') => (env[name] ?? fallback).toString().trim();
const int = (name, fallback) => {
  const v = Number.parseInt(env[name] ?? '', 10);
  return Number.isFinite(v) ? v : fallback;
};
const num = (name, fallback) => {
  const v = Number.parseFloat(env[name] ?? '');
  return Number.isFinite(v) ? v : fallback;
};
const bool = (name, fallback) => {
  const v = (env[name] ?? '').toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(v)) return true;
  if (['0', 'false', 'no', 'off'].includes(v)) return false;
  return fallback;
};
const list = (name, fallback = []) => {
  const v = env[name];
  if (!v) return fallback;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
};

const cpuCount = Math.max(1, os.cpus()?.length || 1);
const NODE_ENV = str('NODE_ENV', 'development');
const PUBLIC_URL = str('PUBLIC_URL', `http://localhost:${int('PORT', 3000)}`).replace(/\/+$/, '');

const settings = {
  root: ROOT,
  env: NODE_ENV,
  isProduction: NODE_ENV === 'production',

  /* ------------------------------------------------------------------ */
  /* Identité de la marque                                               */
  /* ------------------------------------------------------------------ */
  brand: {
    name: 'Ondo',
    tagline: 'Des vidéos qui circulent librement.',
    description:
      'Ondo est une plateforme vidéo indépendante, gratuite et sans publicité : publiez, regardez et partagez des vidéos en haute qualité.',
    themeColor: '#0D0F14',
    accent: '#35E0B5',
  },

  /* Informations légales affichées dans les pages CGU / confidentialité. */
  legal: {
    operatorName: str('LEGAL_OPERATOR_NAME', ''),
    operatorAddress: str('LEGAL_OPERATOR_ADDRESS', ''),
    contactEmail: str('LEGAL_CONTACT_EMAIL', ''),
    hostingProvider: str('LEGAL_HOSTING_PROVIDER', ''),
    dpoEmail: str('LEGAL_DPO_EMAIL', ''),
    minimumAge: int('LEGAL_MINIMUM_AGE', 15),
    effectiveDate: str('LEGAL_EFFECTIVE_DATE', '2026-12-15'),
  },

  /* ------------------------------------------------------------------ */
  /* Serveur                                                              */
  /* ------------------------------------------------------------------ */
  server: {
    port: int('PORT', 3000),
    host: str('HOST', '0.0.0.0'),
    publicUrl: PUBLIC_URL,
    /** Nombre de proxys de confiance devant Node (Cloudflare, Nginx…). */
    trustProxy: int('TRUST_PROXY_HOPS', 1),
    /** Rôles : `all` (web + worker), `web` ou `worker`. Surchargé par --role=. */
    role: str('APP_ROLE', 'all'),
    requestBodyLimit: '1mb',
    shutdownGraceMs: 25_000,
  },

  /* ------------------------------------------------------------------ */
  /* Supabase                                                             */
  /* ------------------------------------------------------------------ */
  supabase: {
    url: str('SUPABASE_URL').replace(/\/+$/, ''),
    /** Clé publique (anon / publishable) : n'autorise que ce que la RLS permet. */
    anonKey: str('SUPABASE_ANON_KEY'),
    /** Clé service role / secret : JAMAIS transmise au navigateur. */
    serviceRoleKey: str('SUPABASE_SERVICE_ROLE_KEY'),
    /** Secret JWT (projets à clés symétriques HS256). Vide = vérification par JWKS. */
    jwtSecret: str('SUPABASE_JWT_SECRET'),
    /** URL Postgres directe — utilisée uniquement par scripts/migrate.js et scripts/backup.js. */
    dbUrl: str('SUPABASE_DB_URL'),
    buckets: {
      avatars: 'avatars',
      banners: 'banners',
      thumbnails: 'thumbnails',
      backups: 'backups',
    },
  },

  /* ------------------------------------------------------------------ */
  /* Cloudflare R2 (stockage exclusif des médias vidéo)                   */
  /* ------------------------------------------------------------------ */
  r2: {
    accountId: str('R2_ACCOUNT_ID'),
    accessKeyId: str('R2_ACCESS_KEY_ID'),
    secretAccessKey: str('R2_SECRET_ACCESS_KEY'),
    /** Surcharge d'endpoint (tests S3-compatibles). Par défaut : https://<account>.r2.cloudflarestorage.com */
    endpoint: str('R2_ENDPOINT'),
    region: str('R2_REGION', 'auto'),
    forcePathStyle: bool('R2_FORCE_PATH_STYLE', true),
    /** Bucket privé : uploads en cours + vidéos privées (accès uniquement par URL signée). */
    privateBucket: str('R2_PRIVATE_BUCKET', 'ondo-private'),
    /** Bucket public : vidéos publiques et non répertoriées, servies via un domaine personnalisé. */
    publicBucket: str('R2_PUBLIC_BUCKET', 'ondo-public'),
    /** URL publique du bucket public (domaine personnalisé relié au bucket, avec cache Cloudflare). */
    publicBaseUrl: str('R2_PUBLIC_BASE_URL').replace(/\/+$/, ''),
    /** Purge du cache Cloudflare (facultatif) lors d'un passage public → privé. */
    cloudflareZoneId: str('CLOUDFLARE_ZONE_ID'),
    cloudflareApiToken: str('CLOUDFLARE_API_TOKEN'),
    presignTtlSeconds: {
      uploadPart: int('R2_PRESIGN_UPLOAD_TTL', 3600),
      playback: int('R2_PRESIGN_PLAYBACK_TTL', 6 * 3600),
    },
    /** Budget de stockage (Go). Les nouveaux uploads sont refusés au-delà. 0 = pas de plafond logiciel. */
    storageBudgetGb: num('R2_STORAGE_BUDGET_GB', 0),
    /** Tarifs utilisés pour l'estimation des coûts (USD) — à vérifier sur la page tarifaire Cloudflare. */
    pricing: {
      storagePerGbMonth: num('R2_PRICE_STORAGE_GB_MONTH', 0.015),
      classAPerMillion: num('R2_PRICE_CLASS_A_MILLION', 4.5),
      classBPerMillion: num('R2_PRICE_CLASS_B_MILLION', 0.36),
      freeStorageGb: num('R2_FREE_STORAGE_GB', 10),
      freeClassAMillion: num('R2_FREE_CLASS_A_MILLION', 1),
      freeClassBMillion: num('R2_FREE_CLASS_B_MILLION', 10),
    },
  },

  /* ------------------------------------------------------------------ */
  /* Authentification & sessions                                          */
  /* ------------------------------------------------------------------ */
  auth: {
    cookiePrefix: 'ondo',
    /** Durée de vie du cookie de rafraîchissement (la révocation reste gérée par Supabase). */
    refreshCookieMaxAgeDays: int('AUTH_REFRESH_COOKIE_DAYS', 30),
    secureCookies: bool('AUTH_SECURE_COOKIES', NODE_ENV === 'production'),
    password: {
      minLength: 10,
      maxLength: 128,
      /** Nombre minimal de classes de caractères (minuscule, majuscule, chiffre, symbole). */
      minClasses: 3,
    },
    username: { minLength: 3, maxLength: 30, pattern: '^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$' },
    reserved: [
      'admin', 'administrator', 'root', 'support', 'help', 'aide', 'ondo', 'moderation', 'moderator',
      'api', 'assets', 'static', 'settings', 'studio', 'upload', 'login', 'signup', 'logout', 'system',
      'security', 'staff', 'official', 'officiel', 'team', 'equipe', 'null', 'undefined', 'me',
    ],
    /** Délai minimal (ms) entre l'affichage et l'envoi du formulaire d'inscription (anti-robots). */
    signupMinFillMs: int('AUTH_SIGNUP_MIN_FILL_MS', 2500),
    /** Durée de cache de l'état de session / compte côté serveur. */
    sessionCheckCacheMs: 30_000,
    passwordResetRedirectPath: '/reset-password',
  },

  /* ------------------------------------------------------------------ */
  /* Sécurité & limitation des requêtes                                   */
  /* ------------------------------------------------------------------ */
  security: {
    /** Clé HMAC pour signer les jetons de lecture et de formulaires. Obligatoire en production. */
    appSecret: str('APP_SECRET'),
    /** Jeton bearer des routes de supervision interne (/internal/*). */
    maintenanceToken: str('MAINTENANCE_TOKEN'),
    allowedOrigins: list('ALLOWED_ORIGINS', [PUBLIC_URL]),
    rateLimits: {
      global: { windowMs: 60_000, max: int('RL_GLOBAL_PER_MIN', 600) },
      /** Par adresse IP (large : plusieurs personnes peuvent partager une IP). */
      login: { windowMs: 15 * 60_000, max: int('RL_LOGIN_PER_15MIN', 30) },
      /** Par compte visé (stricte : bloque le test de mots de passe sur un compte). */
      loginAccount: { windowMs: 15 * 60_000, max: int('RL_LOGIN_ACCOUNT_PER_15MIN', 8) },
      signup: { windowMs: 60 * 60_000, max: int('RL_SIGNUP_PER_HOUR', 5) },
      passwordReset: { windowMs: 60 * 60_000, max: 5 },
      write: { windowMs: 60_000, max: int('RL_WRITE_PER_MIN', 60) },
      comment: { windowMs: 60_000, max: int('RL_COMMENT_PER_MIN', 8) },
      report: { windowMs: 60 * 60_000, max: int('RL_REPORT_PER_HOUR', 20) },
      search: { windowMs: 60_000, max: int('RL_SEARCH_PER_MIN', 90) },
      uploadCreate: { windowMs: 60 * 60_000, max: int('RL_UPLOAD_CREATE_PER_HOUR', 30) },
      imageUpload: { windowMs: 60 * 60_000, max: 40 },
    },
  },

  /* ------------------------------------------------------------------ */
  /* Upload vidéo direct vers R2 (multipart présigné)                     */
  /* ------------------------------------------------------------------ */
  upload: {
    acceptedExtensions: ['mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi'],
    /** Taille des parties : R2 impose des parties de taille identique (sauf la dernière), 5 Mio minimum. */
    minPartSizeBytes: 8 * 1024 * 1024,
    maxPartSizeBytes: 512 * 1024 * 1024,
    maxParts: 10_000,
    /** Limite technique de R2 pour un objet multipart (~4,995 Tio). Pas de plafond arbitraire en dessous. */
    technicalMaxBytes: 4.995 * 1024 ** 4,
    /** Durée de vie d'une session d'upload inachevée avant nettoyage. */
    sessionTtlHours: int('UPLOAD_SESSION_TTL_HOURS', 7 * 24),
    /** Nombre maximal d'uploads simultanément ouverts par utilisateur. */
    maxOpenSessionsPerUser: int('UPLOAD_MAX_OPEN_SESSIONS', 5),
  },

  /* ------------------------------------------------------------------ */
  /* Images (avatars, bannières, miniatures) — Supabase Storage           */
  /* ------------------------------------------------------------------ */
  images: {
    maxUploadBytes: 10 * 1024 * 1024,
    maxSourcePixels: 50_000_000,
    acceptedFormats: ['png_pipe', 'jpeg_pipe', 'webp_pipe', 'image2', 'gif'],
    avatar: { size: 400 },
    banner: { width: 2560, height: 640 },
    thumbnail: { width: 1280, height: 720, smallWidth: 480, smallHeight: 270 },
    webpQuality: 82,
  },

  /* ------------------------------------------------------------------ */
  /* FFmpeg / encodage                                                    */
  /* ------------------------------------------------------------------ */
  ffmpeg: {
    ffmpegPath: str('FFMPEG_PATH', 'ffmpeg'),
    ffprobePath: str('FFPROBE_PATH', 'ffprobe'),
    /** Répertoire de travail temporaire (jamais un stockage durable). */
    workDir: str('WORK_DIR', path.join(os.tmpdir(), 'ondo-work')),
    /** Threads alloués à un encodage (0 = automatique). */
    threads: int('FFMPEG_THREADS', 0),
    /** Priorité système des encodeurs (nice). */
    niceLevel: int('FFMPEG_NICE', 10),
    /** Délai maximal d'encodage = durée × facteur + marge. */
    timeoutFactor: num('FFMPEG_TIMEOUT_FACTOR', 40),
    timeoutMarginMs: 15 * 60_000,
    /** Espace disque requis avant traitement = taille source × facteur + réserve. */
    diskSpaceFactor: num('WORK_DISK_FACTOR', 2.5),
    diskReserveBytes: 2 * 1024 ** 3,
  },

  encoding: {
    /** Résolutions autorisées (côté court de l'image). Aucune autre n'est proposée dans le sélecteur. */
    ladder: [360, 1440, 2160],
    /**
     * Une source plus petite que 1440p conserve une version à sa résolution réelle (« Qualité d'origine »),
     * sans jamais être agrandie ni présentée comme 1440p.
     */
    keepNativeBelow: 1440,
    maxFps: 60,
    segmentSeconds: 6,
    h264: {
      preset: str('H264_PRESET', 'slow'),
      profile: 'high',
      /** CRF de base par résolution — ajusté selon la complexité mesurée. */
      crf: { 360: 26, native: 23, 1440: 22, 2160: 22 },
      /** Débit plafond (kb/s) par résolution, pour un contenu de complexité moyenne à 30 i/s. */
      maxrateKbps: { 360: 1100, native: 6000, 1440: 14000, 2160: 26000 },
    },
    av1: {
      /** `auto` : activé pour les sources ≥ 1440p si la charge le permet ; `always` ; `off`. */
      mode: str('AV1_MODE', 'auto'),
      preset: int('AV1_PRESET', 8),
      crf: { 360: 38, native: 34, 1440: 32, 2160: 31 },
      maxrateKbps: { 360: 700, native: 4000, 1440: 9000, 2160: 16000 },
      /** Au-delà de cette durée (s), AV1 n'est pas produit en mode auto (coût de calcul). */
      autoMaxDurationSec: int('AV1_AUTO_MAX_DURATION', 3 * 3600),
    },
    hevc: {
      /** HEVC (H.265) optionnel pour Safari/Apple. Désactivé par défaut. */
      enabled: bool('HEVC_ENABLED', false),
      preset: str('HEVC_PRESET', 'medium'),
      crf: { 360: 28, native: 25, 1440: 24, 2160: 24 },
      maxrateKbps: { 360: 800, native: 4500, 1440: 10000, 2160: 18000 },
    },
    audio: {
      codec: 'aac',
      bitrateKbps: 128,
      channels: 2,
      sampleRate: 48000,
      maxTracks: 8,
    },
    /** Échantillonnage de la complexité : nombre d'extraits × durée. */
    complexitySamples: 6,
    complexitySampleSeconds: 2,
    thumbnailCandidates: 3,
    storyboard: { tileWidth: 160, tileHeight: 90, columns: 10, rows: 10, minInterval: 2, maxFrames: 400 },
  },

  /* ------------------------------------------------------------------ */
  /* File de traitement (worker)                                          */
  /* ------------------------------------------------------------------ */
  worker: {
    concurrency: int('WORKER_CONCURRENCY', Math.max(1, Math.floor(cpuCount / 8))),
    pollIntervalMs: int('WORKER_POLL_MS', 5000),
    leaseSeconds: 120,
    heartbeatMs: 30_000,
    maxAttempts: 4,
    /** Délai avant nouvelle tentative (s) : backoff exponentiel. */
    retryBaseSeconds: 60,
    /** Seuil de charge (loadavg / cpu) au-delà duquel aucun nouveau travail n'est pris. */
    maxLoadPerCpu: num('WORKER_MAX_LOAD_PER_CPU', 1.5),
    /** Mémoire libre minimale (octets) pour démarrer un encodage. */
    minFreeMemoryBytes: 512 * 1024 ** 2,
  },

  /* ------------------------------------------------------------------ */
  /* Diffusion & cache                                                    */
  /* ------------------------------------------------------------------ */
  cache: {
    /** Segments et init : immuables (chemin versionné par jeton de publication). */
    segmentsMaxAge: 365 * 24 * 3600,
    /** Playlists VOD : stables mais courtes, pour permettre retrait rapide. */
    manifestMaxAge: 300,
    thumbnailsMaxAge: 7 * 24 * 3600,
    staticAssetsMaxAge: 7 * 24 * 3600,
    apiPublicMaxAge: 30,
    /** Les ressources privées ne sont jamais mises en cache partagé. */
    privateCacheControl: 'private, no-store',
  },

  /* ------------------------------------------------------------------ */
  /* Modération automatisée                                               */
  /* ------------------------------------------------------------------ */
  moderation: {
    /** Fournisseur IA optionnel pour l'analyse fine (texte + images) : `anthropic` ou `none`. */
    provider: str('MODERATION_PROVIDER', env.ANTHROPIC_API_KEY ? 'anthropic' : 'none'),
    anthropicModel: str('MODERATION_ANTHROPIC_MODEL', 'claude-opus-5-5'),
    /** Nombre d'images extraites d'une vidéo pour l'analyse. */
    videoFrameSamples: int('MODERATION_FRAME_SAMPLES', 6),
    thresholds: {
      /** Au-dessus : décision appliquée. Entre review et act : surveillance / visibilité réduite. */
      act: num('MODERATION_ACT_THRESHOLD', 0.85),
      review: num('MODERATION_REVIEW_THRESHOLD', 0.6),
      /** Lors d'un recours, la sanction n'est maintenue que si la confiance dépasse ce seuil. */
      appealUphold: num('MODERATION_APPEAL_UPHOLD', 0.9),
    },
    /** Fenêtre de prise en compte des infractions pour l'escalade des sanctions. */
    strikeWindowDays: 90,
    maxLinksInComment: 2,
    duplicateCommentWindowMinutes: 10,
    newAccountHours: 24,
    /** Signalements : fenêtre de détection des campagnes coordonnées. */
    coordinatedReportWindowMinutes: 30,
    coordinatedReportMinCount: 6,
  },

  /* ------------------------------------------------------------------ */
  /* Notifications                                                        */
  /* ------------------------------------------------------------------ */
  notifications: {
    /** Regroupement : pas plus d'une notification « réaction » par ressource et par heure. */
    reactionCooldownMinutes: 60,
    pageSize: 30,
    retentionDays: 180,
    /** Fréquence de vérification des nouvelles notifications par le navigateur (onglet ouvert). */
    pollIntervalMs: int('NOTIFICATIONS_POLL_MS', 60_000),
  },

  /* ------------------------------------------------------------------ */
  /* Lecture & statistiques                                               */
  /* ------------------------------------------------------------------ */
  playback: {
    historyMinIntervalMs: 10_000,
    viewThresholdSeconds: 10,
    viewDedupHours: 6,
    statsFlushIntervalMs: 10_000,
  },

  /* ------------------------------------------------------------------ */
  /* Maintenance automatisée                                              */
  /* ------------------------------------------------------------------ */
  maintenance: {
    enabled: bool('MAINTENANCE_ENABLED', true),
    intervals: {
      stalledJobsMs: 60_000,
      expiredUploadsMs: 15 * 60_000,
      orphanReconcileMs: 6 * 3600_000,
      trendingRefreshMs: 10 * 60_000,
      lexiconRefreshMs: 3600_000,
      metricsMs: 15 * 60_000,
      retentionMs: 24 * 3600_000,
      healthMs: 60_000,
    },
    /** Un objet R2 sans référence n'est supprimé qu'après ce délai de grâce. */
    orphanGraceHours: 48,
    searchHistoryRetentionDays: 180,
    watchHistoryRetentionDays: 0, // 0 = conservé jusqu'à suppression par l'utilisateur
    alertWebhookUrl: str('ALERT_WEBHOOK_URL'),
    backupDir: str('BACKUP_DIR', path.join(ROOT, '.backups')),
    backupRetention: int('BACKUP_RETENTION', 14),
  },

  logging: {
    level: str('LOG_LEVEL', NODE_ENV === 'production' ? 'info' : 'debug'),
  },
};

/** Paramètres exposés au navigateur — aucune donnée secrète. */
export function publicConfig() {
  return {
    brand: settings.brand,
    legal: settings.legal,
    publicUrl: settings.server.publicUrl,
    upload: {
      acceptedExtensions: settings.upload.acceptedExtensions,
      minPartSizeBytes: settings.upload.minPartSizeBytes,
    },
    images: { maxUploadBytes: settings.images.maxUploadBytes },
    auth: {
      passwordMinLength: settings.auth.password.minLength,
      passwordMinClasses: settings.auth.password.minClasses,
      usernamePattern: settings.auth.username.pattern,
    },
    playback: {
      historyMinIntervalMs: settings.playback.historyMinIntervalMs,
      viewThresholdSeconds: settings.playback.viewThresholdSeconds,
    },
    ladder: settings.encoding.ladder,
    notifications: { pollIntervalMs: settings.notifications.pollIntervalMs },
    /** Durées de conservation réellement appliquées par la maintenance (affichées dans la politique de confidentialité). */
    retention: {
      notificationsDays: settings.notifications.retentionDays,
      searchHistoryDays: settings.maintenance.searchHistoryRetentionDays,
      sessionDays: settings.auth.refreshCookieMaxAgeDays,
      uploadSessionHours: settings.upload.sessionTtlHours,
      backupCount: settings.maintenance.backupRetention,
      appealWindowDays: 90,
      dailyStatsDays: 400,
    },
  };
}

/** Vérifie la présence des paramètres indispensables. Retourne la liste des problèmes. */
export function validateSettings(role = settings.server.role) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  need(settings.supabase.url, 'SUPABASE_URL manquant');
  need(settings.supabase.anonKey, 'SUPABASE_ANON_KEY manquant');
  need(settings.supabase.serviceRoleKey, 'SUPABASE_SERVICE_ROLE_KEY manquant');
  need(settings.r2.accessKeyId && settings.r2.secretAccessKey, 'R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY manquants');
  need(settings.r2.accountId || settings.r2.endpoint, 'R2_ACCOUNT_ID (ou R2_ENDPOINT) manquant');
  if (settings.isProduction) {
    need(settings.security.appSecret.length >= 32, 'APP_SECRET (≥ 32 caractères) obligatoire en production');
    need(settings.server.publicUrl.startsWith('https://'), 'PUBLIC_URL doit être en https en production');
    need(settings.auth.secureCookies, 'AUTH_SECURE_COOKIES doit être actif en production');
  }
  if (role !== 'web' && settings.moderation.provider === 'anthropic') {
    need(Boolean(env.ANTHROPIC_API_KEY), 'MODERATION_PROVIDER=anthropic mais ANTHROPIC_API_KEY absent');
  }
  return problems;
}

export default settings;
