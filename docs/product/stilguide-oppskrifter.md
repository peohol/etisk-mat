# Stilguide for publiserte oppskrifter

Standardiseringsagenten (ADR 0052 steg 5) omskriver alle oppskrifter til denne stilguiden.
**Kilden agentene faktisk får er den versjonerte konstanten `RECIPE_STYLE_RULES` i
`packages/prompts/src/styleGuide.ts`** – dette dokumentet forklarer reglene for mennesker.
Endringer gjøres i konstanten og skal alltid følges av versjonsbump på
`recipe-standardization` i `packages/prompts/src/versions.ts`.

## Reglene

1. **Norsk bokmål, du-form med imperativ.** «Hakk løken», ikke «Løken hakkes». Konsistent
   tiltaleform gjør trinnene korte og entydige – og lette å lese opp i matlagingsmodusen.
2. **Ett trinn = ett naturlig arbeidsmål**, vanligvis på én til tre korte setninger. Det som hører til samme arbeid, slås
   sammen, og trinnet deles når det skifter hva man holder på med. Tilbehør og andre deler som lages ved siden av, får egne
   trinn. Ingen egne trinn bare for å finne frem ting ([ADR 20261231-h4rj](../adr/20261231-h4rj-rolig-og-forutsigbar-arbeidsflyt-i-fremgangsmaten.md)).
   **Omtal maten, ikke det den ligger i:** «Tilsett løken», ikke «tilsett innholdet i skålen». En beholder nevnes når det
   hjelper kokken ([ADR 20261229-st09](../adr/20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md)).
3. **Alt omskrives med egne ord.** Kildens formuleringer, anekdoter, historier og markedsføring
   gjenbrukes aldri – det er både stilkravet og det opphavsrettslige kravet (ADR 0051).
4. **Ingen kulturelle markører eller personlige referanser.** «Slik bestemor lagde den» og
   «vår families favoritt» fjernes; oppskriften skal stå på egne ben.
5. **Beskrivende, nøytrale titler** uten varemerker og superlativer: «Linsegryte med gulrot»,
   ikke «Verdens beste gryte».
6. **Kun tillatte enheter:** g, ml, ts, ss, stk. Utenlandske mål (cups, oz, pund, sticks)
   regnes om til metrisk.
7. **Celsius og minutter** for temperatur og tid.
8. **Konsistente ingrediensnavn:** liten forbokstav i lister, og trinnene bruker samme navn som
   ingredienslisten («tilsett linsene», ikke «tilsett belgfruktene»).
9. **Ingen helse-, miljø- eller etikkpåstander i oppskriftsteksten.** Slike utsagn hører til de
   kildebelagte, forklarbare skårene – aldri som løs prosa i en oppskrift.
10. **Korte seksjonsnavn i ingredienslisten** når retten har komponenter som tilberedes hver for
    seg: bokmål med stor forbokstav («Tomatsaus», «Hvit saus»). Se ADR 0054 – som også beskriver
    uspesifiserte mengder («salt etter behov» uten tall) og at trinn-nevnte ingredienser skal inn
    i ingredienslisten.

## Hvorfor en stilguide?

- **Enhetlig brukeropplevelse:** alle oppskrifter leses, søkes og brukes likt.
- **Juridisk trygghet:** konsekvent omskriving er en del av kildepolicyen (ADR 0051).
- **Maskinlesbarhet:** korte imperativ-trinn gir bedre steg-bygging i matlagingsmodusen og
  enklere parsing/validering i pipelinen.
