# ADR 0099: Telte delenheter (`countedUnit`) for `stk`-linjer som ikke teller hele varer

- Status: Akseptert
- Dato: 2026-06-20
- Relatert: ADR 0006 (`stk`/enheter), ADR 0029 (valgfri kanonisk masse for `stk`),
  ADR 0060 + ADR 0092 (standardvekt `gramPerPiece` fra Matvaretabellens porsjonsdata),
  masselaget i `packages/scoring/src/mass.ts`

## Kontekst

`stk`-linjer regnes om til gram via ingrediensens standardvekt per stykk (`gramPerPiece`, ADR
0060/0092). For hvitløk er den ekte «stk»-porsjonen den HELE løken (45 g), mens oppskrifter typisk
teller **fedd** (~3 g). En linje «2 fedd hvitløk» ble lagret som `displayUnit: "stk"` med kun et
fritekst-`note: "fedd"`, og masselaget multipliserte da `2 × 45 g = 90 g` – en overestimering på
omtrent 15×. Det samme gjelder andre delenheter: «skive» av et brød, «båt» av en løk.

Det er et oppskriftslinje-/enhetsproblem, ikke et ingrediensproblem (ADR 0060 noterte det som åpent).
Effekten på en enkelt oppskriftsskår er liten (hvitløk er et marginalt massebidrag, og skårene er
uansett «grovt estimert»), men tallet var feil både i skåringen og synlig i oppskriftsvisningen
(«~90 g»-hintet), så det skulle rettes på enhetsnivå.

## Beslutning

### 1. Nytt valgfritt felt `countedUnit` på `RecipeIngredient`

`countedUnit` (norsk bokmål, f.eks. «fedd»/«skive»/«båt») markerer at en `stk`-linje teller navngitte
DELER av den hele varen, ikke hele stykker. Det er kun gyldig sammen med `displayUnit: "stk"`
(håndhevet i domeneskjemaet). Det skiller seg bevisst fra `form` («i båter» = hvordan en HEL vare er
delt opp), som ikke endrer antallssemantikken.

Feltet er rent additivt (valgfritt, ingen default), på linje med `form`/`condition`/`isGarnish`.
Persistenskolonne er utsatt sammen med de øvrige parser-feltene (TODO.md); Supabase-mappingen dropper
det trygt til da, som for de andre parser-feltene.

### 2. Masselaget bruker ikke standardvekten for en delenhet

`resolveIngredientMassGrams` hopper over `gramPerPiece`-grenen når `countedUnit` er satt. Da må linjen
bære en eksplisitt `canonicalQuantity` i gram (det vanlige `canonicalUnit: "g"`-løpet), ellers
degraderer den til `missing_canonical_mass` – ingen massebidrag, men aldri en overestimert hel vare.
Hele-stykk-linjer (uten `countedUnit`) er uendret.

### 3. Eksplisitt gram-mengde på de berørte linjene

De to korpuslinjene som teller hvitløksfedd får en eksplisitt, lavpresisjons standardmasse i gram
(et fedd ≈ 3 g; «lite fedd» ≈ 2 g). Dette er en standardiserings-estimering av oppskriftslinjen
(som «400 g tomater»), ikke et ingrediens-faktatall, og krever derfor ikke egen `AttributeProvenance`.
Lasagne: «2 fedd» = 6 g (var allerede satt); Pico de gallo: «1 lite fedd» = 2 g (var tidligere
uoppløst og ble feilberegnet til 45 g).

### 4. Visning og fremtidige importer

Oppskriftsvisningen og matlagingsmodusen viser delenheten («2 fedd») i stedet for «2 stk». Dette
gjelder både den synlige «finn frem»-lista og selve mise en place-steget, slik at HÅNDFRI opplesing
(TTS, som leser stegets tekst) også sier «2 fedd», ikke «2 stk». «~X g»-hintet på oppskriftssiden
bruker linjens EGEN kanoniske masse når den er oppgitt (`canonicalGrams`, samme gram skåringen bruker
– «2 fedd» ≈ 6 g), og faller bare tilbake til standardvekt per hel vare (`gramPerPiece`) for hele
stykker uten eksplisitt masse. Slik viser hintet aldri lenger hel-vare-vekten for en delenhet.
Standardiserings-prompten er bumpet til `recipe-standardization@0.7.0` med instruks om å sette
`countedUnit` + eksplisitt gram for delenheter, så nye importer ikke gjenskaper overestimatet.

### 5. Provenance-gaten følger samme semantikk

`assessMassProvenanceCoverage` (ADR 0022) avgjør om en oppskrifts masse-faktatall er kildebelagt nok
til publisering. For en vanlig `stk`→`g`-linje godtas enten `gramPerPiece` ELLER en eksplisitt
`canonicalQuantity` på linjen. For en telt delenhet bruker masselaget IKKE `gramPerPiece`, så gaten
godtar den heller ikke: en `countedUnit`-linje krever provenance for sin eksplisitte
`canonicalQuantity`. Ellers kunne hel-vare-standardvekten (kildebelagt fra Matvaretabellen) «dekke»
en delenhet-masse skåringen aldri brukte – en falsk positiv. Konsekvens: en delenhet-linje er først
masse-publiserbar når den eksplisitte gram-mengden er belagt; et eget kildebelagt standardvekt-per-
delenhet (f.eks. gram per fedd) finnes ikke ennå, så dagens to korpuslinjer hviler på et uvurdert
estimat (allerede merket «grovt estimert»). Å re-vurdere den lagrede `published`-statusen deres hører
til oppdateringsagenten (TODO), ikke denne endringen.

## Konsekvenser

- `stk`-linjer som teller delenheter overestimeres ikke lenger, verken i skåringen eller i visningen.
- En delenhet uten eksplisitt masse degraderer ærlig til `missing_canonical_mass` i stedet for et
  galt tall – konsistent med ADR 0029/0054.
- Marginal endring på eksisterende skårer (hvitløk er et lite massebidrag), men korrekt og forklarbart.

## Alternativer vurdert

- **Egen visningsenhet «fedd»/«skive»/«båt»:** ville utvidet det kontrollerte enhetsvokabularet
  (CLAUDE.md-prinsipp 7: g/ml/ts/ss/stk) med ingrediens-spesifikke enheter, og omregningen til gram
  ville fortsatt vært ingrediens-spesifikk. Forkastet.
- **Parse delenheten fra fritekst-`note`:** skjør og uten struktur. Forkastet til fordel for et
  eksplisitt, validert felt.
- **La gramPerPiece-grenen stå og bare sette `canonicalQuantity` på linjene:** ville rettet dagens to
  linjer, men ikke selve masselaget – neste fedd-import uten kanonisk masse ville overestimert på nytt.
