# ADR 0104: RecipeStep[] som autoritativ steg-representasjon

Status: akseptert
Dato: 2026-06-25

> Bygger på ADR 0026 (guided-cooking-mode / RecipeStep-kontrakten), ADR 0027/0064 (veiledet
> steg-generering + utstyrssteget) og ADR 0052 (beholder-regler). Realiserer det ADR 0026 utsatte:
> å koble `RecipeStep[]` til `Recipe` og gjøre den til den autoritative steg-visningen.

> Endret 29.12.2026: inndelingen i Forberedelser og Tilbereding i visningen er endret i
> [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md).

## Kontekst

Repo-eier observerte to konkrete problemer i publiserte oppskrifter:

- **Problem 2 (beholdere):** Beholdere/utstyr brukes i et steg uten å være tydelig forklart – brukeren
  vet ikke hvilken bolle/panne et steg sikter til.
- **Problem 3 (forberedelse vs. tilbereding):** Skillet mellom mise en place og selve tilberedningen
  var ustrukturert (`preparationSteps`/`cookingSteps` er frie `string[]`).

Samtidig fantes infrastrukturen allerede, men frakoblet:

- `RecipeStep` (ADR 0026) er en rik kontrakt: `kind` (prep/cook/bake/serve/…), `equipment[]` per steg,
  `ingredientRefs[]`, `timer`, `sensoryCue`.
- Utstyrssteget (`runEquipStep`, ADR 0064) GENERERER `RecipeStep[]` via en KI-agent, utleder
  `recipe.equipment` deterministisk fra stegenes utstyr – og **forkastet så stegene**.
- Stegene ble likevel persistert per kandidat i `data/pipeline/steps/<id>.json`, men aldri lest tilbake
  av web-appen.
- Matlagingsmodusen (cook-siden) bygde `RecipeStep[]` HEURISTISK på klient hver gang
  (`buildGuidedSteps`), i stedet for å bruke de agent-genererte.

Kort sagt: de strukturerte stegene fantes, men ble ikke lagret på oppskriften eller vist.

## Beslutning

Gjør `RecipeStep[]` til den AUTORITATIVE steg-representasjonen, additivt og ikke-brekkende:

1. **Domene:** `Recipe` får et valgfritt `structuredSteps?: RecipeStep[]`. `steps`/`preparationSteps`/
   `cookingSteps` (string[]) beholdes – oppskrifter uten strukturerte steg er fortsatt gyldige.
2. **Pipeline:** `runEquipStep` lagrer `generation.data.steps` på `recipe.structuredSteps` (i tillegg til
   den deterministisk utledede `recipe.equipment`). Fremtidige oppskrifter bærer stegene.
3. **Backfill:** `sync-published-recipes` joiner inn de allerede-lagrede stegene fra
   `data/pipeline/steps/` via `candidateId` for oppskrifter som ikke alt har feltet – så ALLE
   eksisterende publiserte oppskrifter lyser opp uten å kjøres gjennom pipelinen på nytt.
4. **Visning:** Et felles, server-only oppslag `resolveGuidedSteps(recipe) = recipe.structuredSteps ??
   buildGuidedSteps(recipe)` gir både visningssiden og matlagingsmodusen de autoritative stegene når de
   finnes, og en deterministisk heuristisk fallback ellers. Visningen grupperer stegene i
   Forberedelser/Tilbereding/Servering etter `kind` (problem 3) og viser «Utstyr: …» per steg (problem
   2). «Finn fram»-stegene (`gather_ingredients`/`gather_equipment`) utelates i visningen – de dekkes av
   Ingredienser-/Utstyr-seksjonene.

## Alternativer vurdert

- **Bare vise heuristiske `buildGuidedSteps` (ingen lagring).** Forkastet: heuristikken gir ikke utstyr
  per prep/cook-steg (all utstyr havner på `gather_equipment`-steget), så problem 2 ville ikke bli løst.
  De agent-genererte stegene har derimot rikt per-steg-utstyr.
- **Erstatte `preparationSteps`/`cookingSteps` med `structuredSteps`.** Forkastet for nå: et brytende
  skjemaskifte uten gevinst. De frie stegene er en grei fallback og brukes av `buildGuidedSteps`.
- **Backfill ved å mutere oppskrifts-draftene.** Forkastet: å joine i sync er additivt, krever ingen
  re-validering av draft-filene, og er forward-kompatibelt (drafts som alt har feltet beholder sitt).

## Konsekvenser

- Problem 2 og 3 er løst ved roten for alle 15 publiserte oppskrifter: faseinndelte steg med utstyr per
  steg, og matlagingsmodusen viser nøyaktig de samme stegene som visningen.
- `structuredSteps` er nå det naturlige stedet å henge videre struktur (timere i visningen,
  beholder-sjekker i review – jf. ADR 0102/0103 `unused_equipment`).
- Ingen endring i statusmaskinen, skåringsformlene eller eksisterende migrasjoner. Eldre oppskrifter
  uten steg faller trygt tilbake til tekst-stegene.
- Etter publisering av nye oppskrifter må `pnpm --filter @etisk-mat/web sync:recipes` kjøres (som før) –
  nå bærer bundelen også de strukturerte stegene.
