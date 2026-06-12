/**
 * Stilguiden for publiserte oppskrifter (ADR 0052 steg 5).
 *
 * Reglene er VERSJONERT via standardiserings-prompten: enhver endring her skal følges av
 * versjonsbump på `recipeStandardization` i `versions.ts`. Menneskelig forklaring bor i
 * `docs/product/stilguide-oppskrifter.md`; denne fila er kilden agentene faktisk får.
 */
export const RECIPE_STYLE_RULES = [
  "Skriv på norsk bokmål, i du-form med imperativ («Hakk løken», ikke «Løken hakkes»).",
  "Ett trinn = én handling (maks to nært beslektede). Korte, konkrete setninger.",
  "Skriv om alt med egne ord. ALDRI gjenbruk kildens formuleringer, anekdoter, historier eller markedsføring.",
  "Fjern kulturelle markører og personlige referanser («slik bestemor lagde den», «vår families favoritt»).",
  "Titler er beskrivende og nøytrale, uten varemerker eller superlativer («Linsegryte med gulrot», ikke «Verdens beste gryte»).",
  "Bruk kun visningsenhetene g, ml, ts, ss og stk. Regn om utenlandske mål (cups, oz, pund) til metrisk.",
  "Oppgi temperatur i celsius og tid i minutter.",
  "Ingrediensnavn med liten forbokstav i lister; nevn ingrediensene i trinnene med samme navn som i ingredienslisten.",
  "Seksjonsnavn i ingredienslisten er korte, på bokmål og med stor forbokstav («Tomatsaus», «Hvit saus»).",
  "Ingen helse-, miljø- eller etikkpåstander i oppskriftsteksten – slikt hører til de kildebelagte skårene.",
] as const;
