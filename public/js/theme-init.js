// Avant l'affichage : thème (clair par défaut), mouvement réduit et appareils modestes (effets coûteux allégés).
(function () {
  var d = document.documentElement;
  try {
    var p = localStorage.getItem('kewa-theme') || 'light';
    var dark = p === 'dark' || (p === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    d.dataset.theme = dark ? 'dark' : 'light';
    if (localStorage.getItem('kewa-motion') === 'reduce') d.dataset.motion = 'reduce';
    if (localStorage.getItem('kewa-sidebar') === 'compact') d.dataset.sidebar = 'compact';
  } catch (e) { d.dataset.theme = 'light'; }
  var n = navigator, c = n.connection || {};
  var low = (n.hardwareConcurrency && n.hardwareConcurrency <= 4) || (n.deviceMemory && n.deviceMemory <= 4) || c.saveData || /2g/.test(c.effectiveType || '');
  if (low) d.dataset.perf = 'low';
})();
