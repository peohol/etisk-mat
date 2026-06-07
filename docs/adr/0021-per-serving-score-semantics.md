# ADR 0021: Semantikk for per-porsjon-helseskår (før implementasjon)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

`health-recipe@0.2.1` legger per-porsjon-masse inn som **forklarende kontekst** i
`explanation.caveats` (total beregnet masse, estimert porsjonsmasse = total/`servings`,
massedekning), men hovedskåren er fortsatt `basis = per_100g`. `ScoreBasis` har allerede verdien
`per_serving`, men vi har ikke definert hva en faktisk per-porsjon-**helseskår** skal bety.

Dette notatet avklarer semantikken FØR vi eventuelt lager en egen `per_serving`-Score, slik at vi
ikke ender med en tilsynelatende presis per-porsjon-skår med uklar eller misvisende mening.

## Hvorfor `per_100g` og `per_serving` ikke er utskiftbare

- **`per_100g` er intensiv.** Den uttrykker «helseprofil per 100 g av oppskriftens samlede masse»
  og er uavhengig av hvor mange porsjoner oppskriften deles i. To oppskrifter kan ha lik
  per-100g-skår selv om porsjonene er svært ulike i størrelse.
- **`per_serving` er porsjonsavhengig.** Den avhenger av `recipe.servings` og av massegrunnlaget
  (hvilke linjer som faktisk fikk masse). Samme ingrediensblanding gir ulik per-porsjon-betydning
  når `servings` endres, og porsjonsmassen er kun en delsum når massedekningen er ufullstendig.

De måler altså forskjellige ting. En per-porsjon-vurdering må ta hensyn til mengde per porsjon
(f.eks. at en stor porsjon av noe «middels sunt per 100 g» kan være mindre gunstig totalt).

## Hvorfor vi IKKE bare kopierer `value` fra `per_100g` til `per_serving`

- Å gjenbruke samme normaliserte 0–100-verdi under `basis = per_serving` ville endre **basis uten
  noen reell formelendring** – verdien betyr fortsatt «per 100 g», men ville bli merket «per
  porsjon».
- Det villeder downstream-brukere: de ville tro tallet er porsjonsjustert, mens det ikke er det.
  Det bryter også med reproduserbarhetsprinsippet (versjon/basis skal beskrive hva verdien faktisk
  er).

## Mulige strategier for fremtidig per-porsjon-score

- **A. Kun forklarende porsjonsdata, ingen egen Score** (dagens modell, `health-recipe@0.2.1`):
  per-porsjon-masse i `explanation`, hovedskår per_100g. Enkelt og ærlig; ingen ny semantikk.
- **B. Egen `Score` med `basis = per_serving`, egen formelversjon og eksplisitte
  porsjonsterskler:** krever definerte terskler (hva er en «sunn» porsjonsmengde av salt/sukker/
  mettet fett?) og valideringsgrunnlag. Mest informativ, men mest krevende og lettest å gjøre feil.
- **C. Egen output-type for næringsmengder per porsjon UTEN normalisert 0–100-score:** f.eks.
  «g salt per porsjon», «g sukker per porsjon». Faktabasert og lite villedende, men ikke en «skår».
- **D. Senere kombinasjon:** per_100g-score + porsjonsmengder + egen merking av store/små porsjoner
  (kontekst om at porsjonen er stor/liten relativt til en referanse).

## Beslutning / anbefaling

**Behold dagens modell (strategi A) inntil videre:** per-porsjon-masse som forklarende metadata, ikke
en egen Score. Vi innfører IKKE en `per_serving`-helseskår nå, fordi vi mangler definerte
porsjonsterskler og valideringsgrunnlag. Når slikt grunnlag finnes, er **strategi C eller D** den
foretrukne retningen (faktabaserte porsjonsmengder før en normalisert per-porsjon-skår), og en
eventuell per-porsjon-skår (strategi B) må oppfylle kravene under.

## Konsekvenser for en senere implementering

- **Egen formelversjon:** en per-porsjon-skår må ha sin egen `formulaVersion` (f.eks.
  `health-recipe-serving@x.y.z`), aldri gjenbruke `health-recipe@…`.
- **`dataVersion`:** må inkludere masse-/servings-grunnlaget (porsjonsverdien avhenger av begge),
  f.eks. `health@…+mass@…+servings`.
- **Confidence:** manglende massedekning må gi lav confidence og en tydelig `caveat` (porsjonsmassen
  er en delsum / ufullstendig).
- **Tester:** må vise at `servings` påvirker per-porsjon-output, men IKKE per_100g-output (de er
  uavhengige størrelser).
- **Ingen stille basis-bytte:** verdi og `basis` må alltid stemme overens med hva som faktisk er
  beregnet.

## Avgrensning

Dette er et konseptuelt designnotat. Ingen ny per-porsjon-skår, ingen semantisk endring av
skåringskode, ingen DB-/UI-/auth-/datainnhentingsendring. Per-porsjon presenteres ikke som en
validert helseformel.

## Alternativer vurdert

- **Innføre `per_serving`-skår nå (strategi B):** forkastet i denne omgang – mangler terskler og
  valideringsgrunnlag; høy risiko for misvisende presisjon.
- **Kopiere per_100g-verdien til en `per_serving`-Score:** forkastet – endrer basis uten reell
  formelendring og villeder brukere (se over).
