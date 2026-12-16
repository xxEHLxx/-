# WARREN LIONEL® — Portfolio

Site multipage en HTML5, CSS3 et JavaScript natif (modules ES), animé avec GSAP, ScrollTrigger et Lenis.
Aucun framework, aucune étape de build : chaque page est un vrai document HTML avec sa propre URL.

```
portfolio/
├── index.html · 404.html · app.js · app.css · settings.js
├── pages/        about · projects · project (?slug=) · experience · contact · lab
├── scripts/      un module par responsabilité (app.js charge seulement ceux de la page)
├── styles/       tokens · reset · typography · layout · components · animations · responsive · pages/
├── data/         projects.js · skills.js · experience.js · navigation.js
├── assets/       fonts · icons · images (projects, interface, …) · textures · videos
├── vendor/       gsap · ScrollTrigger · lenis (servis localement)
├── tools/        serve.mjs · sync.mjs · build-assets.mjs (non déployés)
└── vercel.json · robots.txt · sitemap.xml · site.webmanifest · package.json
```

## 1. Lancer en local

Prérequis : Node.js 18 ou plus. Aucune dépendance à installer.

```bash
cd portfolio
npm run dev          # http://localhost:4173
```

Le serveur local reproduit le comportement de Vercel : page 404, redirections courtes de `vercel.json`
(`/about`, `/work/sillon`…). N’ouvrez pas les fichiers en `file://` : les modules ES et les chemins absolus
exigent un serveur HTTP.

## 2. Déployer sur Vercel

1. Pousser le dépôt sur GitHub, puis dans Vercel : **Add New → Project → Import**.
2. Réglages du projet :
   - **Root Directory** : `portfolio`
   - **Framework Preset** : `Other`
   - **Build Command** : vide (activer « Override » et laisser le champ vide)
   - **Output Directory** : `.`
   - **Install Command** : vide
3. **Deploy**. Pour la ligne de commande : `cd portfolio && npx vercel --prod`.

`vercel.json` ne contient **aucune réécriture SPA** : seulement des redirections courtes, des en-têtes de
sécurité et le cache des polices, des bibliothèques et des images. `.vercelignore` exclut `tools/`.

### Domaine personnalisé

1. Vercel → Project → **Settings → Domains** : ajouter le domaine.
2. Mettre ce domaine dans `settings.js` → `site.url`.
3. Lancer `npm run sync` (balises SEO, JSON-LD, `sitemap.xml`, `robots.txt`), puis `npm run assets`
   (les cartes de partage affichent le domaine). Committer, puis pousser.

## 3. Informations publiques à renseigner — `settings.js`

Tant qu’un champ est vide, l’élément correspondant **n’est pas affiché** : le site ne montre ni lien mort
ni formulaire factice.

| Champ | Effet |
| --- | --- |
| `contact.email` | Affiche l’adresse sur la page Contact et dans le pied de page, avec le bouton « Copier ». |
| `contact.availability` | Ligne de disponibilité (ex. « Disponible pour de nouveaux projets »). |
| `contact.form.endpoint` | URL `https://` d’un service qui reçoit des POST depuis un site statique (Formspree, Web3Forms, Getform…). Le formulaire n’apparaît qu’avec cette URL. `hiddenFields` reçoit les clés **publiques** demandées par le service. |
| `social[].url` / `handle` | Chaque réseau renseigné apparaît sur Contact et dans le pied de page. |
| `site.url` | Domaine de production (puis `npm run sync`). |

N’ajoutez jamais de secret dans ces fichiers : tout ce qui est déployé est public.

## 4. Points à confirmer

Les contenus incertains sont marqués `verify: true` dans `data/projects.js` et **masqués** tant que
`settings.content.revealUnverified` vaut `false`. Une fois un point confirmé, retirez `verify: true`
(ou supprimez l’élément s’il est faux).

- **Llamabuzz** : rôles utilisateur / administrateur ; Mobile Money et retraits. Orthographe définitive
  du nom (le site affiche partout « Llamabuzz » ; la variante « Llamabuz » n’y apparaît pas).
- **KEWA** : dépendance `@itsliaaa/baileys` et intégration `FreeModel.in`. La séparation « existant /
  refonte en cours / envisagé » de l’étude de cas est à relire.
- **Statuts** : Bothub « Usage personnel », Sillon « En ligne », API Sillon « En ligne », KEWA
  « Refonte en cours » ; Bizgab et Llamabuzz sans statut. La racine de `api.xillon.site` répond 404,
  c’est pourquoi l’API est citée en texte, sans lien.
- **Bizgab** : aucune technologie n’est listée faute d’information confirmée (champ `stack`).
- **Dates** : aucune année (`year`) ni période (`period` dans `data/experience.js`) n’est inventée ;
  elles s’afficheront dès qu’elles seront renseignées.
- **Liens publics** : seul `xillon.site` est lié. Ajoutez les autres dans `links` s’ils sont publics.

## 5. Visuels

- Les visuels des projets sont des **compositions génératives** (`scripts/covers.js`), toujours légendées
  comme telles. Ce ne sont pas des captures d’écran.
- Pour publier de vraies captures : les déposer dans `assets/images/projects/` et les déclarer dans le
  champ `gallery` du projet. Elles remplacent alors les planches génératives.
- Les démonstrations se déclarent dans `demos` (`{ label, url }`).
- Aucun portrait n’est publié : voir `assets/images/profile/README.md`.
- `npm run assets` régénère les couvertures SVG, les cartes Open Graph en 1200×630 et les icônes PNG.
  Il demande Playwright (`npm i -D playwright && npx playwright install chromium`) ; sans Playwright,
  seuls les SVG sont produits.

## 6. Modifier le contenu

| Je veux… | Fichier |
| --- | --- |
| Changer un texte d’étude de cas, une stack, un statut | `data/projects.js` |
| Ajouter un projet | `data/projects.js`, puis `npm run sync` et `npm run assets` |
| Changer les jalons du parcours | `data/experience.js` |
| Changer domaines et compétences | `data/skills.js` |
| Changer menu et libellés | `data/navigation.js` |
| Titres et descriptions SEO | `settings.js` → `seo`, puis `npm run sync` |
| Couleurs, vitesse des animations, préchargeur | `settings.js` → `theme`, `motion` |

## 7. Accessibilité et comportement

- Navigation complète au clavier, lien d’évitement, focus visible, menu en dialogue avec piège de focus.
- `prefers-reduced-motion` respecté. Un bouton du pied de page coupe aussi les animations (mémorisé).
- Curseur personnalisé uniquement avec un pointeur fin ; le curseur natif reste visible.
- Défilement Lenis synchronisé avec ScrollTrigger. Défilement natif sur écran tactile.
- Transitions entre pages sans SPA : seuls les clics simples sur un lien interne sont animés. Ctrl ou ⌘
  + clic, clic du milieu et nouvel onglet gardent leur comportement natif.
- Raccourci clavier `G` : affiche la grille de mise en page.

## 8. Tests effectués

Les tests Playwright (Chromium) ont été lancés sur le serveur local :

- 12 URL (6 pages et 6 études de cas) en 1440, 1024, 375 et 320 px ; puis en mouvement réduit et en
  tactile.
- Aucune erreur console, aucune ressource en 404, aucun débordement horizontal, un seul `h1` par page,
  aucun bouton sans nom, aucun identifiant dupliqué, contenus révélés.
- États d’erreur des études de cas : slug absent, vide, invalide (`../etc`), inconnu (avec suggestion).
  Page 404 avec suggestion d’URL proche.
- Filtres : chaque catégorie, état vide, navigation aux flèches, synchronisation `?filter=`.
- Menu mobile (375 et 320) : ouverture, piège de focus, Échap, retour du focus.
- Transitions et retour arrière (bfcache). Tous les liens internes résolus. Redirections de `vercel.json`.
- Contact testé dans les deux états : neutre et configuré (copie de l’adresse, validation et envoi du
  formulaire sur un service simulé).

Licences : `vendor/LICENSES.md` (GSAP Standard License, Lenis MIT) et `assets/fonts/OFL-*.txt`.
