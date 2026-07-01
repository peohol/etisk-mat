# ADR 0141: Velferdsrubrikker for gris/svin og slaktekylling/broiler

- Status: Akseptert
- Dato: 2026-07-01
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0038 (fiskerubrikk), ADR 0041 (verpehøne-rubrikk),
  ADR 0075 (melkeku-rubrikk + velferds-innhenting), ADR 0135 («Ikke vurdert» fremfor feil verdi),
  ADR 0136 (kildedyr-styrt dyrevelferd), ADR 0137 (sau/lam- og geit-rubrikker – mal for denne)

## Kontekst

Kildedyr-styrt dyrevelferd (ADR 0136) gjorde dyrevelferd til en egenskap ved KILDEDYRET: alle
produkter fra samme dyr deler samme velferdsskår, og `welfareEvidenceForSource(ingredientId,
sourceAnimal)` bygger bevisene deterministisk fra den dyrespesifikke rubrikken. ADR 0137 la til sau/lam
og geit i vokabularet `WelfareSourceAnimal`, men `gris` og `slaktekylling` manglet fortsatt rubrikk – så
kjøttprodukter fra gris (svinekjøtt, bacon, skinke) og slaktekylling (kyllingfilet, kyllingkjøttdeig)
fikk INGEN velferdsdata og forble «Ikke vurdert» (ADR 0135).

Animalia «Kjøttets tilstand» er allerede en GODKJENT velferdskilde (`src-animalia-kjottets-tilstand`)
som dekker svin og fjørfe – så dette kan gjøres uten ny kildebeslutning. Som for de andre landdyr-
rubrikkene finnes ingen ren dødelighetsprosent å forankre `wq_health` på (fiskerubrikken er unntaket),
så verdiene forankres kvalitativt på verifiserbare norske velferdsfakta, avbildet til konservative
sjablong-delskårer.

Repo-eier (lege) fikk lagt frem det kildebelagte grunnlaget og de foreslåtte, konservative delskårene
FØR forankring (2026-07-01) og godkjente begge rubrikkene.

## Beslutning

### 1. To nye velferdsrubrikker i `@etisk-mat/scoring`

- `welfare-rubric-pig@0.1.0` (`mapPigWelfareRubric`) for gris/svin.
- `welfare-rubric-broiler@0.1.0` (`mapBroilerWelfareRubric`) for slaktekylling/broiler.

Begge speiler sau/geit-mønsteret (ADR 0137): kvalitativt forankret på norske velferdsfakta, avbildet til
de fem `wq_*`-delskårene, konservative sjablonger (ingen delskår over 70), lav confidence (0,3),
kalibreres i review uten å endre `welfare@1.0.0`. Se `docs/scoring/welfare-rubric-pig-broiler-0.1.0.md`.

- **Gris:** anker på dyrevelferdsprogram for svin (forskriftsfestet 2020), forbud mot rutinemessig
  halekupering, krav om løsdrift for purker + rotemateriale/strø, og svært god norsk svinehelse med
  svært lavt antibiotikaforbruk (ingen salmonella). Forbehold som trekker ned: intensiv innendørs
  oppstalling uten beite/utegang, spedgristap (smågrisdødelighet før avvenning) og CO2-bedøving ved
  slakt. Ligger dermed lavere enn sau/geit på miljø/atferd. Godkjente default-delskårer (intensiv
  innendørs + DVP): miljø 40, atferd 40, helse 60, slakt 48, fôr 55. En valgfri `outdoorAccess` løfter
  miljø/atferd for frilandsgris.
- **Slaktekylling:** anker på dyrevelferdsprogram for slaktekylling (2013), daglig dødelighets-
  registrering og tråputehelse-scoring (fotråte), lav dødelighet (~2,6 % i 2019 – svært god vs.
  Europa/Nord-Amerika) og lavt antibiotikaforbruk (narasin utfaset 2016). Forbehold som trekker ned:
  raskt voksende hybrider (beinhelse/hjerte-kar), svært korte liv (~30 dager), høy dyretetthet
  innendørs, store flokker, ingen utgang og gassbedøving ved slakt. Ligger lavest på atferd. Godkjente
  default-delskårer (hurtigvoksende hybrid + DVP): miljø 40, atferd 35, helse 55, slakt 45, fôr 55. En
  valgfri `slowerGrowingBreed` løfter helse/atferd for saktevoksende raser.

### 2. Utvidet kildedyr-vokabular

`WelfareSourceAnimal` utvides med `gris` og `slaktekylling`. `gris` bruker pig-rubrikken; `slaktekylling`
bruker broiler-rubrikken.

### 3. Velferdsbevis-byggere + dispatch i `@etisk-mat/impact`

`welfareEvidenceForSource` får grener for `gris` (pig-rubrikk) og `slaktekylling` (broiler-rubrikk), som
bygger `wq_*`-`EvidenceItem` med kilde `src-animalia-kjottets-tilstand` og dyrespesifikk `sourceVersion`
(speiler `buildSheepWelfareEvidence`/`buildGoatWelfareEvidence`). Se slice 2.

### 4. DB-CHECK + admin-etiketter + klassifiserings-vokabular

`ingredient_welfare_sources.source_animal`-CHECK-en utvides med `'gris','slaktekylling'` (ny migrasjon,
kjørt mot DEV), admin-UI-et `/admin/welfare-source` får etiketter («Gris (svin)», «Slaktekylling»), og
det tillatte kildedyr-vokabularet i klassifiserings-prompten (`welfare-source-classification@0.1.0`)
utvides tilsvarende, slik at auto-innhentingen kan foreslå gris/slaktekylling. Se slice 3–4.

## Konsekvenser

- Kjøttprodukter fra gris eller slaktekylling som klassifiseres til riktig kildedyr får nå en
  kildebelagt velferdsskår deterministisk fra den dyrespesifikke rubrikken – ikke «Ikke vurdert».
- Tallene er fortsatt deterministiske (prinsipp 9); modellen tolker bare HVILKET dyr ingrediensen
  kommer fra (kildedyr-klassifiseringen). Verdiene er konservative og kalibreres i review.
- Alle rubrikk-dekte landdyr i Norge (melkeku, verpehøne, sau/lam, geit, gris, slaktekylling) + fisk
  har nå en rubrikk; andre dyr (f.eks. kalkun, and) forblir «Ikke vurdert» til egne rubrikker lages.
</content>
</invoke>
