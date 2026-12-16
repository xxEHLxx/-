/**
 * animations.js — progressive reveals with IntersectionObserver.
 * Elements marked [data-reveal] fade and rise slightly once, when they enter
 * the viewport. Nothing is hidden without JavaScript or with reduced motion
 * (see styles/animations.css).
 */
import { $$, env } from './utilities.js';

let observer = null;

export function initReveals(scope = document) {
  const nodes = $$('[data-reveal]:not(.is-visible)', scope);
  if (!env.motion || !('IntersectionObserver' in window)) {
    nodes.forEach((n) => n.classList.add('is-visible'));
    return;
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -6% 0px', threshold: 0.08 }
  );
  nodes.forEach((n) => observer.observe(n));
}
