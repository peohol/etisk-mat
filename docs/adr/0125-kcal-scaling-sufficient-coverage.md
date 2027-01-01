# ADR 0125: kcal-skalering ved tilstrekkelig (ikke bare 100 %) energidekning

- Status: Akseptert. Hva målet deles på, er erstattet av [ADR 20270101-wq7m](20270101-wq7m-kcal-malet-gjelder-hele-maltidet.md)
- Dato: 2026-06-29
- Relaterte: `packages/scoring/src/recipeNutrients.ts` (`estimateRecipeNutrientsPerServing`, ADR 0021
  strategi C), `apps/web/src/lib/energy-scaling.ts` (`energyScaleFactor`), `apps/web/src/lib/recipe-data.ts`
  (`pipelineRecipeView`), `apps/web/src/components/RecipeDetail.tsx`. CLAUDE.md-prinsipp 9 (deterministiske
  tall) + 6 (norsk brukertekst).

## Kontekst

kcal-skalering lar brukeren oppgi et ønsket energiinnhold (kcal) per porsjon; ingredienslista skaleres da
med faktoren `mål / base`, der `base` er oppskriftens naturlige kcal/porsjon (`energyScaleFactor`).
Faktoren krever et PÅLITELIG `base`-tall.

Tidligere ble `base` (`energyPerServingKcal` i web-visningsmodellen) bare satt når energien var **100 %
kildebelagt**: all masse løst (`unresolvedMassLines.length === 0`) OG kcal-bevis for alle masse-løste
linjer (`energyPerServing.kcal.complete === true`). Mange oppskrifter med nesten-full dekning fikk derfor
aldri kcal-mål-feltet, selv om grunnlaget var godt nok i praksis.

Problemet med å bare løsne kravet: ved delvis dekning er `base` en **delsum** (energien fra udekkede linjer
mangler), altså for lav → faktoren `mål / base` blir for HØY → skaleringen overdrives.

## Beslutning

Tillat kcal-skalering ved **tilstrekkelig** dekning, med en deterministisk korreksjon og tydelig
anslags-merking. Innført i en ren kjerne `energyBaseForScaling(nutrients, { minCoverage })` i
`@etisk-mat/scoring`:

1. **Dekningsterskel ≥ 0,90 (repo-eier/lege-beslutning).** Både
   - linjebasert masse-dekning (`massCoverage = løste linjer / alle linjer`), og
   - energidekning etter masse (`coveredMassGrams / totalResolvedMassGrams` – andelen av den løste massen
     som faktisk hadde kcal-bevis)

   må være ≥ terskelen. Da er det målbare gapet lite (restfeil ≤ ~10 %). Terskelen er parametrisert
   (`minCoverage`, standard 0,9) for fremtidig justering.

2. **Anti-overdriv: oppjuster basen.** Delsummen løftes til et fullt anslag for den løste massen ved å
   dele på energidekningen: `base = amountPerServing / energyMassCoverage`. Dette fjerner det systematiske
   underestimatet for linjer som har masse men mangler kcal-bevis (under antakelsen om jevn energitetthet
   over den løste massen). Restgapet fra linjer UTEN løst masse (ukjent masse) korrigeres ikke – men
   terskelen holder det lite, og resultatet merkes som anslag.

3. **Anslags-merking i UI.** Når basen ikke er 100 % kildebelagt (`isEstimate = true`) markeres kcal-tallet
   med «~» og en fotnote («Energien er ikke fullt kildebelagt … kcal-tallet er et anslag … Bruk det som en
   pekepinn, ikke et eksakt mål.»), på linje med den eksisterende avrundings-fotnoten. Fullt kildebelagte
   oppskrifter er uendret (ingen «~», `isEstimate = false`).

Funksjonen returnerer `null` (ingen kcal-skalering tilbys) når det ikke finnes kcal-bevis, når basen ikke er
et gyldig positivt tall, eller når en av dekningene er under terskelen.

## Konsekvenser

- Flere oppskrifter (nesten-full energidekning) får kcal-mål-feltet, uten å overdrive skaleringen og uten å
  villede: anslag er tydelig merket.
- Tallene forblir deterministiske (prinsipp 9): de kommer fra de kildebelagte næringsbevisene via
  `estimateRecipeNutrientsPerServing`, ikke fra en LLM. Korreksjonen er ren aritmetikk.
- Additivt felt `EnergyPerServing.coveredMassGrams` (samlet løst masse for linjene som bidro med
  energibevis) eksponeres fra `recipeNutrients`; eksisterende semantikk er uendret.
- `RecipeView` får et additivt felt `energyPerServingKcalIsEstimate`.

## Alternativer vurdert

- **Strengere terskel (≥ 0,95):** færre oppskrifter, men anslaget nærmere fullt kildebelagt. Forkastet til
  fordel for bedre dekning; restfeilen ved 0,9 er liten og merkes uansett.
- **Snillere terskel (≥ 0,80):** flest oppskrifter, men restfeil opp mot ~20 % – mer avhengig av
  anslags-merkingen for ikke å villede. Forkastet.
- **Ingen oppjustering (bruk delsummen direkte):** ville systematisk overdrevet skaleringen. Forkastet.

## Tillegg (2026-06-29): masse-dekning etter VEKT, ikke linjeantall

Den første versjonen gatet masse-dekningen på ANDEL LINJER med løst masse (`massCoverage = løste linjer /
alle linjer`). Det viste seg for strengt for krydrede retter: f.eks. «Krydret tomatsuppe» har 7 linjer der
2 krydder (pepper og kajennepepper, oppgitt i ts) mangler tetthet for ml→g. Linje-dekningen ble 5/7 ≈ 71 %
(< 90 %) og blokkerte skalering – selv om de to krydderne i VEKT utgjør < 0,5 % av retten (tomater + fløte
≈ 1737 g). Energidekningen var samtidig 100 %; det var altså bare den linjebaserte masse-gaten som feilet.

Repo-eier (lege) valgte å fikse dette. Masse-gaten måler nå dekning etter **vekt**: hver uløst linje
begrenses OVENFRA – for en volum-linje vet vi volumet (ts/ss/ml), så `upperBoundGrams = volum ×
MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML` (konservativt tak 2 g/ml); en gram-oppgitt linje uten ingrediensdata
får sin eksakte mengde. Dekningen = `løst masse / (løst masse + Σ øvre grenser)`, og må være ≥ terskelen.
Kan en uløst linje IKKE begrenses (telt vare uten kjent vekt/volum), faller vi konservativt tilbake til den
strenge linjebaserte `massCoverage`. Taket gjør sjekken konservativ (overestimerer ukjent masse), så en
linje må være reelt liten for å regnes som neglisjerbar. Tallet merkes fortsatt som anslag.

Nytt: `unresolvedLineUpperBoundGrams` + `MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML` i masselaget, og additivt
`upperBoundGrams` på de uløste masse-linjene (`resolveRecipeMassLines` → `RecipeNutrientsPerServing`).
Effekt: «Krydret tomatsuppe» og «Eggerøre» får nå kcal-skalering (anslag), uten å senke terskelen.

**Oppfølging (besluttet samtidig):** legge inn kildebelagte tettheter (g/ml) for krydder over tid, så
ts→g regnes eksakt (både mer nøyaktig kcal OG riktige gram i ingredienslista). Sporet i `TODO.md`.

## Tillegg 2 (2026-06-29): «etter smak»-ingredienser teller ikke mot dekningen

Etter vekt-baseringen var f.eks. «Amerikanske pannekaker» fortsatt blokkert. Eneste uløste linje var
**«salt etter smak»** – en BEVISST mengdeløs ingrediens (`unspecifiedQuantity`, ADR 0054), ikke et
datahull. Den har ingen oppgitt mengde (ingen volum å begrense ovenfra) og ~0 kcal, men den dro
linje-dekningen ned til 5/6 = 83 % og tvang linjebasert fallback.

Repo-eier (lege) valgte å la slike «etter smak»-linjer være **neglisjerbare**: de holdes HELT utenfor
kcal-skalerings-terskelen (verken teller eller blokkerer). Skille fra telte varer:

- Nytt `MassResolutionReason`-alternativ `unspecified_quantity` (egen årsak for `unspecifiedQuantity`-
  linjer), distinkt fra `missing_canonical_mass` (telt vare uten kjent standardvekt – kan være en reell
  mengde og blokkerer fortsatt).
- `energyBaseForScaling` filtrerer bort `unspecified_quantity`-linjer før dekningssjekken, og holder dem
  utenfor nevneren også i den linjebaserte fallbacken (`resolvedLines / (totalLines − antall etter-smak)`).

Effekt: «Amerikanske pannekaker», «Bruschetta», «Guacamole», «Salsa» og «Tabbouleh» får nå kcal-skalering
(anslag). «Lasagne» og «Pico de gallo» forblir blokkert – de har EKTE ukjente mengder (telte varer uten
standardvekt / manglende tetthet), som dekkes av tetthets-/standardvekt-oppfølgingen, ikke av denne
terskeljusteringen. kcal merkes fortsatt som anslag.
