# Exaucé Hardy — Portfolio

Site statique multipage écrit en HTML, CSS et JavaScript natifs (modules ES). Il n'a aucune dépendance npm, ne demande ni base de données ni service externe, et se déploie sur Vercel.

## Démarrage

```bash
cd portfolio
npm run dev        # build + serveur local sur http://localhost:4173
```

Seul Node.js ≥ 18 est nécessaire. `npm run build` génère le site dans `dist/`. `npm run serve` sert `dist/` en reproduisant le comportement de Vercel : URL propres, `404.html`.

## Déploiement sur Vercel

1. Importer le dépôt dans Vercel.
2. **Root Directory** : `portfolio`.
3. Framework Preset : *Other*. Les commandes sont déjà déclarées dans `vercel.json` (`node scripts/build.mjs` → `dist`).

Les balises canoniques, Open Graph et le `sitemap.xml` utilisent automatiquement le domaine de production Vercel, via la variable système `VERCEL_PROJECT_PRODUCTION_URL`. Pour un domaine personnalisé, définir `SITE_URL=https://mon-domaine.fr` dans les variables d'environnement du projet.

## Structure

```
portfolio/
├── src/
│   ├── data/          ← contenus modifiables
│   │   ├── site.js        identité, contact, navigation
│   │   ├── projects.js    réalisations
│   │   └── skills.js      langages, relations, domaines, exemples de code
│   ├── components/    icônes SVG, visuels de projets, coloration syntaxique
│   ├── templates/     gabarit de page (head SEO, en-tête, menu, pied de page)
│   └── pages/         une page par fichier + page projet générique
├── public/            fichiers servis tels quels
│   ├── assets/css/main.css
│   ├── assets/js/     main.js + modules/ (intro, transitions, scroll, champ, galerie…)
│   ├── assets/fonts/  Archivo, Instrument Serif, JetBrains Mono (auto-hébergées)
│   ├── assets/vendor/ GSAP, ScrollTrigger, Lenis (versions figées)
│   └── assets/img/    icônes et images de partage
├── scripts/
│   ├── build.mjs      génération + sitemap/robots + vérification des liens internes
│   ├── serve.mjs      serveur local
│   └── assets.mjs     (dev) régénère icônes et images de partage — nécessite Playwright
└── vercel.json
```

## Ajouter ou modifier un projet

Ajouter une entrée dans `src/data/projects.js`. Sa page `/projets/<slug>`, sa carte dans la galerie, le sitemap et les liens du pied de page sont générés automatiquement. Chaque champ facultatif (`objective`, `facts`, `stack`) n'est affiché que s'il est renseigné. Le champ `visual` désigne une composition de `src/components/visuals.js`, et `layout` une démonstration de `src/pages/project.js`.

Après l'ajout d'un projet, exécuter `node scripts/assets.mjs` pour produire son image de partage.

## Principes

- **Contenu factuel** : seules les informations confirmées sont publiées. Les visuels sont signalés comme compositions conceptuelles. Aucune jauge, aucun niveau de maîtrise.
- **Accessibilité** : lien d'évitement, navigation au clavier, focus visibles, ARIA sur menus, onglets et filtres. `prefers-reduced-motion` est respecté (pas d'intro ni de défilement doux). Le contenu reste lisible sans JavaScript.
- **Performance** : aucune requête externe. Les polices et bibliothèques sont locales et mises en cache. Le canevas du hero n'est redessiné qu'à l'interaction.
