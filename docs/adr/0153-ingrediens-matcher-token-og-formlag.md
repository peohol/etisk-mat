# ADR 0153: Token-/form-lag i ingrediens-matcheren + slug-disambiguering ved variant-kollisjon

- Status: akseptert (2026-07-02)
- Relatert: ADR 0073 (datainnhentingsagent), ADR 0076 (acquire-gaps), ADR 0086 (diakritikk-folding),
  Fase A-rapporten (`docs/reports/fase-a-oppskrifts-pipeline-2026-07-01.md`, funn #2 og #5),
  produksjonsklargjøringsplanen (`docs/plans/produksjonsklargjoring.md`, Fase 3).

## Kontekst

Fase A-kjøringen viste at navne-matcheren (`packages/matvaretabellen/src/matchFood.ts`) bommet på
norske variantnavn som FINNES i Matvaretabellen: «koriander malt» traff ikke «Korianderfrø»,
«kajennepepper» ikke «Pepper, cayenne, rød», «laurbærblad» ikke «Laurbærblad, tørket». Konsekvensen
var at acquire-gaps opprettet tomme ingrediens-utkast og holdt oppskrifter unødig tilbake, selv om
kildebelagt næring var fullt tilgjengelig (funn #2). I tillegg kunne cayenne aldri hentes som egen
ingrediens fordi basisnavnet «Pepper» ga slug «pepper», som kolliderer med eksisterende sort pepper
(funn #5).

Matcheren var substring-/prefiksbasert: eksakt navn, basisnavn (før komma), basisnavn-prefiks,
nøkkelord, substring – uten ordrekkefølge-uavhengighet, uten formforståelse (malt/tørket/frø) og med
en flat bearbeidings-straff som også rammet varer der hylleformen ER basisvaren.

## Beslutning

`matchFood.ts` får et token-/form-lag oppå de eksisterende tierne (alle gamle tiers og terskler
beholdes):

1. **Token-dekomponering:** navn deles i ord-tokens som foldes (diakritikk, ADR 0086) og
   alias-normaliseres, og klassifiseres som kjerne, hylleform («malt», «tørket», «tørr(e)»,
   «pulver», «frø», «knust») eller fersk-markør («rå», «fersk», «frisk»). Kompound-suffiks skilles
   ut («korianderfrø» → kjerne «koriander» + form «frø»), med genitiv-s-toleranse
   («sennepsfrø» ↔ «sennep»).
2. **Ordrekkefølge-uavhengig kjerne-likhet:** like kjerne-token-mengder gir et basisnavn-aktig treff
   (72). Ber spørringen om en hylleform og matvaren har en (alle hylleformer er innbyrdes
   kompatible: malt ↔ tørket ↔ frø), løftes treffet til auto-match-nivå (90); en fersk vare er da
   tvert imot en form-KONFLIKT (−22, og rå-bonusen på +25 gis ikke). Dermed: «koriander malt» →
   «Korianderfrø» (trygt), mens «koriander» alene fortsatt → «Koriander, rå».
3. **Sammensatt-ords-ekvivalens:** en ett-ords-spørring matcher konkatenasjonen av to av matvarens
   kjerne-tokens (begge rekkefølger, med/uten fuge-s): «cayennepepper» ↔ «Pepper, cayenne, rød» (80).
4. **Alias-tabell (kuratert, liten):** kjente norske stavevarianter foldes til katalogens skrivemåte
   («kajenne» → «cayenne»). Kun til sammenligning, aldri visning.
5. **Hylleform-unntak i bearbeidings-straffen:** ved eksakt basisnavn-treff der matvarens eneste
   bearbeidings-markører er tørket/malt/frø/knust («Laurbærblad, tørket», «Erter, tørre») bortfaller
   straffen – for slike varer er hylleformen basisvaren. Rå-bonusen består, så en rå variant vinner
   fortsatt med klar margin der begge finnes. «pulver» og våt bearbeiding (kokt, saus, hermetisk …)
   straffes som før.
6. **Slug-disambiguering ved kollisjon (funn #5):** når `proposeSelection`-basisnavnet kolliderer med
   en eksisterende mapping, prøver `runNutritionAcquire` ett nytt forslag med de TO første
   komma-segmentene («Pepper, cayenne, rød» → slug «pepper-cayenne», navn «Pepper, cayenne»). Først
   når også dette kolliderer, rapporteres kollisjon. **Avgrensning (Codex P2):** disambiguering skjer
   KUN når andre-segmentet er et ekte variant-/sortsnavn – tilstands-/opprinnelses-deskriptorer
   («importert», «norsk», «rå», «kokt», «økologisk» …, se `NON_DISTINCT_VARIANT_SEGMENTS`) gjør ikke
   varen til en egen ingrediens, så «Gulrot, importert, rå» mot eksisterende `ing-mvt-gulrot` forblir
   en kollisjon på review-stien. Kollisjonsvernet mot at to Matvaretabellen-varianter av samme
   basisvare blir to ingredienser består dermed.

Auto-match-terskelen (score ≥ 80 og margin ≥ 15) er uendret. To kompatible hylleformer i katalogen
(«Korianderfrø» OG «Koriander, tørket») gir bevisst `ambiguous` → menneskelig review med kandidatliste
– matcheren gjetter aldri mellom likeverdige treff.

## Konsekvenser

- Oppskrifter holdes ikke lenger tilbake på ingredienser Matvaretabellen faktisk dekker; færre tomme
  utkast og færre manuelle `acquire --food-id`-inngrep (målsettingen i Fase 3).
- En vare som kun finnes tørket kan nå auto-matches fra en spørring uten formord («laurbærblad» →
  «Laurbærblad, tørket»). Avveining: der katalogen KUN har en tørket variant av noe som normalt er
  ferskt, kan det gi en tørket match – akseptert fordi ingrediensen uansett importeres som
  `needs_review` (mappingen er kvalitetsgaten, ADR 0073), og rå-varianten vinner alltid når den finnes.
- Alias-tabellen er bevisst minimal og kuratert; nye varianter legges til ved dokumenterte bom, ikke
  spekulativt.
- Kanoniske navn fra disambiguering beholder kildens komma-form («Pepper, cayenne»); admin kan
  finpusse navnet i review.
