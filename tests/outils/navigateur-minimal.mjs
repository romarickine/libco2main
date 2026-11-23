// Ersatz minimal de la page pour importer, sous Node, des modules qui
// branchent des écouteurs au chargement (main-msp.js) : rien n'est affiché.
const vide = () => null;
globalThis.document ??= {
  hidden: true,
  addEventListener: vide,
  getElementById: vide,
  querySelector: vide,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, setAttribute: vide, appendChild: vide, addEventListener: vide }),
  body: { appendChild: vide, classList: { add: vide, remove: vide } },
  documentElement: { classList: { add: vide, remove: vide } },
};
globalThis.window ??= globalThis;
globalThis.localStorage ??= (() => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
})();
