/**
 * Découpage typographique en mots et en lignes, sans dépendance.
 * Les éléments en ligne (em, a, sup…) sont conservés : chaque ligne reçoit
 * des clones superficiels de leurs ancêtres. Le HTML d'origine est restauré
 * une fois l'animation terminée, afin que la mise en page reste fluide au
 * redimensionnement.
 */

const wrapWords = (node) => {
  const words = [];
  const walk = (el) => {
    Array.from(el.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(' '));
          } else {
            const span = document.createElement('span');
            span.className = 'split-word';
            span.textContent = part;
            frag.appendChild(span);
            words.push(span);
          }
        });
        el.replaceChild(frag, child);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
        if (child.tagName === 'SUP' || child.tagName === 'SVG') {
          child.classList.add('split-word');
          words.push(child);
        } else {
          walk(child);
        }
      }
    });
  };
  walk(node);
  return words;
};

/** Découpe en mots : renvoie la liste des mots (chacun dans un masque). */
export function splitWords(el) {
  el.dataset.splitOriginal = el.innerHTML;
  const words = wrapWords(el);
  words.forEach((w) => {
    const mask = document.createElement('span');
    mask.className = 'split-line';
    mask.style.display = 'inline-block';
    mask.style.verticalAlign = 'top';
    w.parentNode.insertBefore(mask, w);
    const inner = document.createElement('span');
    inner.className = 'split-line__inner';
    mask.appendChild(inner);
    inner.appendChild(w);
  });
  return words.map((w) => w.parentNode);
}

/** Découpe en lignes visuelles : renvoie les éléments internes de chaque ligne. */
export function splitLines(el) {
  el.dataset.splitOriginal = el.innerHTML;
  const words = wrapWords(el);
  if (!words.length) return [];

  // Regroupement des mots par position verticale
  const groups = [];
  let lastTop = null;
  words.forEach((w) => {
    // Un exposant reste sur la ligne du mot qui le précède
    if (w.tagName === 'SUP' && groups.length) {
      groups[groups.length - 1].push(w);
      return;
    }
    const top = Math.round(w.getBoundingClientRect().top);
    if (lastTop === null || Math.abs(top - lastTop) > 4) {
      groups.push([]);
      lastTop = top;
    }
    groups[groups.length - 1].push(w);
  });

  // Reconstruction : une ligne = un masque contenant les mots et leurs ancêtres clonés
  const lines = groups.map((group) => {
    const line = document.createElement('span');
    line.className = 'split-line';
    const inner = document.createElement('span');
    inner.className = 'split-line__inner';
    line.appendChild(inner);
    let prevChain = [];
    let prevNodes = [];
    group.forEach((w, i) => {
      const chain = [];
      let p = w.parentNode;
      while (p && p !== el) {
        chain.unshift(p);
        p = p.parentNode;
      }
      // Réutilise les clones d'ancêtres communs au mot précédent
      let depth = 0;
      while (depth < chain.length && depth < prevChain.length && chain[depth] === prevChain[depth]) depth++;
      const nodes = prevNodes.slice(0, depth);
      let parent = depth ? nodes[depth - 1] : inner;
      if (i > 0) parent.appendChild(document.createTextNode(' '));
      for (let d = depth; d < chain.length; d++) {
        const clone = chain[d].cloneNode(false);
        parent.appendChild(clone);
        nodes.push(clone);
        parent = clone;
      }
      parent.appendChild(w);
      prevChain = chain;
      prevNodes = nodes;
    });
    return line;
  });

  el.innerHTML = '';
  lines.forEach((l) => el.appendChild(l));
  return lines.map((l) => l.firstChild);
}

export function revert(el) {
  if (el.dataset.splitOriginal !== undefined) {
    el.innerHTML = el.dataset.splitOriginal;
    delete el.dataset.splitOriginal;
  }
}
