# ADR 0059: Omtrentlig skåring ved uspesifiserte mengder + admin-flate for review

- Status: Akseptert (repo-eier-beslutning 2026-06-13)
- Dato: 2026-06-13
- Relatert: ADR 0054 (uspesifiserte mengder), ADR 0056 (kanonisering), ADR 0057 (bevisinnsamling),
  ADR 0052 (pipelinen), `docs/scoring/principles.md`

## Kontekst

To beslutninger fra repo-eier, som svar på spørsmål reist da lasagne-kandidaten nådde
bevis-steget:

1. **Skåring når ingredienser mangler mengde.** Oppskriftsskår er masse-vektet, men en oppskrift
   som lasagnen har ingredienser uten oppløselig mengde (uspesifiserte: «masse basilikum», salt
   etter behov, lasagneplater; samt `stk`/`ml` uten `gramPerPiece`/tetthet). Da finnes det ikke
   masse å vekte med.
2. **Hvor autonom skal ingrediens-kanoniseringen være**, og hvordan skal mennesket gripe inn.

## Beslutning

### 1. Sjablongmengder i bakgrunnen + tydelig «omtrentlig»-merking

For skåring/næringsberegning brukes **sjablongmengder** (standard porsjons-/mengdeantakelser) for
ingredienser uten oppløselig mengde, slik at en oppskrift likevel får et estimat. Dette øker
usikkerheten, og håndteres med **transparent merking** – ikke skjuling:

- Næringstall vises rundet til **2 gjeldende siffer** (samme `roundToSignificantDigits` som
  ingrediensmengder) med **tilde-prefiks**: `284,3 kcal → «~ 280 kcal»`, `3,49 g → «~ 3,5 g»`.
- Under panelet vises forbeholdet: «Fordi oppskriften inneholder ingredienser med uspesifisert
  mengde, er tallene over grovt estimert.»

**Forhold til ADR 0054 («ALDRI estimer mengde kilden ikke oppgir»):** uendret for det som VISES
som oppskriftens ingrediensmengder – de forblir uspesifiserte («masse basilikum», ikke et oppdiktet
tall). Sjablongmengdene brukes KUN internt i bakgrunnsberegningen og presenteres aldri som kildens
mengde. Sjablongverdiene er ikke kildebelagte fakta, men **åpne modellantakelser**, eksplisitt
merket som grovt estimat – derfor er de forenlige med provenance-prinsippet (ingen udokumentert
påstand presenteres som fakta).

Implementasjonsbiten som er gjort nå: den rene formateringen (`formatNutritionValue` +
`APPROXIMATE_NUTRITION_DISCLAIMER` i `apps/web/src/lib/format-quantity.ts`). GJENSTÅR (egne
byggesteg, se TODO): et versjonert, dokumentert **sjablong-/estimert-masse-lag** (inkl.
`gramPerPiece` for `stk` og tetthet for `ml`), selve skåringssteget (`evidence_gathered → scored`)
som kjører `health-recipe@1.0.0` på estimert masse og flagger resultatet `approximate`, og en
modelleringsbeslutning om kilden for sjablongverdiene (standard porsjonstabell vs. per ingrediens).

### 2. Admin-flate i appen (start: read-only oversikt + ingrediens-reviewkø)

Kanoniseringen skal **auto-matche ved høy sikkerhet** og ellers legge ingrediensen i en
**review-kø** som mennesket håndterer i en **admin-flate i selve appen** (ikke i GitHub, aldri
manuell JSON-redigering). Admin nås via egen adresse (f.eks. `/admin`), foreløpig uten
passordbeskyttelse, og er ikke lenket fra appens vanlige UI.

Gjort nå: en **read-only** start – `/admin`-landingsside og `/admin/pipeline`-dashbord som leser
den fil-baserte pipeline-køen (`data/pipeline/`, ADR 0053) på byggetidspunktet og viser kandidater
i innboksen/under prosessering + ingrediens-reviewkøen (nye kanoniske ingredienser pipelinen har
opprettet, med kanoniseringsforbehold). Dette gir admin innsyn uten å åpne GitHub.

GJENSTÅR (TODO): selve handlings-/skrive-pathen (godkjenn match, velg manuelt fra kategorisortert
kanonisk liste, rediger ferdige oppskrifter: ingredienser/utstyr/steg). Det krever et **skrivbart
lager** – et åpent arkitekturvalg, fordi Vercels filsystem er read-only i runtime: enten (a) holde
fil+PR-modellen (ADR 0053) der admin-handlinger blir commits/PR-er, eller (b) flytte
pipeline-/review-tilstanden til Supabase (skrivbart fra web-appen, med eksisterende repository-/
auth-lag). Dette er en repo-eier-beslutning og bygges ikke før den er tatt.

## Konsekvenser

- Lasagnen kan etter hvert få en omtrentlig, tydelig merket helseskår i stedet for «ingen skår».
- Admin får innsyn i pipelinen i appen nå; full kuratering (godkjenne/redigere via UI) venter på
  lager-valget.
- Auto-match-terskelen og review-køens skrive-path er neste store byggesteg mot full autonomi.

## Alternativer vurdert

- **La oppskrifter med uspesifiserte mengder stå uten skår:** gir dårligere dekning og skjuler at
  vi faktisk kan gi et nyttig estimat. Forkastet til fordel for åpent merket estimat.
- **Manuell JSON-redigering / GitHub-review for ingredienskøen:** eksplisitt uønsket av repo-eier;
  admin skal kunne gjøre alt via UI.
