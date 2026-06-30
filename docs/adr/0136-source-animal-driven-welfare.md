# ADR 0136: Kildedyr-styrt dyrevelferd (samme dyr → samme velferd)

- Status: Akseptert (repo-eier 2026-06-30)
- Dato: 2026-06-30
- Merknad (nummerhistorikk): denne (#390) og #391 («Persistér oppskriftenes visningsfelter») tok begge
  0136 parallelt; under parallelle renummereringer endte begge kortvarig på 0137. Løst slik: #391 beholder
  **0137**, og denne tar tilbake **0136** (samme konvensjon som ADR 0133-fiksen).
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0075 (melkeku-rubrikk), ADR 0041 (verpehøne-rubrikk),
  ADR 0038 (fiskevelferd), ADR 0135 (uvurdert velferd ≠ lav etikk), ADR 0130/0131 (datalån),
  `docs/scoring/recipe-aggregation-1.0.0.md`

## Kontekst

Etter at ADR 0135 sørget for at en uvurdert dyrevelferd ikke gir kunstig lav etikk, pekte repo-eier på
den underliggende mangelen: «matfløte» (kumelkprodukt) hadde ingen velferdsdata, selv om vi vet at
**velferden er den samme som for melk** – det er de samme kyrne. Generelt: dyrevelferd er en egenskap
ved KILDEDYRET, ikke ved prosesseringen. Alle kumelkprodukter (melk, fløte, smør, ost, rømme, yoghurt …)
deler melkeku-velferden; eggeplomme/eggehvite deler verpehøne-velferden; kyllingkjøttdeig/-bryst deler
slaktekylling-velferden.

To viktige nyanser fra repo-eier:

1. **Kremfløte ≠ matfløte:** de er ulike produkter (fettinnhold/bruk) og kan ikke uten videre erstatte
   hverandre ernæringsmessig – men begge er kumelkprodukter, så de deler velferd.
2. **Ikke per kategori:** kategorien `meieri` kan være ku-, geite- ELLER sauemelk (brunost, halloumi).
   En blank kategori-regel ville feilattribuert kuverdier. Kildedyret må avgjøres PER INGREDIENS.

Dagens kode tildelte melkeku-velferd via en hardkodet id-liste (`melk`, `smør`, `gulost`, `kremfløte`).
Den var korrekt, men ikke uttrykt som et eksplisitt, utvidbart kildedyr-begrep – så en ny kumelk-
ingrediens (som matfløte) arvet ikke automatisk velferden.

## Beslutning

**Innfør en eksplisitt, deklarativ KILDEDYR-klassifisering per ingrediens som er den eneste sannhetskilden
for hvilken velferdsrubrikk en animalsk ingrediens får.**

- Domene: `WelfareSourceAnimal` (kontrollert vokabular for dyr vi har rubrikk for: `melkeku`,
  `verpehøne`, `oppdrettslaks`) + `IngredientWelfareSource` (ingrediens → kildedyr + begrunnelse) +
  `unionIngredientWelfareSources` («DB vinner, seed som fallback», som datalån).
- Impact: et seed-register `INGREDIENT_WELFARE_SOURCES` driver nå `pipelineWelfareEvidenceByIngredientId`
  (og `cattleWelfareEvidenceByIngredientId`) via `welfareEvidenceForSource(id, kildedyr)`, som velger den
  dyrespesifikke, KILDEBELAGTE rubrikken. Tallene er fortsatt deterministiske (prinsipp 9) – kildedyret
  velger bare rubrikk. Seedet speiler dagens utvalg, så atferden er uendret for eksisterende ingredienser.
- **Per ingrediens, ikke per kategori:** en ingrediens fra et dyr vi mangler rubrikk for (geit/sau), eller
  uten en entydig vurdering, klassifiseres bevisst IKKE – den forblir «Ikke vurdert» (ADR 0135), aldri en
  feil kuverdi. Ikke-norske meierivarer (parmesan) er fortsatt utelatt.

Klassifiseringen er det eneste «skjønnet»; det er en TEKST-vurdering (er X et kumelkprodukt?), egnet for
en agent å foreslå med admin-godkjenning (prinsipp 9). Mekanismen følger datalån-banen: kuratert
kode-seed nå (denne ADR-en), DB/admin-redigering og agent-forslag som senere slices.

## Konsekvenser

- Alle kumelkprodukter kan dele melkeku-velferden ved én kildedyr-oppføring; geite-/saueprodukter
  feilattribueres ikke. Atferd uendret for dagens korpus (ren refaktor + eksplisitt begrep).
- Grunnlaget er lagt for (a) agent-foreslått kildedyr per ingrediens (acquire-welfare), (b) DB/admin-
  redigerbart kildedyr-register, og (c) korreksjon av «matfløte» i #388 (klassifiser som melkeku).
- Nye kildedyr (slaktekylling, gris, geit, sau) legges til når en kildebelagt rubrikk finnes; inntil da
  forblir slike ingredienser «Ikke vurdert».

## Bevisst utsatt

DB-tabell + admin-UI for kildedyr (speil ADR 0131), agent-forslag av kildedyr i acquire-welfare, og
flere dyrerubrikker. Selve #388-korreksjonen (matfløte → melkeku) tas når den importen revideres.
