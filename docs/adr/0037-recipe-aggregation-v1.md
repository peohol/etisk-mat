# ADR 0037: Oppskriftsskårer `*-recipe@1.0.0` (dimensjonsspesifikk aggregering, per 100 g)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/05-oppskriftsaggregering.md` (godkjent med svar),
  `docs/scoring/recipe-aggregation-1.0.0.md` (spesifikasjon), ADR 0032–0035 (ingrediensnivå),
  ADR 0021 (faktabaserte per-porsjon-lag), CLAUDE.md (aggregering ikke naivt gjennomsnitt)

## Kontekst

Repo-eier har godkjent forslag 05 og besvart de åpne spørsmålene:

1. **Dimensjonsspesifikk aggregering:** ja.
2. **Tilberedning:** beregn fra rå råvarer nå, med standard kvalitativt forbehold om at den
   tilberedte retten kan avvike; agentbasert tilberedningskorreksjon er fremtidig arbeid.
3. **Grunnlag:** per 100 g (avklart eksplisitt etter motstrid i meldingen): porsjon er
   forfatterdefinert og urettferdig som sammenligning. Per-porsjon-fakta beholdes som tillegg.
4. **Manglende data:** ingen oppskrift holdes tilbake; manglende data signaliseres, retten vises.

## Beslutning

1. **`recipeScoresV1`** beregner rettens helse/miljø/dyrevelferd/etikk fra underliggende data
   (masser + bevis), aldri fra ferdige ingrediensskårer (unntatt velferd, som er en intensiv
   vurdering og massevektes over animalske ingredienser).
2. **Delte avbildninger:** delskår-avbildningene eksporteres fra ingrediensformlene
   (`mapNutrientDensityPer100g`/`mapBurdenPer100g`/`mapClimatePerKg`/…/`composeEthics`) og
   gjenbrukes bokstavelig, slik at rett- og ingrediensnivå ikke kan drifte.
3. **Dekket masse, ikke antatt null:** profiler/intensiteter normaliseres mot bevislagt masse;
   manglende bevis senker confidence i stedet for å fortynne verdien (samme føre-var-prinsipp som
   belastnings-delskåren i ADR 0032).
4. **`null` = ikke vurdert:** uten brukte bevis returneres null-skår (ingen gulv-verdi), samme
   semantikk som ingrediensdetaljsiden. Retten vises uansett (vedtak 4).
5. **Veto-flyt:** kritiske velferdsflagg samles per rett og returneres som `ethicsVetoes` på
   gate-kontrakten fra ADR 0035/#96.
6. **Ikke-brytende:** `health-recipe@0.2.1` og placeholder-`scoreRecipe` består til web-migrering.

## Konsekvenser

- Rett-nivå-skårer er nå metodisk konsistente med ingrediensnivået og kan vises i appen når
  migreringen gjøres (eget steg).
- Per 100 g som grunnlag gjør skårer sammenlignbare på tvers av oppskrifter uavhengig av
  porsjonsdefinisjon; per-porsjon-fakta (ADR 0021-lagene) er uendret.
- Tilberedningskorreksjon, spiselig andel og pris-/tilgjengelighetsskår er eksplisitt utestående.

## Alternativer vurdert

- **Massevektet snitt av ingrediensskårer (som `health-recipe@0.2.1`):** avvist som hovedmodell –
  bryter med prinsippet om aggregering fra grunndata (beholdes kun til migrering).
- **Per porsjon som publisert grunnlag:** avvist av repo-eier (avklart valg); porsjonsstørrelse er
  forfatterdefinert.
- **Holde tilbake retter uten full datadekning:** avvist av repo-eier – manglende data signaliseres,
  men retten vises.
