# Forslag: Miljøskår `environment@1.0.0` (ingrediensnivå)

> **Status:** FORSLAG – venter på godkjenning fra repo-eier. I dag finnes kun faktabaserte
> per-porsjon-aggregeringer (`kg_co2e`/`l_water`/`m2_land`) og placeholder-skår.

## Mål og skala

Skala `[1, 100]`, høyere er bedre. **Én enkel karbonskår er utilstrekkelig** – miljøskåren er
sammensatt av flere indikatorer, fordi biodiversitet, arealbruk og plantevernmidler også må vurderes
(NNR 2023, Helsedirektoratet).

## Foreslåtte delskårer

| Delskår | Vekt | Kommentar |
| --- | ---: | --- |
| Klimagassutslipp inkl. arealbruksendring | 25 | Må med, men ikke alene |
| Landbruk / arealbeslag / opportunity cost | 15 | Viktig i plante-vs-dyr og beite-vs-kraftfôr |
| Biodiversitet / habitat / avskoging | 20 | Høy vekt |
| Vannbruk vektet for lokal knapphet | 10 | Ikke bare rått vannvolum |
| Eutrofiering og forsuring | 10 | Særlig husdyr og intensiv drift |
| Pesticid- og økotoksisk belastning | 10 | Viktig for enkelte kulturer (frukt/bær/juice) |
| Norge-spesifikk logistikk / sesong / kjølekjede | 10 | Ekstra lag for norske brukere |

Begrunnelse: Poore & Nemecek dekker fem sentrale LCA-indikatorer (klima, areal, vann m/knapphet,
forsuring, eutrofiering); NNR 2023 løfter biodiversitet og plantevernmidler. Det gir en mer troverdig
modell enn ren CO₂e.

## Prinsipielle valg

- **Scenarioer ved ukjent opprinnelse.** En tomat i Norge kan være norsk drivhus, søreuropeisk friland
  eller langtransportert – med svært ulik kjølekjede. Miljøobservasjoner lagres som **scenarioer**, ikke
  ett falskt presist punktestimat. Poore & Nemecek viser også stor produsentvariasjon innen samme vare.
- **Transport nyansert.** Et eksplisitt logistikkledd, men **underordnet** produksjons- og
  arealdrivere for de fleste animalske varer; mer utslagsgivende for enkelte frukt-/grøntstrømmer.

## Datakilder (kildehierarki)

1. NNR 2023s miljøkapitler; Helsedirektoratets klima-/miljøråd
2. Miljødirektoratet / NIBIO (norsk kontekst)
3. Poore & Nemecek (global LCA-sammenstilling, metodisk transparent)
4. FAO / Nature Food (transport- og systemtall)

Skill mellom **globale generiske LCA-data** og **norske kontekstjusteringer**; lever ranges + confidence.

## Confidence

Lav når kun globale snitt finnes uten norsk kontekst eller opprinnelse er ukjent; høyere når
norske/scenariospesifikke data og flere indikatorer er belagt.

## Åpne spørsmål til repo-eier

1. **Godkjenner du de sju indikatorene og vektene?** Spesielt: er biodiversitet (20) riktig høyt vektet?
2. **Scenario-håndtering:** når opprinnelse er ukjent, skal vi vise *spennet* (lav–høy) eller et
   *konservativt* (verste rimelige) estimat som publisert skår?
3. **Norsk logistikk-ledd (10):** riktig vekt, eller bør det være lavere så det ikke overdøver
   produksjonsdrivere?
4. **Kilde-tillit:** er Poore & Nemecek akseptabel som global hovedkilde, supplert med norske kilder?

## Hva implementering krever (etter godkjenning)

- ADR + `environment@1.0.0` i `versions.ts`.
- Domenestøtte for **miljøscenarioer** (flere observasjoner per ingrediens/dimensjon med opprinnelse).
- Funksjon i `@etisk-mat/scoring` med scenariohåndtering, ranges og `ScoreExplanation`.
