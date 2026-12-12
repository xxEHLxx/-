// Applique le thème avant l'affichage pour éviter un flash de couleur.
(function () {
  try {
    var p = localStorage.getItem('kewa-theme') || 'system';
    var dark = p === 'dark' || (p === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (localStorage.getItem('kewa-motion') === 'reduce') document.documentElement.dataset.motion = 'reduce';
  } catch (e) { /* stockage indisponible */ }
})();
