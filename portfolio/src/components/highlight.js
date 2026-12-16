/**
 * Coloration syntaxique minimale, exécutée au moment du build
 * (aucun coût côté navigateur). Couvre les six langages du site.
 */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const KW = {
  c: 'int|double|float|char|void|return|for|while|if|else|const|struct|unsigned|long|static',
  cpp: 'int|double|float|char|void|return|for|while|if|else|const|auto|struct|class|template|typename|namespace|using|std',
  python: 'def|return|for|in|range|lambda|if|else|import|from|print|while|class|None|True|False',
  js: 'const|let|var|for|return|function|if|else|new|document|import|export|class|of',
};

const rules = {
  clike: (kw) => [
    ['c', /\/\*[\s\S]*?\*\/|\/\/[^\n]*/y],
    ['m', /#\s*include\b[^\n]*/y],
    ['s', /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/y],
    ['n', /\b\d+(?:\.\d+)?\b/y],
    ['k', new RegExp(`\\b(?:${kw})\\b`, 'y')],
    ['f', /\b[A-Za-z_]\w*(?=\s*\()/y],
    ['o', /=>|[-+*/%=<>!&|]+/y],
  ],
  python: [
    ['c', /#[^\n]*/y],
    ['s', /f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*'/y],
    ['n', /\b\d+(?:\.\d+)?\b/y],
    ['k', new RegExp(`\\b(?:${KW.python})\\b`, 'y')],
    ['f', /\b[A-Za-z_]\w*(?=\s*\()/y],
    ['o', /\*\*|[-+*/%=<>!]+/y],
  ],
  html: [
    ['c', /<!--[\s\S]*?-->/y],
    ['t', /<\/?[a-z][\w-]*/y],
    ['a', /\s[a-z-]+(?==)/y],
    ['s', /"[^"]*"/y],
    ['t', /\/?>/y],
  ],
  css: [
    ['c', /\/\*[\s\S]*?\*\//y],
    ['t', /[.#]?[a-z][\w-]*(?=[^{};]*\{)/y],
    ['a', /[a-z-]+(?=\s*:)/y],
    ['s', /"[^"]*"/y],
    ['n', /-?\d*\.?\d+(?:rem|vw|px|em|%)?/y],
    ['f', /[a-z-]+(?=\()/y],
  ],
};

const table = {
  c: rules.clike(KW.c),
  cpp: rules.clike(KW.cpp),
  js: rules.clike(KW.js),
  python: rules.python,
  html: rules.html,
  css: rules.css,
};

export function highlight(code, lang) {
  const list = table[lang];
  let out = '';
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) out += esc(plain);
    plain = '';
  };
  outer: while (i < code.length) {
    for (const [cls, re] of list) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m[0].length) {
        flush();
        out += `<span class="tk-${cls}">${esc(m[0])}</span>`;
        i += m[0].length;
        continue outer;
      }
    }
    // avance d'un identifiant entier pour éviter de colorer des sous-mots
    const word = /\w+/y;
    word.lastIndex = i;
    const w = word.exec(code);
    if (w) {
      plain += w[0];
      i += w[0].length;
    } else {
      plain += code[i++];
    }
  }
  flush();
  return out;
}
