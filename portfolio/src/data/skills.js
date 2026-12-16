/**
 * Langages et domaines.
 *
 * Aucun niveau, pourcentage ou note n’est attribué : les fiches décrivent
 * les langages eux-mêmes (faits historiques et techniques), et les domaines
 * renvoient aux réalisations qui les attestent.
 */

export const languages = [
  {
    id: 'c',
    name: 'C',
    year: 1972,
    family: 'compile',
    familyLabel: 'Compilé',
    band: 0, // 0 = proche de la machine, 1 = haut niveau, 2 = déclaratif (web)
    paradigm: 'Impératif, procédural',
    typing: 'Statique',
    origin: 'Dennis Ritchie, Bell Labs',
    essence: 'Au plus près de la machine : mémoire, pointeurs, performances.',
  },
  {
    id: 'cpp',
    name: 'C++',
    year: 1985,
    family: 'compile',
    familyLabel: 'Compilé',
    band: 0,
    paradigm: 'Multi-paradigme : procédural, objet, générique',
    typing: 'Statique',
    origin: 'Bjarne Stroustrup, Bell Labs',
    essence: "L’abstraction sans renoncer au contrôle : classes, templates, bibliothèque standard.",
  },
  {
    id: 'python',
    name: 'Python',
    year: 1991,
    family: 'interprete',
    familyLabel: 'Interprété',
    band: 1,
    paradigm: 'Multi-paradigme : impératif, objet, fonctionnel',
    typing: 'Dynamique, fort',
    origin: 'Guido van Rossum',
    essence: 'Une syntaxe lisible, omniprésente en calcul scientifique et en automatisation.',
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    year: 1995,
    family: 'interprete',
    familyLabel: 'Interprété / JIT',
    band: 1,
    paradigm: 'Multi-paradigme, événementiel, prototypes',
    typing: 'Dynamique, faible',
    origin: 'Brendan Eich, Netscape',
    essence: "Le langage du navigateur, et côté serveur avec Node.js — l’environnement de Baileys.",
  },
  {
    id: 'html',
    name: 'HTML',
    year: 1991,
    family: 'web',
    familyLabel: 'Balisage',
    band: 2,
    paradigm: 'Déclaratif — structure du document',
    typing: '—',
    origin: 'Tim Berners-Lee, CERN',
    essence: 'La structure et le sens du contenu : titres, paragraphes, liens, médias.',
  },
  {
    id: 'css',
    name: 'CSS',
    year: 1996,
    family: 'web',
    familyLabel: 'Feuilles de style',
    band: 2,
    paradigm: 'Déclaratif — présentation',
    typing: '—',
    origin: 'Håkon Wium Lie, Bert Bos (W3C)',
    essence: 'La mise en forme : typographie, couleurs, grilles, animations.',
  },
];

/** Relations techniques réelles entre les langages (pour le graphe). */
export const relations = [
  { from: 'c', to: 'cpp', text: 'C++ est né comme une extension du langage C.' },
  { from: 'c', to: 'python', text: "CPython, l’implémentation de référence de Python, est écrite en C." },
  { from: 'cpp', to: 'javascript', text: 'V8, le moteur JavaScript de Chrome et de Node.js, est écrit en C++.' },
  { from: 'html', to: 'css', text: 'CSS met en forme la structure décrite en HTML.' },
  { from: 'html', to: 'javascript', text: 'JavaScript lit et modifie le document HTML à travers le DOM.' },
];

/** Domaines confirmés, chacun relié aux réalisations qui l’attestent. */
export const domains = [
  {
    id: 'bots',
    title: 'Bots de messagerie',
    text: 'Conception de bots pour WhatsApp, avec la bibliothèque Baileys, et pour Telegram.',
    proof: ['bots-whatsapp', 'bots-telegram', 'kewaa'],
  },
  {
    id: 'automatisation',
    title: 'Automatisation',
    text: 'Faire exécuter par des programmes des tâches répétitives ou complexes, à partir de messages ou d’instructions.',
    proof: ['kewaa', 'agent-ia'],
  },
  {
    id: 'ia',
    title: 'Intelligence artificielle',
    text: 'Un agent autonome qui interprète des instructions en langage naturel et agit sur une machine.',
    proof: ['agent-ia'],
  },
  {
    id: 'vps',
    title: 'Déploiement sur VPS',
    text: 'Mise en service d’un agent sur un serveur privé virtuel, pour un fonctionnement distant et continu.',
    proof: ['agent-ia'],
  },
];

/**
 * « Une idée, six écritures » : un même problème — approcher √2 par la
 * méthode de Newton — exprimé dans chacun des langages.
 * Exemples illustratifs rédigés pour ce portfolio.
 */
export const snippets = [
  {
    id: 'c',
    label: 'C',
    lang: 'c',
    file: 'newton.c',
    code: `#include <stdio.h>

/* Méthode de Newton : x <- x - f(x)/f'(x), avec f(x) = x^2 - 2 */
int main(void) {
    double x = 1.0;
    for (int i = 0; i < 6; i++)
        x = x - (x * x - 2.0) / (2.0 * x);
    printf("racine de 2 = %.12f\\n", x);
    return 0;
}`,
  },
  {
    id: 'cpp',
    label: 'C++',
    lang: 'cpp',
    file: 'newton.cpp',
    code: `#include <functional>
#include <iomanip>
#include <iostream>

double newton(std::function<double(double)> f,
              std::function<double(double)> df, double x) {
    for (int i = 0; i < 6; ++i) x -= f(x) / df(x);
    return x;
}

int main() {
    double r = newton([](double x) { return x * x - 2; },
                      [](double x) { return 2 * x; }, 1.0);
    std::cout << std::setprecision(13) << r << '\\n';
}`,
  },
  {
    id: 'python',
    label: 'Python',
    lang: 'python',
    file: 'newton.py',
    code: `def newton(f, df, x, n=6):
    for _ in range(n):
        x -= f(x) / df(x)
    return x

racine = newton(lambda x: x**2 - 2, lambda x: 2 * x, 1.0)
print(f"racine de 2 = {racine:.12f}")`,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    lang: 'js',
    file: 'newton.js',
    code: `const newton = (f, df, x, n = 6) => {
  for (let i = 0; i < n; i++) x -= f(x) / df(x);
  return x;
};

const racine = newton((x) => x ** 2 - 2, (x) => 2 * x, 1);
document.querySelector('#resultat').textContent = racine.toFixed(12);`,
  },
  {
    id: 'html',
    label: 'HTML',
    lang: 'html',
    file: 'index.html',
    code: `<figure class="calcul">
  <figcaption>Méthode de Newton appliquée à x² − 2</figcaption>
  <output id="resultat">1.414213562373</output>
</figure>`,
  },
  {
    id: 'css',
    label: 'CSS',
    lang: 'css',
    file: 'style.css',
    code: `.calcul {
  display: grid;
  gap: 0.5rem;
  font-family: "JetBrains Mono", monospace;
}

.calcul output {
  font-size: clamp(2rem, 6vw, 4rem);
  color: var(--accent);
}`,
  },
];
