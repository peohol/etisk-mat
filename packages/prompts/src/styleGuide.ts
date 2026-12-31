/**
 * Stilguiden for publiserte oppskrifter (ADR 0052 steg 5).
 *
 * Reglene er VERSJONERT via standardiserings-prompten: enhver endring her skal følges av
 * versjonsbump på `recipeStandardization` i `versions.ts`. Menneskelig forklaring bor i
 * `docs/product/stilguide-oppskrifter.md`; denne fila er kilden agentene faktisk får.
 */
export const RECIPE_STYLE_RULES = [
  "Skriv på norsk bokmål, i du-form med imperativ («Hakk løken», ikke «Løken hakkes»).",
  "Ett trinn har ett naturlig arbeidsmål, vanligvis på én til tre korte, konkrete setninger. Slå sammen det som hører til samme arbeid, og del opp når det skifter hva man holder på med. Tilbehør og andre deler som lages ved siden av, får egne trinn, aldri en bisetning som «kok risen imens». Ingen egne trinn bare for å finne frem ting.",
  "Omtal maten, ikke det den ligger i («Tilsett løken», ikke «tilsett innholdet i skålen»). Ta med det kilden sier om beholdere, størrelser og tykkelser når det betyr noe for resultatet.",
  "Skriv om alt med egne ord. ALDRI gjenbruk kildens formuleringer, anekdoter, historier eller markedsføring.",
  "Fjern kulturelle markører og personlige referanser («slik bestemor lagde den», «vår families favoritt»).",
  "Titler er beskrivende og nøytrale, uten varemerker eller superlativer («Linsegryte med gulrot», ikke «Verdens beste gryte»).",
  "Bruk kun visningsenhetene g, ml, ts, ss og stk. Regn om utenlandske mål (cups, oz, pund) til metrisk.",
  "Oppgi temperatur i celsius og tid i minutter.",
  "Ingrediensnavn med liten forbokstav i lister; nevn ingrediensene i trinnene med samme navn som i ingredienslisten.",
  "Seksjonsnavn i ingredienslisten er korte, på bokmål og med stor forbokstav («Tomatsaus», «Hvit saus»).",
  "Ingen helse-, miljø- eller etikkpåstander i oppskriftsteksten – slikt hører til de kildebelagte skårene.",
] as const;
