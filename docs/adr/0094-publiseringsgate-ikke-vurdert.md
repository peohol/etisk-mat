# ADR 0094: Publiseringsgate – levedyktige retter publiseres med «Ikke vurdert» (steg 2/3)

Status: akseptert
Dato: 2026-06-16

> Steg 2 av «Publiser med Ikke vurdert» (ADR 0093). Steg 1 (ADR 0093) reframet fullstendighets-gaten
> slik at bare de aller tynneste retter holdes tilbake. Dette steget gjør at de levedyktige retter
> faktisk **publiseres** – også når enkelte dimensjoner mangler – i stedet for å stoppe i manuell kø.

## Kontekst

Etter ADR 0093 fortsetter en levedyktig oppskrift til skåring selv om en dimensjon mangler.
Skåringslaget (`recipeScoresV1`) produserer da bare de delskårene det er grunnlag for (resten blir
`null`), og web-laget viser allerede manglende/tynne dimensjoner ærlig:

- `scoreState()` (`packages/ui`) viser «Ikke vurdert» for en dimensjon uten skår og «Foreløpig» når
  confidence er svært lav.
- Sorteringen (`RecipesList`) legger allerede uskårede retter SIST (manglende metrikk ⇒ bakerst).

Men den deterministiske publiseringsgaten (`evaluatePublication`, ADR 0022/0070) blokkerte fortsatt
på **samlet confidence under terskelen** (`MIN_PUBLISH_CONFIDENCE = 0,4`, der samlet confidence er
den LAVESTE delskåren). En levedyktig-men-tynn rett gikk derfor til `needs_review` og ble aldri
synlig. Det motvirker repo-eiers mål om at retter skal kunne publiseres med manglende skårer.

## Beslutning

For OPPSKRIFTER slås confidence-gulvet AV i publiseringsgaten (`enforceConfidenceFloor: false`):

- En **levedyktig** rett (passerte ADR 0093-gaten) publiseres også med tynt grunnlag. Ærligheten
  ligger i visningen: tynne dimensjoner vises som «Ikke vurdert»/«Foreløpig», og uskårede retter
  rangeres sist i søk/sortering (begge finnes allerede i web-laget).
- Lav-men-gyldig samlet confidence blir et **notat** (åpenhet), ikke en blocker.
- **Ufravikelig fortsatt:** kilde (provenance), ikke eksempeldata, begge forklaringene, og ingen åpne
  røde flagg fra skeptiker-agenten (`fail`/`publishBlockers`) blokkerer som før.
- **Sikkerhetsvakt:** en rett HELT uten beregnet skår (`hasComputedScore: false`) auto-publiseres
  IKKE – det er ingenting å vise, så den går til `needs_review`. (I praksis sjelden, siden
  ADR 0093-gaten allerede holder de tynneste tilbake, men gaten skal feile trygt.)
- En **ugyldig** confidence-verdi (NaN/feil skala) blokkerer fortsatt uansett – det er en bug, ikke
  et tynt grunnlag.

`evaluatePublication` får to nye, valgfrie inndatafelt: `enforceConfidenceFloor` (default `true`) og
`hasComputedScore` (default `true`), så ingrediens-/andre kall er uendret. Bare oppskriftssteget
(`runReviewStep`) setter dem.

## Konsekvenser

- Godt OG tynt dekkede levedyktige retter blir synlige; de tynne nedprioriteres og merkes ærlig i
  stedet for å gjemmes i manuell kø.
- ADR 0070s confidence-terskel gjelder fortsatt for ikke-oppskrifter (uendret), og dokumenteres nå
  som oppskrifts-spesifikt avslått.
- Ingen villedende tall: en dimensjon uten/with for tynt grunnlag vises som «Ikke vurdert»/«Foreløpig»,
  ikke som et selvsikkert tall (web-laget, uendret her). Per-dimensjons-visningsterskelen kan
  finjusteres senere ved behov.
- Gjenstår (steg 3/3): admin-utfylling via CLI for å fylle manglende data på tilbakeholdte retter.
