# Runbook: ferdige utkast til fremgangsmåten

Et stegutkast gir en oppskrift ny fremgangsmåte uten at den skåres på nytt
([ADR 20261229-st09](../adr/20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md)). Kunnskap
skriver utkastet, og kjøringen bruker teksten ordrett. Skjemaet er `StepDraft` i `packages/domain/src/stepDraft.ts`.

Skriv etter målet og reglene i [ADR 20261231-h4rj](../adr/20261231-h4rj-rolig-og-forutsigbar-arbeidsflyt-i-fremgangsmaten.md).
Agentens fulle instruks står i `packages/prompts/src/guidedStepGeneration.ts`, og gjennomgangen kontrollen gjør, i
`packages/prompts/src/practicalCooking.ts`.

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
  ikke utstyrslister. Tider og temperaturer må stå i kilden. Summen av tider som følger etter hverandre i kilden, er
  lov når setningen sier det: «Gryten trenger 18–22 minutter til sammen». Appen teller bollene: skriv «en bolle», «en annen
  bolle» og «en egen bolle», så viser utstyrsoversikten «3 boller».
  Skal bare en merknad rettes, kopier teksten ordrett fra `structuredSteps`, uten de to «Finn frem»-stegene.
  Det er stegene leserne ser. Feltet `steps` i oppskriften kan være en eldre og kortere versjon.
- **`lines`** (valgfri): retter hvordan en linje omtales, med `form`, `condition`, `note` og `optional`. Utelatte felt er
  uendret, og `null` fjerner feltet. `position` (fra 0) trengs bare når ingrediensen står på flere linjer. Merket «anslått
  mengde» og andre forklaringer på regnestykket blir stående uansett.
- **`restore`** (valgfri): setter inn igjen en ingrediens kilden kaller valgfri og ikke oppgir mengde for. `sourceLine` er
  kildens linje, ordrett. `section` må være en del oppskriften har. Linjen vises med «valgfritt» og regnes ikke med.

Mengder og ingredienser kan ikke endres her. En feil i hvordan kilden er lest, rettes i agentkøen
([agent-API-et](agent-api.md#spørsmål-på-oppskrifter-trinn-c)). Skal retten avvike fra kilden, skrives en
[tilpasning](tilpasninger.md).

Sier dagens steg at hendene skal vaskes, at temperaturen skal måles, eller at maten skal være gjennomstekt, må utkastet også si
det. Ellers brukes det ikke.

En linje som er satt inn igjen, blir stående ved senere kjøringer: den gir ikke lenger noen sak, så den gamle avgjørelsen
om å ta den ut brukes ikke igjen.

## Finne oppskriftene

`pnpm pipeline outdated-steps` viser oppskriftene der stegene er skrevet etter de gamle reglene, og om det ligger et utkast.
Under står merker for tungvint arbeidsflyt i alle oppskriftene. Merkene er tips: vurder hvert av dem, og la gode steg stå.

## Ta utkastene i bruk

1. Utkastene må være på `main`.
2. Koordinatoren bestiller én kjøring med `request_recipe_reruns` og `stepsOnly: { candidateIds }` (høyst 100).
   Oppskrifter uten utkast kan også være med; da skriver kjøringen teksten selv.
3. `rerun-ordered` legger inn utkastet, flytter filen til `work/<kandidat>/step-draft.json` og setter oppskriften til
   `explained`. Har utkastet en feil, står oppskriften urørt, og meldingen sier hva som er galt.
4. Kjøringen tar utstyrssteget og den uavhengige kontrollen som vanlig. Skårene regnes ikke ut på nytt. Et utkast endres
   aldri; har kontrollen noe å si om arbeidsflyten, står det i PR-en. Uten utkast skrives stegene på nytt én gang.
5. Oppskrifter som alt er synlige, viser den nye teksten når redaktøren trykker «Vis alle på nettstedet» under
   «Nye versjoner av synlige oppskrifter» i Admin → «Oppskrifter og data».

Oppskrifter med en redaktørendring (speilegg, gresk salat) kan ikke bestilles før endringen er fjernet.

## Kontroll

`pnpm vitest run apps/worker/src/pipeline/stepDrafts.test.ts` sier hva som må rettes i hvert utkast. CI kjører den samme
testen. Gå så gjennom stegene som om du står alene på et vanlig kjøkken med én skjærefjøl og bare har lest så langt, og svar på:
ville en erfaren hjemmekokk som vil lage retten så enkelt og effektivt som mulig, faktisk ha fulgt fremgangsmåten slik den
er beskrevet, og har en som aldri har laget retten, fått alle opplysningene som trengs?
