# Suivi de construction (fichier de travail — supprimé à la livraison)

Branche : claude/magical-mccarthy-u6mkyz · dossier : portfolio/

## Fait
- settings.js, data/ (projects, skills, experience, navigation)
- styles/ : tokens, reset, typography, layout, components, animations, responsive, pages/home.css
- scripts/ : utilities, accessibility, scroll, navigation, menu, transitions, preloader, cursor,
  animations, interactions, forms, covers, components, home ; app.js ; app.css
- index.html (validé visuellement : hero OK)
- tools/ : sync.mjs (SEO/sitemap/robots), serve.mjs (serveur local)

## À faire
1. pages/projects.html + scripts/projects.js + styles/pages/projects.css (filtres)
2. pages/project.html + scripts/project-detail.js + styles/pages/project.css (moteur études de cas, erreurs slug)
3. pages/about.html + scripts/about.js + about.css
4. pages/experience.html + scripts/timeline.js + experience.css
5. pages/contact.html + scripts/contact.js + contact.css
6. pages/lab.html + scripts/lab.js + lab.css
7. 404.html + error.css
8. vercel.json, package.json, .vercelignore, robots/sitemap (npm run sync)
9. tools/build-assets.mjs : covers SVG statiques, OG PNG, favicons PNG
10. Tests Playwright (desktop/mobile/reduced motion/no errors), README guide, ZIP, suppression de ce fichier
