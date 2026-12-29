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

## Kontroll

`pnpm vitest run apps/worker/src/pipeline/stepDrafts.test.ts` sier hva som må rettes i hvert utkast. CI kjører den samme
testen. Les teksten til slutt med spørsmålet: ville en erfaren hjemmekokk som vil lage retten så enkelt og effektivt som
mulig, faktisk ha fulgt fremgangsmåten slik den er beskrevet?
