# Ondo — plateforme vidéo indépendante

Ondo est une plateforme de partage de vidéos **entièrement gratuite et sans publicité**. Elle n'a ni offre premium, ni monétisation, ni application mobile : c'est un site web qui fonctionne dans Safari sur iPhone, Chrome sur Android et les navigateurs de bureau.

- **Backend** : Node.js 22 et Express 5.
- **Base de données et comptes** : Supabase (PostgreSQL, Auth). Supabase Storage ne sert qu'aux images : avatars, bannières, miniatures, sauvegardes.
- **Vidéos** : Cloudflare R2, qui est le seul stockage des vidéos.
- **Traitement** : FFmpeg, avec une sortie HLS en fMP4 (CMAF).
- **Frontend** : HTML, CSS, SVG et JavaScript natifs, sans framework.

Le nom, le logo (une onde dans un carré aux coins arrondis), la palette (menthe #35E0B5 vers azur #2A9DF4, encre #0D0F14) et l'association des polices Bricolage Grotesque et Manrope (licence OFL, auto-hébergées) ont été créés pour ce projet.

---

## Sommaire

1. [Fonctionnalités](#1-fonctionnalités)
2. [Architecture et arborescence](#2-architecture-et-arborescence)
3. [Prérequis et dépendances](#3-prérequis-et-dépendances)
4. [Configurer Supabase](#4-configurer-supabase)
5. [Configurer Cloudflare R2](#5-configurer-cloudflare-r2)
6. [Configuration : settings.js et variables d'environnement](#6-configuration--settingsjs-et-variables-denvironnement)
7. [Démarrage et déploiement](#7-démarrage-et-déploiement)
8. [Cycle de vie d'une vidéo](#8-cycle-de-vie-dune-vidéo)
9. [Sécurité](#9-sécurité)
10. [Modération automatique](#10-modération-automatique)
11. [Exploitation automatisée](#11-exploitation-automatisée)
12. [Vie privée](#12-vie-privée)
13. [Tests et résultats](#13-tests-et-résultats)
14. [Intégrations restant à configurer](#14-intégrations-restant-à-configurer)
15. [Limites connues](#15-limites-connues)

---

## 1. Fonctionnalités

**Comptes**
- Inscription et connexion par e-mail et mot de passe, avec double saisie et jauge de robustesse alignée sur les règles du serveur.
- Protection anti-robot sans service tiers : champ piège, délai minimal de remplissage, jeton de formulaire signé, limitation par adresse IP.
- Limitation des tentatives de connexion par IP et par compte. Le message d'erreur reste générique pour ne pas révéler si un compte existe.
- Réinitialisation du mot de passe par lien, changement de mot de passe, liste des appareils connectés avec déconnexion à distance (un appareil ou tous).
- Aucun code à usage unique, aucune connexion Google ou Apple, aucune confirmation d'e-mail.

**Vidéos**
- Envoi direct du navigateur vers R2 en multipart présigné, plusieurs parties en parallèle.
- Progression détaillée : pourcentage, octets, vitesse, temps restant.
- Reprise après coupure réseau ou fermeture de l'onglet. Le fichier est retrouvé grâce à son empreinte et seules les parties manquantes sont renvoyées.
- Pause, annulation, nettoyage automatique des sessions expirées.
- Formats MP4, MOV, MKV, WebM et AVI, détectés par le contenu réel (FFprobe) et non par l'extension.
- Aucune limite arbitraire de taille ni de durée. La seule borne est la limite technique d'un objet R2 (environ 5 Tio).
- Qualités produites : **360p, 1440p, 2160p** quand la source le permet, plus une « Qualité d'origine » pour les sources intermédiaires (par exemple 720p ou 1080p). Une vidéo n'est **jamais agrandie**.
- Codecs : H.264 toujours (compatibilité universelle). AV1 seulement s'il est utile (sources d'au moins 1440p, durée bornée, encodeur présent). H.265 en option.
- Compression adaptative : le débit est réglé selon la complexité mesurée de la source, sans jamais dépasser son propre débit.
- Images à 60 i/s conservées, ramenées à 30 i/s en 360p.
- HDR (PQ/HLG) converti en SDR BT.709.
- Plusieurs pistes audio, chacune avec sa langue.
- Sous-titres WebVTT ou SRT importés (SRT converti en VTT). Ils ne sont pas générés automatiquement.
- Miniatures : 3 candidates extraites automatiquement, ou une image importée.
- Storyboard (planche d'aperçus) pour la barre de progression.
- Visibilité publique, non répertoriée ou privée, contrôlée côté serveur. Une vidéo privée est servie par URL signée et peut être partagée avec des personnes invitées.

**Lecteur**
- Lecture et pause, volume et muet, plein écran, mode cinéma, mini-lecteur qui continue pendant la navigation.
- Qualité automatique (par défaut) ou manuelle, vitesse de lecture, sous-titres, choix de la piste audio.
- Aperçu des miniatures au survol de la barre de progression.
- Lecture automatique de la vidéo suivante, désactivable, et reprise là où l'on s'était arrêté.
- Raccourcis clavier : espace, k, j, l, flèches, f, t, m, c, i, de 0 à 9, < et >.
- Gestes tactiles : double appui pour avancer ou reculer de 10 s.
- Gestion des erreurs avec bouton « Réessayer ».

**Social et découverte**
- J'aime et je n'aime pas.
- Commentaires : réponses, modification, suppression, réactions, épinglage par le créateur, signalement, pagination, tri.
- Abonnements avec cloche de notification.
- Partage avec horodatage, aperçus Open Graph et Twitter.
- Playlists : création, modification, suppression, réordonnancement par glisser-déposer ou par flèches, visibilité, lecture aléatoire.
- « À regarder plus tard » et historique.
- Centre de notifications, avec préférences par type et notifications du navigateur (API Notification, sans service worker ni PWA).
- Recherche de vidéos, chaînes, utilisateurs, playlists, catégories et tags :
  - suggestions et correction des fautes (similarité trigramme) ;
  - historique de recherche ;
  - tri par pertinence, date ou popularité ;
  - filtres de durée, de date et de catégorie.
- Accueil en sections :
  - reprise de lecture, abonnements, « Pour vous », tendances, nouveaux créateurs, dernières vidéos, catégories ;
  - les recommandations sont diversifiées (pas plus de deux vidéos par chaîne et par page) et réservent une part aux créateurs récents.

**Studio du créateur** : vue d'ensemble, tableau des vidéos, suivi du traitement, modification des informations, miniatures, sous-titres, accès privés, statistiques quotidiennes (vues, durée regardée, réactions, commentaires), relance d'un traitement en échec, suppression.

**Pages institutionnelles** : aide, conditions d'utilisation, politique de confidentialité, règles communautaires, mentions légales.

---

## 2. Architecture et arborescence

```
video-platform/
├── index.js              Serveur : API REST, rendu de la coquille HTML (Open Graph), rôles web / worker
├── settings.js           Configuration centralisée (aucune valeur secrète en dur ; secrets lus dans l'environnement)
├── public/
│   ├── index.html        Coquille de l'application monopage
│   ├── pages/            Une page par fichier (accueil, lecture, recherche, studio, paramètres…)
│   └── components/       Lecteur, mini-lecteur, commentaires, gestionnaire d'envoi, formulaires, menus…
├── assets/
│   ├── css/              base, layout, components, player, pages
│   ├── js/               dom, api, state, ui, router, app, theme-init ; vendor/hls.min.js (hls.js 1.7.5)
│   ├── images/           logo, favicon, image Open Graph par défaut, icône Apple
│   ├── icons/            sprite.svg (icônes SVG originales)
│   └── fonts/            Bricolage Grotesque et Manrope (WOFF2, OFL)
├── lib/                  Modules serveur indispensables : auth, media (FFmpeg), r2, supabase, worker,
│                         moderation, maintenance, validate, images, stats, log, errors
├── supabase/migrations/  Schéma SQL, fonctions, RLS, buckets Storage et données de référence
├── scripts/              migrate, setup-r2, check-config, backup
├── deploy/               Unités systemd (web, worker, sauvegarde) et exemple Caddy
├── tests/                unit, media, integration, e2e, helpers
├── Dockerfile, .env.example, package.json
```

**Rôles.** Le même code peut tourner sous trois rôles :
- `--role=web` : HTTP uniquement ;
- `--role=worker` : traitement vidéo et maintenance ;
- `--role=all` : les deux (par défaut).

On peut multiplier les instances web derrière un répartiteur et les workers sur d'autres machines. Les tâches sont distribuées par la base avec `FOR UPDATE SKIP LOCKED`, sans file externe.

**Chemins de données.**
- Une vidéo va du navigateur vers R2 (bucket privé) en multipart présigné, puis est encodée par le worker. Les rendus HLS sont écrits dans R2, dans le bucket public si la vidéo est publique ou non répertoriée, dans le bucket privé sinon.
- Les vidéos publiques sont servies par le domaine personnalisé du bucket public, mis en cache par Cloudflare. Les vidéos privées passent par `/api/play/:token/hls/...`, qui contrôle les droits et redirige vers des URL signées de courte durée.
- Les images (avatars, bannières, miniatures) sont réencodées en WebP par le serveur, puis stockées dans Supabase Storage.

---

## 3. Prérequis et dépendances

| Outil | Version | Rôle |
|---|---|---|
| Node.js | **22 ou plus récent** (testé avec 22.23.5) | Serveur, scripts, tests (`node --test`, `--env-file`) |
| FFmpeg / FFprobe | 6 ou plus récent (testé avec 6.1.1) avec `libx264` et `libwebp` ; facultatifs : `libsvtav1` (AV1), `libx265` (H.265), filtre `zscale` (HDR) | Analyse et encodage (rôle worker uniquement) |
| pg_dump | version majeure du serveur ou plus récente | Sauvegardes (`scripts/backup.js`) |

Dépendances npm (versions résolues dans `package-lock.json`) :

| Paquet | Version | Usage |
|---|---|---|
| express | 5.3.0 | Serveur HTTP |
| @supabase/supabase-js | 2.120.1 | Base de données, Auth, Storage (côté serveur uniquement) |
| @aws-sdk/client-s3 | 3.1190.0 | R2 (API compatible S3) |
| @aws-sdk/s3-request-presigner | 3.1190.0 | URL présignées (envoi multipart, lecture privée) |
| jose | 6.3.1 | Vérification locale des JWT Supabase (JWKS ou HS256) |
| helmet | 9.0.0 | En-têtes de sécurité et CSP |
| express-rate-limit | 8.7.6 | Limitation de débit |
| pg | 8.23.1 | Migrations (`scripts/migrate.js`) |
| hls.js | 1.7.5 | Lecture HLS adaptative, copié dans `assets/js/vendor/` |
| @anthropic-ai/sdk | 1.21.0 | Analyse de modération facultative |
| @fontsource-variable/* (dév.) | 5.3.2 | Source des polices copiées dans `assets/fonts` |

Pour les tests e2e, Playwright n'est pas une dépendance du projet : `npm install --no-save playwright && npx playwright install chromium`.

---

## 4. Configurer Supabase

1. **Créer un projet** sur supabase.com et noter la région, idéalement proche du serveur.
2. **Authentication → Sign In / Providers → Email** :
   - Email activé ;
   - **« Confirm email » désactivé** (exigence du cahier des charges : pas de code ni de confirmation par e-mail) ;
   - « Secure password change » désactivé : le serveur exige déjà le mot de passe actuel ;
   - longueur minimale du mot de passe : 10 (la vérification complète est faite par le serveur).
3. **Authentication → Providers** : laisser **tous les fournisseurs externes désactivés** (Google, Apple…), ainsi que **Phone** et les **liens magiques ou OTP**.
4. **Authentication → URL Configuration** :
   - Site URL : `https://votre-domaine` (même valeur que `PUBLIC_URL`) ;
   - Redirect URLs : ajouter `https://votre-domaine/reset-password`.
5. **Authentication → Emails → SMTP Settings** : configurer un SMTP (Brevo, Postmark, Amazon SES, Mailjet…). Le SMTP intégré de Supabase est limité à quelques e-mails par heure et n'est pas prévu pour la production. Seul l'e-mail « Reset password » est utilisé, et son modèle peut être traduit en français.
6. **Authentication → Rate Limits** : les valeurs par défaut conviennent, Ondo applique ses propres limites en amont.
7. **Clés** (Project Settings → API Keys / Data API) :
   - `SUPABASE_URL` ;
   - clé publique `anon` ou `publishable` → `SUPABASE_ANON_KEY` (utilisée par le serveur pour l'authentification, jamais nécessaire au navigateur) ;
   - clé `service_role` ou `secret` → `SUPABASE_SERVICE_ROLE_KEY`, **réservée au serveur** ;
   - facultatif : secret JWT hérité → `SUPABASE_JWT_SECRET`. Sans lui, les jetons sont vérifiés avec les clés de signature publiées (JWKS), ce qui est recommandé.
8. **Base de données** : Project Settings → Database → Connection string (URI, mode session) → `SUPABASE_DB_URL`, puis :
   ```bash
   node --env-file=.env scripts/migrate.js          # applique les 6 migrations, chacune une seule fois
   node --env-file=.env scripts/migrate.js --status
   ```
   La CLI Supabase fonctionne aussi : `supabase link` puis `supabase db push`. Les migrations créent :
   - le schéma complet (profils, chaînes, vidéos, rendus, tâches, sessions d'envoi, commentaires, réactions, playlists, notifications, recherche, statistiques, modération, recours, signalements, audit…) ;
   - les fonctions SQL : publication, compteurs, recherche, recommandations, file de tâches ;
   - la **RLS sur toutes les tables** du schéma `public` ;
   - les buckets Storage `avatars`, `banners` et `thumbnails` (publics, WebP uniquement), `private-media` et `backups` (privés) ;
   - les catégories.
9. Les extensions `pg_trgm` et `unaccent` sont activées par la migration. Aucune extension payante n'est requise.

---

## 5. Configurer Cloudflare R2

1. Cloudflare → **R2** : activer R2 (offre gratuite de 10 Go, sans frais de sortie).
2. **Créer deux buckets** (ou laisser `scripts/setup-r2.js` le faire si le jeton a les droits d'administration) :
   - `ondo-private` : envois en cours, originaux temporaires, vidéos privées. **Jamais public.**
   - `ondo-public` : rendus HLS des vidéos publiques et non répertoriées.
3. **Domaine personnalisé** pour `ondo-public` (Settings → Custom Domains), par exemple `media.votre-domaine` → `R2_PUBLIC_BASE_URL=https://media.votre-domaine`. Le cache Cloudflare s'applique alors aux segments, qui sont immuables et servis avec `Cache-Control: immutable`.
4. **Jeton API R2** (R2 → Manage R2 API Tokens) : « Object Read & Write » limité aux deux buckets, ou « Admin Read & Write » pour que `setup-r2.js` puisse créer les buckets. Noter :
   - `R2_ACCOUNT_ID` ;
   - `R2_ACCESS_KEY_ID` ;
   - `R2_SECRET_ACCESS_KEY` (**serveur uniquement**).
5. Appliquer CORS et cycle de vie :
   ```bash
   node --env-file=.env scripts/setup-r2.js
   ```
   Ce script :
   - autorise `PUT` depuis `PUBLIC_URL` sur le bucket privé, avec l'en-tête `ETag` exposé (nécessaire à l'envoi multipart) ;
   - autorise `GET` et `HEAD` sur le bucket public ;
   - ajoute une règle qui abandonne les envois multipart incomplets après 7 jours, en filet de sécurité.
6. Facultatif : purge immédiate du cache quand une vidéo est retirée ou passe en privé. Créer un jeton Cloudflare limité à « Zone → Cache Purge » → `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ZONE_ID`.

---

## 6. Configuration : settings.js et variables d'environnement

**`settings.js` est la seule source de configuration.** Il contient :
- les réglages du produit : identité, qualités, codecs, CRF et débits, segments, storyboard, limites de débit, seuils de modération, rétention, intervalles de maintenance, textes légaux par défaut ;
- la lecture des variables d'environnement (`str`, `int`, `num`, `bool`, `list`) ;
- `publicConfig()`, **la seule fonction qui produit des valeurs destinées au navigateur**. Elle ne contient aucun secret, ce que vérifient un test unitaire et un test d'intégration ;
- `validateSettings(role)`, qui empêche le démarrage en production si un réglage indispensable manque.

**Les secrets ne sont jamais écrits dans `settings.js` ni dans le dépôt.** Ils proviennent du mécanisme de déploiement :
- fichier `EnvironmentFile` en `chmod 600` hors du dépôt ;
- secrets Docker ou Kubernetes ;
- variables de la plateforme d'hébergement ;
- `.env` local, ignoré par git.

Le modèle complet et commenté se trouve dans [`.env.example`](.env.example). Variables indispensables :

| Variable | Secret | Rôle |
|---|---|---|
| `PUBLIC_URL` | non | URL publique, en https en production |
| `APP_SECRET` | **oui** | HMAC interne (jetons de lecture privée, formulaires), au moins 32 caractères |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | non | Projet Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **oui** | Accès serveur à la base |
| `SUPABASE_DB_URL` | **oui** | Migrations et sauvegardes |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` | non | Compte R2 |
| `R2_SECRET_ACCESS_KEY` | **oui** | Signature des requêtes R2 |
| `R2_PUBLIC_BASE_URL` | non | Domaine du bucket public |
| `MAINTENANCE_TOKEN` | **oui** | Accès à `/internal/status` |

Variables facultatives :
- `ANTHROPIC_API_KEY` (modération IA) ;
- `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ZONE_ID` (purge du cache) ;
- `ALERT_WEBHOOK_URL` (alertes) ;
- `LEGAL_*` (mentions légales) ;
- `AV1_MODE`, `HEVC_ENABLED`, `WORKER_CONCURRENCY`, `WORK_DIR`, `TRUST_PROXY_HOPS`, `RL_*`.

Vérification sans afficher aucun secret :

```bash
node --env-file=.env scripts/check-config.js   # variables, FFmpeg et encodeurs, connexion Supabase, R2, CORS
```

---

## 7. Démarrage et déploiement

```bash
cd video-platform
npm ci --omit=dev
cp .env.example .env             # puis remplir (ne jamais committer .env)
npm run db:migrate               # = node scripts/migrate.js (charger l'environnement : node --env-file=.env …)
node --env-file=.env scripts/setup-r2.js
node --env-file=.env scripts/check-config.js
node --env-file=.env index.js    # rôle all, port 3000
```

Scripts npm :

| Script | Commande |
|---|---|
| `start` | `node index.js` |
| `start:web` | `node index.js --role=web` |
| `start:worker` | `node index.js --role=worker` |
| `dev` | `node --watch index.js` |
| `test` | Tests unitaires |
| `test:media` | Tests média (FFmpeg) |
| `test:integration` | Tests d'intégration (Supabase et stockage) |
| `test:e2e` | Test navigateur |
| `db:migrate` | Migrations |
| `backup` | Sauvegarde |
| `check:config` | Vérification de la configuration |

**VPS avec systemd** (recommandé) :
1. Copier le projet dans `/opt/ondo`, créer l'utilisateur `ondo` et le fichier `/etc/ondo/ondo.env` (`chmod 600`).
2. Installer les unités :
   ```bash
   sudo cp deploy/ondo-web.service deploy/ondo-worker.service deploy/ondo-backup.* /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now ondo-web ondo-worker ondo-backup.timer
   ```
3. Placer un proxy inverse HTTPS devant le port 3000 (exemple : `deploy/Caddyfile`) et régler `TRUST_PROXY_HOPS` sur le nombre de proxys, Cloudflare compris s'il est devant.

**Docker** :
```bash
docker build -t ondo .
docker run -d --name ondo-web    --env-file /etc/ondo/ondo.env -p 3000:3000 ondo node index.js --role=web
docker run -d --name ondo-worker --env-file /etc/ondo/ondo.env -v ondo-work:/work ondo node index.js --role=worker
```

**Dimensionnement.**
- Le worker est le seul composant gourmand. Avec `libx264 -preset slow`, comptez environ 1 à 3 fois la durée de la vidéo par cœur pour une source 1080p : c'est un ordre de grandeur qui varie avec la complexité de l'image.
- AV1 en 2160p est nettement plus lent (`AV1_PRESET=8`, `AV1_AUTO_MAX_DURATION` borne la durée concernée).
- Le disque de travail doit offrir environ 2,5 fois la taille de la source (`WORK_DISK_FACTOR`). Le worker attend si l'espace ou la charge CPU sont insuffisants (`WORKER_MAX_LOAD_PER_CPU`).
- Les originaux ne restent pas sur le VPS : ils sont supprimés du disque à la fin de chaque tâche.

**Plusieurs instances web.** L'état du compte et de la session est mis en cache 30 s par instance (`auth.sessionCheckCacheMs`).
- Sur l'instance qui traite une déconnexion d'appareil ou une suspension, l'effet est immédiat.
- Sur les autres instances, il peut s'écouler **jusqu'à environ 30 secondes**.
- Le jeton d'accès Supabase étant de courte durée et le jeton de rafraîchissement révoqué tout de suite, une session révoquée ne peut pas être prolongée.

---

## 8. Cycle de vie d'une vidéo

1. **Création** : le navigateur reçoit un brouillon et une session multipart. La clé d'objet ne contient que des identifiants aléatoires.
2. **Envoi** : PUT de chaque partie sur une URL présignée valable 1 h et renouvelée au besoin. **Aucune clé R2 n'est transmise au navigateur.**
3. **Finalisation** : le serveur vérifie les parties (liste R2 comparée aux ETag), complète l'envoi multipart, contrôle la taille, puis met la tâche en file.
4. **Traitement** (worker) :
   1. téléchargement en flux sur le disque de travail ;
   2. FFprobe : format réel, flux, rotation, rapport d'aspect des pixels, HDR, pistes audio ;
   3. refus clair si le fichier n'est pas exploitable ;
   4. empreinte perceptuelle (détection des doublons) ;
   5. mesure de la complexité visuelle ;
   6. une passe FFmpeg par codec : décodage unique, `split` vers chaque rendu, audio AAC par piste, storyboard ;
   7. miniatures candidates et images d'analyse pour la modération.
5. **Vérification des sorties** pour chaque rendu :
   - playlist terminée ;
   - présence et taille non nulle de chaque segment ;
   - durée cohérente avec la source (±2 %, au moins 1,5 s) ;
   - codec et dimensions relus par FFprobe sur le premier segment.
6. **Envoi vers R2** des rendus avec `Content-MD5` : le stockage refuse tout objet altéré en transit. Le SHA-256 est conservé en métadonnée. Puis **vérification de présence et de taille** de chaque objet (HEAD).
7. **Validation de l'état final dans Supabase** : rendus enregistrés, durée, qualités, `processing_status = ready`. La publication est automatique si elle a été demandée et que la modération l'autorise.
8. **Seulement ensuite**, l'original est supprimé de R2 et le dossier de travail est effacé. Si l'une des étapes 4 à 7 échoue, l'original est conservé et la tâche est retentée avec une attente progressive : la seule copie exploitable n'est jamais supprimée.

---

## 9. Sécurité

**Secrets**
- Aucune clé secrète n'est envoyée au navigateur : service role, R2, APP_SECRET, Anthropic, JWT.
- Le navigateur ne parle qu'à l'API d'Ondo, et à R2 au travers d'URL présignées.
- Les journaux masquent les clés sensibles (`password`, `token`, `cookie`, `authorization`, `secret`…) et les adresses e-mail.

**Mots de passe et sessions**
- Les mots de passe sont stockés par Supabase Auth (bcrypt), jamais en clair ni dans les tables d'Ondo.
- Les sessions utilisent des cookies `HttpOnly` et `SameSite=Lax` (`Secure` en production) ; le jeton n'est jamais accessible au JavaScript.
- Les JWT sont vérifiés localement. La révocation de session est contrôlée en base.

**CSRF, XSS, injection SQL**
- CSRF : contrôle de l'origine (`Origin`, ou à défaut `Referer` / `Sec-Fetch-Site`) et en-tête `X-Ondo-Client` obligatoire sur toute requête qui modifie des données.
- XSS :
  - CSP stricte (`script-src 'self'`, aucun script en ligne) ;
  - le DOM est construit par `textContent` et jamais par `innerHTML` avec des données utilisateur ;
  - les sous-titres sont nettoyés (seules les balises i, b et u sont gardées).
- Injection SQL : uniquement des requêtes paramétrées (PostgREST, RPC) ; les entrées sont validées et normalisées (`lib/validate.js`).

**Base de données**
- RLS active sur toutes les tables exposées. Le test d'intégration 20 vérifie l'accès direct avec la clé publique et avec un jeton utilisateur.
- Les fonctions sensibles sont réservées au service role.

**Limitation de débit** : globale, puis par type d'action (connexion par IP et par compte, inscription, écriture, commentaires, signalements, recherche, création d'envois). Les réponses HTTP 429 sont accompagnées de messages clairs.

**Fichiers**
- Les vidéos sont analysées par leur contenu.
- Les images sont décodées puis réencodées en WebP par FFmpeg, ce qui retire les métadonnées EXIF et la géolocalisation. Les faux fichiers sont refusés.

**En-têtes** : `helmet` (HSTS en production, `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`). Le statut d'exploitation (`/internal/status`) est protégé par jeton et répond 404 sans ce jeton.

---

## 10. Modération automatique

La modération est **entièrement automatique** : il n'existe aucun panneau de modération humaine.

**Ce qui est analysé**
- Textes : commentaires, titres, descriptions, noms et biographies. L'analyse locale combine un lexique normalisé (accents, leetspeak, répétitions), des signaux de liens, de majuscules, de doublons et de comptes récents, et la détection d'usurpation du nom de la plateforme.
- Images : empreinte perceptuelle des miniatures et doublons de vidéos.
- Facultativement, **Claude** (`ANTHROPIC_API_KEY`) affine les cas douteux et analyse des images extraites des vidéos.

**Décisions**
- Elles sont graduées : autoriser, surveiller, limiter la diffusion, masquer, retirer ; et pour les comptes : avertir, restreindre, suspendre temporairement, bannir.
- Elles tiennent compte de la gravité et de l'historique sur une fenêtre glissante.
- Chaque décision est notifiée avec une **explication lisible** et reste visible dans *Paramètres → Modération et recours*.

**Signalements**
- Ils **ne retirent jamais un contenu à eux seuls** : ils déclenchent une nouvelle analyse.
- Les signalements coordonnés (comptes récents, rafales, groupes de signaleurs liés) sont détectés et leur poids est réduit.

**Recours**
- Ils sont traités automatiquement par une nouvelle analyse, avec un seuil de maintien plus exigeant.
- Résultat : sanction maintenue ou contenu rétabli, avec la raison.

**Appel à Claude**
- Modèle : variable `MODERATION_ANTHROPIC_MODEL` (valeur par défaut dans `settings.js`).
- Les requêtes activent la **bascule de secours côté serveur** (`betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`) : si le modèle principal refuse une requête pour une raison de sécurité, l'API la reroute automatiquement vers un modèle de secours adapté.
- Si l'IA est indisponible ou incertaine, aucune sanction ferme n'est prise : le contenu reste surveillé ou masqué temporairement en attendant une nouvelle analyse.

---

## 11. Exploitation automatisée

Le rôle worker planifie les tâches suivantes (intervalles dans `settings.maintenance.intervals`) :
- **Santé** : base, R2, disque, charge. Alerte par `ALERT_WEBHOOK_URL` avec déduplication.
- **Tâches bloquées** : remise en file après expiration du verrou, et relance de la modération en attente.
- **Envois expirés** : abandon des envois multipart R2 et suppression des brouillons orphelins.
- **Rapprochement du stockage** : objets R2 sans vidéo correspondante, supprimés après un délai de grâce.
- **Rétention** : notifications, historique de recherche, sessions, statistiques.
- **Métriques** : volume R2 et estimation de coût, opérations de classe A et B, comparaison avec le budget.
- **Découverte** : tendances et lexique de recherche.

Sauvegarde quotidienne de la base : `deploy/ondo-backup.timer`, qui appelle `scripts/backup.js` (pg_dump, rotation, copie dans le bucket privé `backups`).

Supervision : `GET /api/health` (vivacité) et `GET /internal/status` avec `Authorization: Bearer $MAINTENANCE_TOKEN` (état détaillé).

---

## 12. Vie privée

- L'adresse e-mail n'est **jamais affichée publiquement** ; les profils publics n'exposent que des champs choisis.
- Les adresses IP ne sont pas conservées pour les vues (clé anonyme hachée et renouvelée chaque jour). Les appareils connectés n'affichent qu'une IP tronquée.
- **Export des données** : *Paramètres → Vos données* produit un fichier JSON avec le profil, les vidéos, les commentaires, les playlists, l'historique, etc.
- **Suppression du compte** : effacement des vidéos (R2 et Storage), des commentaires, des réactions et du compte d'authentification. Elle exige le mot de passe.
- **Rétention** : durées configurées dans `settings.js` et affichées sur la page Confidentialité (`publicConfig().retention`).
- Aucun traceur, aucune publicité, aucune police ni script tiers : tout est auto-hébergé.

---

## 13. Tests et résultats

Commandes :

```bash
npm test                                                         # unitaires (aucun service requis)
npm run test:media                                               # FFmpeg réel (aucun service requis)
node --env-file=.env.test --test --test-concurrency=1 'tests/integration/*.test.js'
node --env-file=.env.test tests/e2e/run.js                       # E2E_BROWSER=webkit|firefox possible
```

**Résultats réellement obtenus le 15 décembre 2026.**

Environnement de test : Node 22.23.5 et FFmpeg 6.1.1 (avec libsvtav1 et libx265). Supabase local via la CLI Supabase (PostgreSQL 17, GoTrue, PostgREST, Storage). **R2 remplacé par LocalStack S3**, compatible S3, sur lequel le même code tourne avec `R2_ENDPOINT`.

| Suite | Résultat | Contenu |
|---|---|---|
| Unitaires (`tests/unit`) | **23 / 23 réussis** | Validation des entrées, robustesse des mots de passe, normalisation et lexique de modération, décisions graduées, plan des rendus (360/1440/2160, jamais d'agrandissement, vertical, anamorphique), choix des codecs, paramètres d'encodage, SRT → WebVTT, lecture HLS et manifeste maître, jetons signés, cookies, masquage des journaux, absence de secrets dans `publicConfig()` |
| Média (`tests/media`) | **8 / 8 réussis** (≈ 55 s) | Détection par le contenu (MP4, MOV, MKV, WebM, AVI, MKV renommé en .mp4), refus des faux fichiers et des images ; encodage réel UHD → 360/1440/2160 avec storyboard et manifeste relu par FFprobe ; MKV 1440p 60 i/s avec deux pistes audio ; AVI 240p à l'audio décalé ; vidéo verticale sans audio ; AV1 ; miniatures |
| Intégration (`tests/integration`) | **25 / 25 réussis** (≈ 2 min 25) | Serveur réel, Supabase local, stockage S3 : inscription et anti-robots, sessions, limitation des connexions, mot de passe, appareils, CSRF, secrets, renouvellement de session ; abonnements, réactions, commentaires, modération et recours, signalements sans retrait automatique, playlists, historique, recherche, notifications, blocage, profil et images, **RLS en accès direct**, export puis suppression du compte ; **envoi multipart avec reprise, traitement, suppression de l'original, lecture privée**, absence d'agrandissement, fichiers invalides, annulation |
| E2E navigateur (`tests/e2e/run.js`, Chromium) | **43 / 43 étapes, 0 erreur JavaScript** (≈ 1 min 30) | Inscription par l'interface, 30 pages, envoi 720p et MKV 1440p par l'interface jusqu'à la fin du traitement, lecture, menus qualité / audio / sous-titres, sous-titres SRT importés et affichés, aperçu storyboard, raccourcis, mode cinéma, réaction, commentaire, mini-lecteur, playlist, studio, affichage iPhone 13 émulé (sans débordement horizontal), déconnexion |

Ces tests ont révélé, puis permis de corriger :
- la fusion de deux blocs SRT ;
- une normalisation leetspeak incomplète (« fr33 ») ;
- un anneau de focus affiché sur la zone principale ;
- des valeurs `null` affichées par l'API DOM native.

---

## 14. Intégrations restant à configurer

Aucune clé n'a été inventée. Pour une mise en service réelle, il faut fournir :

1. **Projet Supabase** :
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` ;
   - réglages Auth du § 4 : confirmation d'e-mail désactivée, URL de redirection `/reset-password`, fournisseurs externes désactivés ;
   - exécution des migrations.
2. **SMTP** dans Supabase Auth, pour les e-mails de réinitialisation du mot de passe.
3. **Cloudflare R2** :
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` ;
   - les deux buckets ;
   - le **domaine personnalisé** du bucket public (`R2_PUBLIC_BASE_URL`) ;
   - `scripts/setup-r2.js`.
4. **Nom de domaine et HTTPS** pour le site (`PUBLIC_URL`) et le proxy inverse.
5. **`APP_SECRET`** et **`MAINTENANCE_TOKEN`** : à générer (`openssl rand -hex 48`).
6. **Mentions légales** :
   - `LEGAL_OPERATOR_NAME`, `LEGAL_OPERATOR_ADDRESS`, `LEGAL_CONTACT_EMAIL`, `LEGAL_HOSTING_PROVIDER` ; `LEGAL_DPO_EMAIL` si nécessaire ;
   - tant qu'elles manquent, les pages légales l'indiquent explicitement au lieu d'afficher de fausses informations ;
   - les textes des conditions et de la politique de confidentialité sont des bases sérieuses, mais doivent être **relus par un juriste** selon le pays d'exploitation.
7. Facultatif :
   - `ANTHROPIC_API_KEY` (modération IA) ;
   - `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ZONE_ID` (purge du cache) ;
   - `ALERT_WEBHOOK_URL` (alertes).
8. **Vérification du nom « Ondo »** : recherche d'antériorité dans les bases de marques (INPI, EUIPO) et de disponibilité du domaine avant le lancement public. Elle n'a pas pu être faite ici.

---

## 15. Limites connues

- **Safari et WebKit n'ont pas été testés dans un vrai moteur WebKit** : seul Chromium était disponible dans l'environnement de test, avec une émulation d'iPhone 13 pour l'affichage. Le lecteur gère Safari :
  - hls.js via Managed Media Source sur iOS 17.1 et plus récent ;
  - lecture HLS native sinon ;
  - choix des codecs selon `MediaSource.isTypeSupported` et `mediaCapabilities`.

  À vérifier avant le lancement avec `E2E_BROWSER=webkit` et sur de vrais appareils.
- **R2 réel non testé** : les tests ont utilisé un stockage compatible S3 (LocalStack). `scripts/check-config.js` vérifie la connexion, les buckets et le CORS sur R2 dès que les identifiants sont fournis.
- **L'image Docker n'a pas pu être construite ici** : les registres Docker Hub et ECR ont répondu 429 (limite de requêtes). Selon la version du paquet FFmpeg de Debian, `libsvtav1` peut manquer. Dans ce cas, AV1 est simplement désactivé et H.264 reste servi ; `check-config.js` le signale.
- La reconnaissance automatique de la parole n'est pas proposée : les sous-titres sont importés par le créateur.
