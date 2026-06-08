// Kontrollert testimport fra Matvaretabellen (godkjent kilde KUN for nutrition).
//
// Modulen bygger en liten, lokal snapshot-fixture om til validerte domeneobjekter. Den gjør INGEN
// nettverkskall i web-/worker-runtime – API-et ble kun brukt én gang for å lage fixturen (se
// scripts/buildSnapshot.ts og docs/source-policy/reviews/matvaretabellen.md).

export * from "./rawSchema";
export * from "./nutrientMapping";
export * from "./mapFood";
export * from "./snapshotHash";
export * from "./provenance";
export { matvaretabellenTestSnapshot, matvaretabellenImport } from "./snapshot";
