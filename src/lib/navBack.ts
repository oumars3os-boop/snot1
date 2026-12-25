// Mémoire des écrans visités : « Retour » revient exactement là d'où l'on vient
// (même page, même recherche, même position dans la liste).
type Router = { back(): void; replace(href: string): void };
const stack: string[] = [];

export function trackPath(path: string) {
  const last = stack[stack.length - 1];
  if (path === last) return;
  if (path === stack[stack.length - 2]) stack.pop(); // on est revenu en arrière
  else if (path.startsWith("/watch/") && last?.startsWith("/watch/")) stack[stack.length - 1] = path; // épisode changé
  else stack.push(path);
}

export function goBack(router: Router, parent: string) {
  const previous = stack[stack.length - 2];
  if (previous && decodeURIComponent(previous) === decodeURIComponent(parent)) router.back();
  else router.replace(parent);
}
