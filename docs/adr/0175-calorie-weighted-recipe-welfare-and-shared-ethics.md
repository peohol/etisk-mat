# ADR 0175: Kalorivektet dyrevelferd og felles etikkformel på oppskriftsnivå

- Status: Akseptert. «Ikke vurdert» ved manglende velferdsdata er erstattet av ADR 20261226-vn22
- Dato: 2026-07-10
- Relatert: ADR 0034 (`welfare@1.0.0`), ADR 0035 (`ethics@1.0.0`), ADR 0037 (oppskriftsaggregering),
  ADR 0135 (uvurdert dyrevelferd ≠ lav etikk), `docs/scoring/recipe-aggregation-2.0.0.md`

## Kontekst

Den forrige oppskriftsmodellen (`welfare-recipe@1.1.0` / `ethics-recipe@1.1.0`, ADR 0037/0135) hadde
flere svakheter på RETT-nivå (ingrediensnivåets `welfare@1.0.0`/`ethics@1.0.0` var uendret):

1. Oppskrifter uten animalske ingredienser fikk dyrevelferd `not_applicable` (ingen skår).
2. Animalske oppskrifter fikk et massevektet snitt av dyrevelferdsskårene, normalisert BARE over de
   animalske ingrediensene. Mengden animalsk mat relativt til hele retten påvirket derfor ikke skåren.
3. Veganske og animalske oppskrifter brukte forskjellige etikkformler (0,50/0,50 vs 0,30/0,35/0,35).
4. En animalsk ingrediens med høy velferdsskår kunne løfte snittet selv når en problematisk animalsk
   ingrediens fortsatt var til stede.

Konsekvensen var at «litt smør i en ellers plantebasert rett» kunne slå like hardt ut som «retten er
i hovedsak kjøtt», og at plantebaserte retter ikke ble belønnet for fraværet av dyrevelferdsbelastning.

## Beslutning

Ny, versjonert modell på oppskriftsnivå: `welfare-recipe@2.0.0` og `ethics-recipe@2.0.0` (samlet i
`recipeScoresV2`). Helse (`health-recipe@1.3.0`) og miljø (`environment-recipe@1.1.0`) er UENDRET.

### Dyrevelferd: kalorivektet potensmiddel (r = 0,5)

For hver ingredienslinje i er kaloribidraget `cᵢ = masse_g/100 × kcal/100 g`. Plantelinjer får den
normaliserte velferdsverdien `qᵢ = 1`; en animalsk linje med `welfare@1.0.0`-skår `vᵢ ∈ [0,100]` får
`qᵢ = √(vᵢ/100)`. Rettens dyrevelferd er

```
V = 100 · ( Σ cᵢ·qᵢ / Σ cᵢ )²
  = 100 · ( p₀ + Σⱼ pⱼ·√(vⱼ/100) )²
```

der `p₀` er planteingrediensenes kaloriandel og `pⱼ` er animalsk ingrediens `j` sin kaloriandel (alle
andelene summerer til 1). Første form brukes i koden (enklere og mer numerisk robust).

**Hvorfor plantebaserte oppskrifter får 100.** En helt plantebasert rett har ingen direkte animalsk
produksjon å belaste, og `V = 100·(p₀·1)² = 100`. Dette er en FAKTISK vurdering (ikke `not_applicable`):
det gir plantebaserte retter en meningsfull, sammenlignbar toppskår, og gjør at etikkformelen kan være
felles for alle retter. Det kreves ikke kaloridata for å fastslå at animalsk produksjon er fraværende.

**Hvorfor kaloriandel og ikke masseandel blant bare animalske ingredienser.** Kalorier fanger bedre enn
masse hvor mye av MÅLTIDET en animalsk ingrediens faktisk utgjør (vann og grønnsaker er tunge, men
energifattige). Ved å normalisere over rettens TOTALE kalorier – ikke bare de animalske – lar en liten
animalsk andel trekke skåren bare litt ned, mens en rett som i hovedsak er kjøtt trekkes mye ned. Den
massevektede modellen normaliserte bort nettopp denne andelen.

**Hvorfor potensmiddel med r = 0,5.** `qᵢ = √(vᵢ/100)` og kvadreringen gir et middel som ligger MELLOM
det aritmetiske snittet (r = 1, straffer lave skårer for lite) og det uvektede geometriske produktet
(r → 0, straffer for hardt). Lave velferdsskårer trekker altså mer ned enn ved et vanlig snitt, men
effekten er mer moderat enn ved et rent produkt. To egenskaper faller pent ut: en rett med KUN én
animalsk ingrediens får nøyaktig ingrediensens velferdsskår (`V = 100·(√(v/100))² = v`), og en liten
kaloriandel gir liten påvirkning.

**Hvorfor ingrediensantall ikke straffes.** Modellen er invariant under oppdeling: deler man én
ingredienslinje i flere identiske linjer, er `Σcᵢqᵢ` og `Σcᵢ` uendret, så `V` er uendret. «Flere
animalske ingredienser» gir bare lavere skår når de representerer ytterligere animalsk kaloriandel eller
ytterligere velferdsbelastning – ikke fordi de er flere linjer.

### Etikk: felles formel for alle oppskrifter

Alle oppskrifter bruker

```
E = 100 · (Helse/100)^0,30 · (Miljø/100)^0,35 · (Dyrevelferd/100)^0,35
```

Også veganske retter: for dem er `V = 100`, så velferdsleddet blir 1. Den gamle planteformelen
(0,50/0,50 uten dyrevelferd) brukes ikke lenger på oppskriftsnivå. Forklaringens faktorer viser alltid
eksponentene 0,30/0,35/0,35, matematisk konsistent med formelen.

**Hvorfor samme formel for alle.** Én formel gir sammenlignbare etikkskårer på tvers av veganske og
animalske retter, og fjerner den kunstige diskontinuiteten mellom to formler. Fordi plantebaserte retter
nå har en reell dyrevelferd (100), er velferdsleddet veldefinert for alle.

### Caps og vetoer (videreført)

Dyrevelferd < 20 gir etikktak 25; miljø < 15 gir etikktak 30; kritiske velferdsflagg gir eksplisitte
etiske vetoer knyttet til de relevante ingrediens-ID-ene. En vegansk dyrevelferd på 100 utløser
naturligvis ikke velferdscap.

### Manglende data (konservativt; aldri «perfekt velferd»)

- **Vegansk rett:** dyrevelferd settes til en faktisk vurdert 100. Confidence reflekterer uløste
  ingredienslinjer / ukjent kategorisering.
- **Animalsk ingrediens uten velferdsdata (og ikke fisk):** retten får INGEN endelig dyrevelferds- eller
  etikkskår. Vi returnerer en eksplisitt «Ikke vurdert»-tilstand med ingrediens-ID-er og forklaring, slik
  at skårer forblir sammenlignbare (ingen delvis skår over bare NOEN animalske ingredienser). Fiskens
  strenge føre-var-modell i `welfare@1.0.0` regnes fortsatt som en (lavkonfidens) vurdering, ikke et hull.
- **Animalsk ingrediens uten kalori-/massegrunnlag:** vi antar ALDRI null kalorier. Retten får «Ikke
  vurdert» med tydelig årsak. En bevisst mengdeløs animalsk GARNITYR («til dryssing», ADR 0054) er derimot
  neglisjerbar og holdes utenfor beregningen uten å blokkere.
- **Planteingrediens uten kaloridata:** kan konservativt holdes utenfor nevneren (plantekaloriene som
  ellers hadde `qᵢ = 1` brukes da ikke til å heve skåren), med tydelig caveat og senket confidence. Brukes
  ikke dersom ingrediensens kategori er ukjent.
- **Animalsk rett med uvurdert dyrevelferd:** ingen endelig etikkskår (`null` med forklaring) – den gamle
  planteformelen brukes ALDRI som nødløsning. Oppskriften vises fortsatt i appen; manglende skår holder den
  ikke tilbake.

### Avgrensning mot ingrediensnivået

`welfare@1.0.0`, `ethics@1.0.0` og `composeEthics` (ingrediensnivå) er UENDRET. Oppskriftsnivået bruker en
egen, tydelig atskilt `composeRecipeEthicsV2` – ingen delt standardparameter eller implisitt gren kan bruke
feil formel på feil nivå. `welfare-recipe@2.0.0` aggregerer ingrediensenes `welfare@1.0.0`-verdier og endrer
dem ikke.

## Kjente begrensninger

- **Kalorivekting er en normalisert intensitet, ikke absolutt total skade.** Modellen måler en egenskap ved
  RETTEN (per porsjon/normalisert), ikke summen av dyrevelferdsbelastning. En normalisert intensitetsskår kan
  derfor ikke garantere at det å gjøre en oppskrift STØRRE ved å legge til ekstra kalorier aldri forbedrer
  skåren. Den relevante monotoniegenskapen er at animalske kalorier med skår under 100 trekker ned NÅR de
  erstatter plantekalorier ved uendret total kalorimengde.
- Kaloridata (`kcal`-bevis) må finnes for animalske ingredienser; ellers er retten «Ikke vurdert». Det er en
  bevisst, konservativ avveining mot å gjette kaloriandeler.
- Velferdsverdiene arver alle begrensningene i `welfare@1.0.0` (heuristiske rubrikker, konservativ fisk).

## Konsekvenser

- Plantebaserte retter får dyrevelferd 100 og en etikkskår som belønner fraværet av dyrevelferdsbelastning.
- Animalske retter skåres etter faktisk animalsk kaloriandel og produksjonsvelferd; små mengder betyr lite.
- Enkelte retter med en animalsk ingrediens UTEN velferdsdata (f.eks. lasagne med utenlandsk parmesan, som
  bevisst mangler norsk velferdsrubrikk) vises nå ærlig som «Ikke vurdert» på velferd/etikk i stedet for en
  delvis skår. Retten vises fortsatt.
- Versjonsbump: `welfare-recipe@2.0.0`, `ethics-recipe@2.0.0` (+ dataVersioner). `reassess` peker nå på de
  nye versjonene, så publiserte oppskrifter re-skåres ved neste kjøring; web regner skår live per visning.
- ADR 0135s etikk-håndtering av uvurdert dyrevelferd er REVIDERT: etikk beregnes ikke lenger fra helse+miljø
  (planteformelen) med senket confidence – den blir nå eksplisitt «Ikke vurdert».
```
