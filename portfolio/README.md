# Lionel Melo — Portfolio

Site statique en HTML, CSS et JavaScript natifs (modules ES). Aucun framework, aucune
dépendance à installer, aucune étape de compilation : les fichiers de ce dossier sont
exactement ce qui est mis en ligne.

```
index.html            Accueil
pages/                Réalisations, page projet, À propos, Parcours, Lab, Contact
404.html              Page introuvable
settings.js           ← le fichier à modifier : identité, contact, réseaux, SEO
data/                 Projets, technologies, navigation, ce que chaque projet m’a appris
scripts/              Un module par page + modules partagés
styles/               Couleurs et typographie (tokens.css), composants, pages
assets/               Polices, icônes, image de partage
tools/                Outils locaux (serveur, SEO, images) — non déployés
vercel.json           Redirections et en-têtes de sécurité
```

## 1. Lancer en local

Node.js 18 ou plus récent :

```bash
npm run dev        # http://localhost:4173
```

Le serveur local reproduit le comportement de Vercel (page 404, redirections de `vercel.json`).

## 2. Mettre en ligne sur Vercel

1. Importer le dépôt sur Vercel.
2. **Root Directory** : `portfolio` (le dossier qui contient ce README).
3. **Framework Preset** : *Other*. Laisser vides la commande de build et l’Output Directory.
4. Déployer.

### Domaine lionelmelo.space

Dans le projet Vercel : *Settings › Domains › Add* → `lionelmelo.space` (et `www.lionelmelo.space`
en redirection vers le domaine principal, si vous le souhaitez). Vercel indique les
enregistrements DNS à créer chez le registraire du domaine. L’adresse est déjà renseignée
dans `settings.js` (`site.url`) : les balises SEO, `sitemap.xml` et `robots.txt` l’utilisent.

## 3. Ce que vous pouvez régler dans `settings.js`

| Réglage | Rôle |
| --- | --- |
| `identity` | Nom, rôle, description, portrait optionnel (`photo.src`) |
| `contact.whatsapp` / `whatsappDisplay` | Numéro WhatsApp (chiffres seuls) et son affichage |
| `contact.email` | Optionnel. Vide = aucune adresse affichée nulle part |
| `contact.form.endpoint` | Optionnel. URL d’un service de formulaire (Formspree, Getform…). Vide = pas de formulaire |
| `social` | Les quatre réseaux affichés : GitHub, Instagram, TikTok, WhatsApp |
| `theme.accent` | Couleur d’accent du thème clair (facultatif) |
| `motion.enabled` | `false` coupe toutes les animations pour tout le monde |
| `content.revealUnverified` | Affiche les informations marquées « à confirmer » (voir §4) |
| `seo` | Titres et descriptions de chaque page |

Après une modification de `site.url`, `identity` ou `seo` :

```bash
npm run sync       # met à jour les balises SEO des pages, sitemap.xml et robots.txt
npm run assets     # régénère l’image de partage et les icônes (nécessite Playwright)
```

Ne mettez jamais de mot de passe, de jeton ou de clé privée dans ce dossier : tout y est public.

## 4. Points à confirmer avant publication

Ces informations sont présentes dans `data/projects.js` avec `verify: true`. Elles restent
**masquées** tant que `content.revealUnverified` vaut `false`. Une fois confirmées, retirez
simplement `verify: true` de l’élément concerné.

- **Kewaa** : utilisation de la dépendance `@itsliaaa/baileys` et de `FreeModel.in`.
- **Llamabuzz** : rôles utilisateur / administrateur ; retraits via Mobile Money.
- **Llamabuzz** : orthographe exacte du nom (Llamabuzz ou Llamabuz).

À compléter si vous le souhaitez (les textes actuels sont volontairement courts, faute
d’informations vérifiées) :

- **IPTV** : technologies utilisées, ce que fait exactement le projet, lien éventuel.
- **Bots WhatsApp et Telegram** : technologie utilisée pour les bots Telegram.
- **Projets logiciels** (C, C++, Python) : exemples concrets à présenter.
- **Bizgab** : technologies utilisées et lien public éventuel.
- Pour donner une page complète à un projet, passez `detail: true` et remplissez les mêmes
  champs que Sillon ou Bothub (`intro`, `problem`, `features`, `built`, `decisions`, `challenges`).

## 5. Images

- Les images des projets sont des **illustrations générées** (`scripts/covers.js`), indiquées
  comme telles sur le site. Pour afficher de vraies captures, voir
  `assets/images/projects/README.md`.
- Portrait : déposez le fichier dans `assets/images/profile/`, puis renseignez
  `identity.photo.src` dans `settings.js`.

## 6. Comportement et accessibilité

- Thème clair ou sombre selon le réglage du système.
- Animations discrètes : apparition progressive des blocs et transition entre les pages
  (navigateurs compatibles). Elles sont désactivées si le système demande moins de mouvement,
  et un bouton en pied de page permet de les couper.
- Navigation complète au clavier, lien d’évitement, focus visible, menu mobile accessible
  (Échap pour fermer), structure de titres cohérente, textes alternatifs.
- Sans JavaScript, le contenu statique et la navigation restent accessibles.
- Les anciennes adresses `?slug=sillon-api` et `?slug=kewa` mènent automatiquement
  vers Sillon et Kewaa.

## 7. Polices et licences

Instrument Sans et JetBrains Mono, hébergées dans `assets/fonts`, sous licence SIL Open Font
License (fichiers `OFL-*.txt`).
