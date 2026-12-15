// Applique le thème avant le premier rendu (évite un flash de couleur). Script externe : la CSP interdit le JavaScript en ligne.
(function () {
  try {
    var t = localStorage.getItem('ondo-theme') || 'system';
    if (t === 'system') t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
}());
