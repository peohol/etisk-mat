# ADR 20261226-ggqg: Én ingrediensidentitet og én kategori på tvers av systemet

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0025/0049 (deterministisk UUID), ADR 0166 (visningsnavn og kategori), ADR 0167/0174
  (sletting), ADR 0168 (matvarekategorier), ADR 0180 (nye ingredienser)
- Sak: [#608](https://github.com/peohol/etisk-mat/issues/608), [#653](https://github.com/peohol/etisk-mat/issues/653)

## Kontekst

En ingrediens har en id i filene (`ing-mvt-dill`) og en UUID i databasen. Noen deler av systemet viste den
ene og noen den andre. Redaktørens valg og agentenes fyllinger kunne derfor havne på en id som resten ikke
leste, og agent-API-et fant ikke prisen på en ingrediens som bare var brukt i en kladd. Kategorien
redaktøren hadde satt, gjaldt i hull og visning, men ikke i skåringen. Søk, handleliste og «Hva kan jeg
lage?» brukte en fast liste uten redaktørens endringer og slettinger.

## Beslutning

1. **Fil-id-en er ingrediensens id overalt.** Databasens UUID er en lagringsdetalj. Oversettelsen bor ett
   sted, `createIngredientIdentity` i `packages/domain`, og gjettes aldri: en UUID gir en fil-id bare når
   fil-id-en faktisk avledes til den UUID-en. Alt som leses fra overleggstabellene, legges på fil-id-en, og
   alt som lagres, skrives på den. Finnes det to rader, gjelder den på fil-id-en.
2. **Én kategori: redaktørens foran den importerte**, også i skåringen og fil-pipelinen. Dette
   gjennomfører valget i ADR 0168 (å flytte en ingrediens til en standardkategori retter den også i
   skåringen). Unntak: kjøtt, fisk, egg og meieri kan ikke rettes til en annen kategori, fordi den
   styrer allergener, vegansk-merking og dyrevelferd. Å dra smør til «Fett og olje» eller egg til «Meieri og
   egg» i oversikten er en gruppering og lagres som plassering.
3. **Én katalog på nettsiden** (`loadIngredientCatalogue`) for oversikten, ingredienssiden, søket,
   favorittene og prisoppslaget. Handlelista bruker navn og kategori fra oppskriftene i lista. Allergener
   sjekkes også mot det importerte navnet og kategorien, så en redaktørendring aldri skjuler et allergen.
4. **Nye ingredienser** følger beslutningen i køen: et uavgjort utkast finnes bare der. Godkjent som ny
   gir en full ingrediens med hull, fyllinger og side fra godkjenningen, også før oppskriften er
   publisert. Slått sammen med en annen viser målet. Avvist vises ikke.
5. **Sletting er ett overlegg og kan angres.** Databaseraden, navn, kategori, bilde og datalån blir
   liggende uten virkning, så «Angre sletting» på ingrediensoversikten gir alt tilbake. Lån fra en slettet
   ingrediens beskjæres ved lesing (ADR 0174) i stedet for å fjernes fra databasen.

## Konsekvenser

- Agent-API-et svarer med fil-id-en som `id` og databasens UUID som `databaseId`, og godtar begge samt
  slug. Oppgaver for nye ingredienser beholder `subjectId` som før.
- Eldre rader på UUID leses riktig med en gang, og flyttes av migrasjonen
  `20261226070000_ingredient_identity_file_ids.sql` etter at koden er rullet ut. Ingen data slettes.
- Skår som endres: Gresk salat med vannmelon (helse 51,7 → 53,0) og Grønnsaksuppe (73,4 → 74,1), fordi
  vannmelon, nepe og stangselleri nå teller som frukt og grønt. Skåringsformelen er uendret.

## Forkastede alternativer

- **UUID som id overalt:** ville krevd omskriving av korpus, fasit, prisfiler og alle overlegg.
- **En oversettelsestabell i databasen:** en ekstra sannhet som må holdes i takt; UUID-en kan alltid
  avledes av fil-id-en.
