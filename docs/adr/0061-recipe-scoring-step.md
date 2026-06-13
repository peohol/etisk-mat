# ADR 0061: Skåringssteget i oppskriftspipelinen (deterministisk recipe@1.0.0)

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, steg 10–11), ADR 0057 (bevis), ADR 0060 (masse), ADR 0037
  (oppskriftsskår-metodikk), `packages/scoring/src/recipeScoresV1.ts`

## Kontekst

Etter bevisinnsamlingen (ADR 0057) står kandidaten i `evidence_gathered`. Neste steg i statusmaskinen
er skåring (`evidence_gathered → scored`, evt. `→ rejected` via etikk-gaten). De ratifiserte
oppskriftsformlene (`*-recipe@1.0.0`, ADR 0037) finnes allerede som `recipeScoresV1`; dette steget
kobler dem inn i pipelinen.

## Beslutning

### 1. Deterministisk steg, ingen KI

Skåring er KODE (ADR 0052 steg 10: sterkere garanti enn en agent). `runScoreStep` slår opp rettens
ingredienser (`IngredientStorePort.getById` – ny: full record fra Matvaretabellen-korpus + utkast)
og deres ernæringsbevis (`EvidenceStorePort.nutritionFor`), kjører `recipeScoresV1`, og lagrer
rettens skårer (`data/pipeline/scores/<kandidat>.json`). Ingen modell, ingen svar-fil – kjøres rett
av CLI-en (`submit --step score`), som bevis-steget.

### 2. Manglende data holder aldri retten tilbake; usikkerhet bæres i confidence

`recipeScoresV1` (ADR 0037) regner masse-vektet fra de kildebelagte, masse-løste linjene.
Uspesifiserte/uløste mengder gir lavere massedekning og dermed lavere confidence + caveats – aldri
oppdiktede tall. En dimensjon uten bevis gir `null` (ikke en falsk skår). Dette realiserer repo-eiers
«grovt estimert»-valg: tall vises med forbehold (`formatNutritionValue` + disclaimer, ADR 0059),
ikke skjules.

### 3. Etikk-forkastningsgaten (steg 11)

Når etikk faktisk kan beregnes (krever rettens helse- OG miljøskår) og er under `MIN_ETHICS_SCORE`,
forkastes kandidaten (`→ rejected`) og arkiveres med formelversjon (for oppdateringsagentens
re-åpning). Mangler miljødata (som i dag), er etikk `null` og gaten utløses ikke.

### 4. Masselaget bruker nå `gramPerPiece` for `stk`-linjer (ADR 0060-oppfølging)

`resolveIngredientMassGrams` løste tidligere bare linjer med kanonisk masse, så `stk`-linjer uten
`canonicalQuantity` (f.eks. «1 løk») ga ingen masse – og `gramPerPiece` fra ADR 0060 ble aldri
brukt. Lagt til den deterministiske `stk→g`-grenen `displayQuantity × gramPerPiece`, som
`assessMassProvenanceCoverage` allerede forventet. Ingen formelendring (kun masse-input-dekning);
eksisterende eksempelskårer er uendret (de bruker gram-linjer).

## Konsekvenser

- Lasagne-kandidaten er skåret: **helse 63/100** med LAV confidence (22 %) og massedekning 48 %
  (vann/miso/pepper/muskatnøtt mangler tetthet; flere mengder er uspesifiserte) – ærlig «grovt
  estimert». Skåren er kildebelagt (`isExampleData: false`), men ligger på et `draft`-utkast og er
  ikke publisert. Miljø/etikk er `null` (mangler miljødata); velferd har 0 % confidence (ingen
  velferdsbevis).
- Skårene er deterministiske og reproduserbare (ProvenanceRun med inn-/ut-hash, `scoring`/`system`).
- Neste steg i vurderingshalvdelen: forklaring (`scored → explained`), så utstyr, skeptiker og
  publiseringsgate. Miljø-/velferds-confidence løftes når de respektive kildene tas inn.
