# ADR 0084: Automatisk, kildebelagt masse-faktatall når pipelinen oppretter ingredienser

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0060 (masse-faktatall fra porsjonsdata), ADR 0082/0083 (density-dimensjon + kilder),
  ADR 0056 (kanonisering), ADR 0022 (masse-/kildegate). Bygger på `mapFood.ts`
  (`resolvePortionMassFacts`) og `@etisk-mat/density`.

## Kontekst

«Volum og vekt»-kortet skal alltid ha riktig, **kildebelagt** info (tetthet / standardvekt per stk)
fra det øyeblikket en ingrediens opprettes. Men kanoniseringssteget (`runCanonicalizeStep`) opprettet
«bare» ingrediens-utkast uten masse-faktatall og uten provenance, og pipelinens lagringslag
(`PipelineStores`) hadde ingen kanal for å PERSISTERE `AttributeProvenance`. Resultatet var at nye
ingredienser manglet belegg til noen senere matchet dem mot Matvaretabellen.

## Beslutning

### 1. Resolver: Matvaretabellen primær, FAO fallback

`resolveIngredientMassFacts(ingredientId, name, retrievedAt)` (`@etisk-mat/matvaretabellen`):

- **Matvaretabellen (primær):** matcher ingrediensnavnet mot den godkjente snapshoten
  (`bestAutoMatch`); ved et trygt basisvare-treff utledes tetthet («1 dl = X g») og/eller standardvekt
  (ekte «stk»-porsjon) av porsjonsdataen, med `EvidenceItem` + `AttributeProvenance` belagt mot
  Matvaretabellen (nå godkjent for `density`).
- **FAO/INFOODS (fallback):** når Matvaretabellen mangler tetthet og navnet finnes i en kuratert
  norsk→FAO-alias, hentes tettheten fra `@etisk-mat/density`.
- Returnerer `undefined` når ingen godkjent kilde dekker varen (ingen påstand uten kilde).

### 2. Utvidet pipeline-lagring: `MassFactsStorePort`

`PipelineStores` får en **valgfri** `massFacts`-port (`saveDraft`/`listFor`) som persisterer belegget
(bevis + attributt-provenance). Valgfri = smale tester slipper å implementere den; fil-storen
(`createFileStores`) leverer den (én `mass-facts/<ingredientId>.json` per ingrediens).

### 3. Kanonisering setter verdier + persisterer belegg fra start

`runCanonicalizeStep` kaller resolveren for hvert `create_new`-utkast, setter
`densityGramPerMl`/`gramPerPiece` på utkastet, og – når `massFacts`-storen finnes – lagrer belegget.

## Konsekvenser

- Nye ingredienser fra pipelinen får kildebelagt masse-faktatall fra start; «Volum og vekt»-kortet
  kan vise «Kildebelagt fra Matvaretabellen» i stedet for «trenger egen kilde».
- Ingen modellkjøring: oppslaget er DETERMINISTISK (navn → godkjent kilde), på linje med den
  deterministiske ernæringsbeleggingen (ADR 0057).
- `massFacts`-porten er valgfri og bakoverkompatibel; eksisterende `PipelineStores`-mocks er uendret.
- Gjenstår: Supabase-persistens av masse-faktatall-belegget (repository-laget), og å koble fil-lagret
  belegg inn i web-detaljsiden for pipeline-utkast (i dag dekkes katalog-/Matvaretabellen-ingredienser).
