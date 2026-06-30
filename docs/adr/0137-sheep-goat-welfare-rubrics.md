# ADR 0137: Velferdsrubrikker for sau/lam og geit

- Status: Akseptert
- Dato: 2026-06-30
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0038 (fiskerubrikk), ADR 0041 (verpehøne-rubrikk),
  ADR 0075 (melkeku-rubrikk + velferds-innhenting), ADR 0135 («Ikke vurdert» fremfor feil verdi),
  ADR 0136 (kildedyr-styrt dyrevelferd)

## Kontekst

Kildedyr-styrt dyrevelferd (ADR 0136) gjorde dyrevelferd til en egenskap ved KILDEDYRET: alle
produkter fra samme dyr deler samme velferdsskår, og `welfareEvidenceForSource(ingredientId,
sourceAnimal)` bygger bevisene deterministisk fra den dyrespesifikke rubrikken. Vokabularet
`WelfareSourceAnimal` dekket bare `melkeku`, `verpehøne` og `oppdrettslaks` – så en ingrediens fra
sau, lam eller geit (f.eks. fårikål-kjøtt, lammelår, geitost) fikk INGEN velferdsdata og forble «Ikke
vurdert» (ADR 0135).

Repo-eiers kjerneprinsipp er at en ingrediens fra et dyr uten velferdsdata skal få dataen HENTET fra
kildene, ikke punte til admin. Animalia «Kjøttets tilstand» er allerede en GODKJENT velferdskilde som
dekker sau og geit – så dette kan gjøres uten ny kildebeslutning. Repo-eier bekreftet (2026-06-30) at
verdiene skal forankres på samme måte som melkeku/verpehøne: kvalitative norske velferdsfakta avbildet
til konservative sjablong-delskårer (ingen ren dødelighetsanker finnes for disse artene).

## Beslutning

### 1. To nye velferdsrubrikker i `@etisk-mat/scoring`

- `welfare-rubric-sheep@0.1.0` (`mapSheepWelfareRubric`) for sau/lam.
- `welfare-rubric-goat@0.1.0` (`mapGoatWelfareRubric`) for geit.

Begge speiler melkeku-/verpehøne-mønsteret: kvalitativt forankret på norske velferdsfakta, avbildet til
de fem `wq_*`-delskårene, konservative sjablonger (ingen delskår over 70), lav confidence (0,3),
kalibreres i review uten å endre `welfare@1.0.0`. Se `docs/scoring/welfare-rubric-sheep-goat-0.1.0.md`.

- **Sau/lam:** anker på omfattende utmarksbeite (sterk bevegelsesfrihet/naturlig atferd), forskrift om
  hold av småfe, dyrevelferdsprogram for sau, god småfehelse. Forbehold: rovvilttap og lammedødelighet
  på utmark + mindre individtilsyn trekker `wq_health`/atferd ned.
- **Geit:** anker på «Friskere geiter»-saneringen (CAE/paratuberkulose/byllesjuke → svært god
  geitehelse), beite/utmarksbeite, DVP. Forbehold: tidlig kje-separasjon og avliving av bukkekje er
  kjente velferds-/etikkbekymringer som `wq_*` bare delvis fanger (resten hører til etikklaget, jf.
  hannkyllingdestruksjon/kalveuttak).

### 2. Utvidet kildedyr-vokabular

`WelfareSourceAnimal` utvides med `sau`, `lam` og `geit`. `sau` og `lam` deler sheep-rubrikken (samme
driftssystem; lam er ungdyr), men holdes som distinkte klassifiseringer fordi de er ulike INGREDIENSER
(lammekjøtt vs. fårekjøtt); `claim`-etiketten skiller dem for sporbarhet. `geit` bruker goat-rubrikken.

### 3. Velferdsbevis-byggere + dispatch i `@etisk-mat/impact`

`welfareEvidenceForSource` får grener for `sau`/`lam` (sheep-rubrikk) og `geit` (goat-rubrikk), som
bygger `wq_*`-`EvidenceItem` med kilde `src-animalia-kjottets-tilstand` og dyrespesifikk `sourceVersion`
(speiler `buildCattleWelfareEvidence`/`buildHenWelfareEvidence`).

## Konsekvenser

- En ingrediens som klassifiseres som sau, lam eller geit får nå en kildebelagt velferdsskår
  deterministisk fra den dyrespesifikke rubrikken – ikke «Ikke vurdert» og ikke en feil kuverdi.
- Tallene er fortsatt deterministiske (prinsipp 9); modellen tolker bare HVILKET dyr ingrediensen
  kommer fra (kildedyr-klassifiseringen, Del 2). Per i dag finnes ingen sau-/geit-ingredienser i
  korpuset, så rubrikkene er kapasitet som tas i bruk når slike ingredienser klassifiseres.
- Gris og slaktekylling er fortsatt utenfor vokabularet og forblir «Ikke vurdert» (ADR 0135) til egne
  rubrikker lages.
