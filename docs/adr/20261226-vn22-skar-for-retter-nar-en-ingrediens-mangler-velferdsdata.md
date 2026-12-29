# ADR 20261226-vn22: Skår for retter når en ingrediens mangler velferdsdata

- Status: Akseptert. Repo-eier valgte «Under 5 % for begge» i avklaring `89efd1f4`, 26.12.2026
- Dato: 2026-12-26
- Endrer: ADR 0175 (bare «Ikke vurdert» ved manglende velferdsdata) og ADR 0190 (når et velferdshull stopper
  «Gjør synlig»)
- Bygger på: ADR 0136 (kildedyr), ADR 20261226-s80c (animalsk opphav)
- Regel, fasit og kilder: #756 (Kunnskap). Formler: `docs/scoring/welfare-recipe-2.1.0.md`

## Kontekst

Manglet én animalsk ingrediens velferdsdata, fikk hele retten «Ikke vurdert» på dyrevelferd og ingen
etikkskår, og den kunne ikke gjøres synlig. Det gjaldt honningen i timatim fitfit og majonesen i coleslaw,
der ingen godkjent kilde finnes. Repo-eier vil at leseren skal få en skår med en ærlig merknad (avklaring
`2695d033`).

## Beslutning

1. **Kjent dyr i en sammensatt vare:** bare den dokumenterte animalske andelen av kaloriene teller. Andelen
   regnes av koden fra Matvaretabellen (`packages/matvaretabellen/src/animalShare.ts`) og følger ingrediensen
   som et bevis med kilde og utregning. Enheten kan ikke legges inn av en agent eller i admin.
2. **Lite utslag i verste fall:** får ingrediensene uten data lavest mulig velferd, og faller både dyrevelferd
   og etikk under 5 %, regnes retten uten dem.
3. **Ellers lånes en skår:** medianen av kildedyrene i samme gruppe (egg og melk, eller kjøtt), regnet av
   rubrikkene.
4. **Ukjent vekt eller kalorier** gir fortsatt «Ikke vurdert».
5. **Merknaden** ligger i skårens forklaring (`explanation.notices`) og vises under dyrevelferd og etikk.
6. **«Gjør synlig»** stoppes ikke av et velferdshull skåren har tatt høyde for, når varen ikke kan få et
   kildedyr (honning). Kjøtt, egg og norsk meieri skal ha skåren til sitt eget dyr og stopper til hullet er
   fylt. Hullet står fortsatt i hulloversikten, så en ny kilde
   erstatter lånet uten kodeendring.
7. **Valgene er innstillinger** i `packages/scoring/src/welfarePolicy.ts`: grensen, hvilke skårer som avgjør,
   og om bare den animalske delen teller.

Rubrikkens inndata og sikkerhet per kildedyr er flyttet fra `impact` til `scoring` (`SOURCE_ANIMAL_WELFARE`),
så bevisene og medianen regnes av samme tall.

## Konsekvenser

- Formelversjonen er `welfare-recipe@2.1.0`. Retter uten slike hull får nøyaktig samme skår som før:
  oppskriftene i repoet er regnet med gammel og ny kode og sammenlignet.
- En lånt skår har sikkerhet 0,18 og vises som «Foreløpig». Etikken har høyere sikkerhet, fordi helse og miljø
  er kjent, men får samme merknad.
- Verste fall er bare en måling. Den lagres ikke, vises ikke og gir aldri veto. Kritiske funn fra andre
  ingredienser gir veto som før.
- «Vegansk» følger fortsatt ingrediensene, aldri skåren.
- Storfe til kjøtt fikk egen rubrikk samme dag (ADR 20261226-rch8), og medianen for kjøtt gikk fra 47,975 til
  49,45.

## Tillegg 28.12.2026: brød med egg (#928)

Hele challahen talte som animalsk, fordi protein ikke kan være sporstoff i en vare med mye mel. Beslutning 1 gjelder
nå også slike varer: kolesterol kan være sporstoff, og en vare tabellen mangler, kan låne andelen fra den nærmeste
(`standIn`), med lavere sikkerhet og en merknad som sier det. Er andelen ukjent, sier merknaden at alt teller som
animalsk. Kildedyr i koden gjelder også ingredienser utenfor Matvaretabellen, likt på nettstedet og i pipelinen.
