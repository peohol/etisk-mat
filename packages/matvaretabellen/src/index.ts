// Kuratert Matvaretabellen-nærings­korpus (godkjent kilde KUN for nutrition).
//
// Modulen bygger en lokal, kontrollert snapshot om til validerte domeneobjekter. Korpuset er IKKE
// en fullimport: hver matvare er håndplukket (INGREDIENT_SELECTION) og det vokser etter hvert som
// oppskriftsimporten trenger flere ingredienser (ADR 0058). Den gjør INGEN nettverkskall i web-/
// worker-runtime – API-et brukes kun ved kontrollert henting for å lage/utvide snapshoten (se
// scripts/buildSnapshot.ts og docs/source-policy/reviews/matvaretabellen.md).

export * from "./rawSchema";
export * from "./nutrientMapping";
export * from "./mapFood";
export * from "./snapshotHash";
export * from "./provenance";
export { matvaretabellenTestSnapshot, matvaretabellenImport } from "./snapshot";
