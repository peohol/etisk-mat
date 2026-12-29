# Runbook: ferdige utkast til fremgangsmåten

Et stegutkast gir en oppskrift ny fremgangsmåte uten at den skåres på nytt
([ADR 20261229-st09](../adr/20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md)). Kunnskap
skriver utkastet, og kjøringen bruker teksten ordrett. Skjemaet er `StepDraft` i `packages/domain/src/stepDraft.ts`.

## Filen

`data/pipeline/step-drafts/<oppskriftens id>.json`:

```json
{
  "recipeId": "recipe-eksempel",
  "steps": ["Finhakk løken og eventuelt hvitløken.", "Bland kjøttet, løken og brødsmulene i en stor bolle."],
  "lines": [{ "ingredientId": "ing-mvt-persille", "condition": "tørket", "form": null }],
  "restore": [{ "ingredientId": "ing-mvt-hvitlok", "sourceLine": "Minced garlic (optional)" }]
}
```

- **`steps`**: hele fremgangsmåten, ett element per steg, uten numre. Skriv ikke egne steg for å finne frem ting, og
  ikke utstyrslister. Tider og temperaturer må stå i kilden.
- **`lines`** (valgfri): retter hvordan en linje omtales, med `form`, `condition`, `note` og `optional`. Utelatte felt er
  uendret, og `null` fjerner feltet. `position` (fra 0) trengs bare når ingrediensen står på flere linjer. Merket «anslått
  mengde» og andre forklaringer på regnestykket blir stående uansett.
- **`restore`** (valgfri): setter inn igjen en ingrediens kilden kaller valgfri og ikke oppgir mengde for. `sourceLine` er
  kildens linje, ordrett. `section` må være en del oppskriften har. Linjen vises med «valgfritt» og regnes ikke med.

Mengder og ingredienser kan ikke endres her. Slikt rettes i agentkøen
([agent-API-et](agent-api.md#spørsmål-på-oppskrifter-trinn-c)).

En linje som er satt inn igjen, blir stående ved senere kjøringer: den gir ikke lenger noen sak, så den gamle avgjørelsen
om å ta den ut brukes ikke igjen.

## Finne oppskriftene

`pnpm pipeline outdated-steps` viser oppskriftene der stegene er skrevet etter de gamle reglene, og om det ligger et utkast.

## Ta utkastene i bruk

1. Utkastene må være på `main`.
2. Koordinatoren bestiller én kjøring med `request_recipe_reruns` og `stepsOnly: { candidateIds }` (høyst 100).
   Oppskrifter uten utkast kan også være med; da skriver kjøringen teksten selv.
3. `rerun-ordered` legger inn utkastet, flytter filen til `work/<kandidat>/step-draft.json` og setter oppskriften til
   `explained`. Har utkastet en feil, står oppskriften urørt, og meldingen sier hva som er galt.
4. Kjøringen tar utstyrssteget og den uavhengige kontrollen som vanlig. Skårene regnes ikke ut på nytt.
5. Oppskrifter som alt er synlige, viser den nye teksten når redaktøren trykker «Vis alle på nettstedet» under
   «Nye versjoner av synlige oppskrifter» i Admin → «Oppskrifter og data».

Oppskrifter med en redaktørendring (speilegg, gresk salat) kan ikke bestilles før endringen er fjernet.

## Kontroll

`pnpm vitest run apps/worker/src/pipeline/stepDrafts.test.ts` sier hva som må rettes i hvert utkast. CI kjører den samme
testen. Les teksten til slutt med spørsmålet: ville en erfaren hjemmekokk som vil lage retten så enkelt og effektivt som
mulig, faktisk ha fulgt fremgangsmåten slik den er beskrevet?
