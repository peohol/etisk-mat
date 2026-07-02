# ADR 0151: Velferdsrubrikker for kalkun og and

- Status: Akseptert
- Dato: 2026-07-02
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0038 (fiskerubrikk), ADR 0041 (verpehøne-rubrikk),
  ADR 0075 (melkeku-rubrikk + velferds-innhenting), ADR 0135 («Ikke vurdert» fremfor feil verdi),
  ADR 0136 (kildedyr-styrt dyrevelferd), ADR 0137 (sau/lam- og geit-rubrikker),
  ADR 0141 (gris/slaktekylling-rubrikker – mal for denne)

## Kontekst

Kildedyr-styrt dyrevelferd (ADR 0136) gjorde dyrevelferd til en egenskap ved KILDEDYRET: alle
produkter fra samme dyr deler samme velferdsskår, og `welfareEvidenceForSource(ingredientId,
sourceAnimal)` bygger bevisene deterministisk fra den dyrespesifikke rubrikken. ADR 0137 la til sau/lam
og geit; ADR 0141 la til gris og slaktekylling. Men `kalkun` og `and` manglet fortsatt rubrikk – så
kjøttprodukter fra kalkun (kalkunfilet, kalkunkjøttdeig) og and (andebryst, andelår) fikk INGEN
velferdsdata og forble «Ikke vurdert» (ADR 0135). Det ga et velferds-hull som ikke kunne fylles fra
«fyll hull»-flaten.

Animalia «Kjøttets tilstand» er allerede en GODKJENT velferdskilde (`src-animalia-kjottets-tilstand`)
som dekker fjørfe – så dette kan gjøres uten ny kildebeslutning. Som for de andre landdyr-rubrikkene
finnes ingen ren dødelighetsprosent å forankre `wq_health` på (fiskerubrikken er unntaket), så verdiene
forankres kvalitativt på verifiserbare norske velferdsfakta, avbildet til konservative sjablong-delskårer.

Repo-eier (lege) fikk lagt frem det kildebelagte grunnlaget og de foreslåtte, konservative delskårene
FØR forankring (2026-07-02) og godkjente begge rubrikkene (prinsipp 9 – tallene er hentet fra kilde, ikke
diktet opp).

## Beslutning

### 1. To nye velferdsrubrikker i `@etisk-mat/scoring`

- `welfare-rubric-turkey@0.1.0` (`mapTurkeyWelfareRubric`) for kalkun/slaktekalkun.
- `welfare-rubric-duck@0.1.0` (`mapDuckWelfareRubric`) for and/andekjøtt.

Begge speiler gris/slaktekylling-mønsteret (ADR 0141): kvalitativt forankret på norske velferdsfakta,
avbildet til de fem `wq_*`-delskårene, konservative sjablonger (ingen delskår over 70), lav confidence
(0,3), kalibreres i review uten å endre `welfare@1.0.0`. Se
`docs/scoring/welfare-rubric-turkey-duck-0.1.0.md`.

- **Kalkun:** anker på eget dyrevelferdsprogram for slaktekalkun (obligatorisk for >200 dyr siden 2017,
  forskrift om hold av høns og kalkun), daglig dødelighets-/tråputehelse-registrering, minst to
  veterinærbesøk/år og lavt antibiotikaforbruk. Forbehold som trekker ned: høyere dødelighet (~5 %) enn
  slaktekylling, hurtigvoksende og svært store fugler (beinhelse), høy dyretetthet innendørs, ingen
  utegang og gassbedøving ved slakt. Ligger som slaktekylling, men lavere på helse. Godkjente default-
  delskårer (med DVP): miljø 40, helse 50, atferd 35, slakt 45, fôr 55. En valgfri `dvpEnrolled` styrer
  program-bonusen.
- **And:** anker på generelt god norsk fjørfehelse/lavt antibiotikaforbruk. Ligger bevisst LAVEST av
  fjørferubrikkene fordi arten mangler eget regelverk: INGEN artsspesifikk forskrift og INGET
  dyrevelferdsprogram (kun generell dyrevelferdslov + produksjonsdyrforskrift), ingen krav om vann å
  svømme/bade i (en vannfugl nektes en fundamental naturlig atferd), ingen tetthetskrav, kort liv (slakt
  ~7 uker) og ingen utegang. Ingen DVP-bonus. Godkjente default-delskårer (uten badevann/utegang): miljø
  28, helse 40, atferd 22, slakt 45, fôr 52. En valgfri `waterAccess` løfter miljø/atferd der badevann/
  utegang er dokumentert.

### 2. Utvidet kildedyr-vokabular

`WelfareSourceAnimal` utvides med `kalkun` og `and`. `kalkun` bruker turkey-rubrikken; `and` bruker
duck-rubrikken.

### 3. Velferdsbevis-byggere + dispatch i `@etisk-mat/impact`

`welfareEvidenceForSource` får grener for `kalkun` (turkey-rubrikk) og `and` (duck-rubrikk), som bygger
`wq_*`-`EvidenceItem` med kilde `src-animalia-kjottets-tilstand` og dyrespesifikk `sourceVersion`
(speiler `buildPigWelfareEvidence`/`buildBroilerWelfareEvidence`).

### 4. DB-CHECK + admin-etiketter + klassifiserings-vokabular

`ingredient_welfare_sources.source_animal`-CHECK-en utvides med `'kalkun','and'` (ny migrasjon,
`20260702120000_ingredient_welfare_sources_turkey_duck.sql`, kjørt mot DEV). Admin-UI-et
`/admin/welfare-source` får etiketter («Kalkun», «And»), gap-fill-etikettene (`WELFARE_ANIMAL_LABELS`)
utvides tilsvarende, og det tillatte kildedyr-vokabularet i klassifiserings-prompten (bumpet til
`welfare-source-classification@0.3.0`) utvides slik at auto-innhentingen kan foreslå kalkun/and (og den
tidligere «usikker»-instruksen som eksemplifiserte kalkun/and som ikke-støttede dyr er fjernet).

## Konsekvenser

- Kjøttprodukter fra kalkun eller and som klassifiseres til riktig kildedyr får nå en kildebelagt
  velferdsskår deterministisk fra den dyrespesifikke rubrikken – ikke «Ikke vurdert». Velferds-hullet
  for disse kan dermed fylles fra «fyll hull»-flaten (ADR 0150).
- Tallene er fortsatt deterministiske (prinsipp 9); modellen tolker bare HVILKET dyr ingrediensen
  kommer fra (kildedyr-klassifiseringen). Verdiene er konservative og kalibreres i review.
- And ligger bevisst lavest av fjørferubrikkene fordi arten mangler eget regelverk og nektes vann –
  en ærlig, kildeforankret føre-var-plassering, ikke en vilkårlig lav verdi.
- Alle rubrikk-dekte fjørfe/landdyr i Norge (melkeku, verpehøne, sau/lam, geit, gris, slaktekylling,
  kalkun, and) + fisk har nå en rubrikk; øvrige dyr (f.eks. gås, vilt) forblir «Ikke vurdert» til egne
  rubrikker lages.
</content>
