# Projets — captures d’écran

Les images affichées aujourd’hui sur le site sont des illustrations générées par
`scripts/covers.js` (ce ne sont pas des captures d’écran, et le site l’indique).

Pour montrer de vraies captures :

1. déposez les fichiers ici, par exemple `sillon-1.webp`, `sillon-2.webp` ;
2. déclarez-les dans le champ `gallery` du projet, dans `data/projects.js` :
   `{ src: '/assets/images/projects/sillon-1.webp', alt: 'Description de l’image', caption: 'Légende', width: 1600, height: 900 }`.

La première image remplace l’illustration en haut de la page du projet ;
les suivantes s’affichent dans une section « Images ».
