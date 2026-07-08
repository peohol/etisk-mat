# ADR 0169: Rødløk som egen ingrediens som deler løks data på tvers av dimensjoner

- Status: Akseptert
- Dato: 2026-07-06
- Relaterte: `data/pipeline/ingredients/ing-rodlok.json`,
  `packages/matvaretabellen/src/ingredientDataBorrows.ts` (datalån, ADR 0130/0131),
  `packages/impact/src/index.ts` (miljøregistrene, ADR 0069/0074/0107),
  `packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json` (pris).
  Bygger på ADR 0115 (borrow_data), 0118 (usikker-match-deteksjon). CLAUDE.md-prinsipp 1 (provenance),
  8 (aggregering fra underliggende data) og 9 (deterministiske tall).

## Kontekst

«Gresk salat» hadde ingredienslinjen **rødløk**, som kanoniseringen matchet til den eksisterende
Matvaretabellen-ingrediensen **Løk** (`ing-mvt-lok`) med bare 75 % sikkerhet. Terskelen for et rødt
kort er 80 % (ADR 0118), så matchen ga et blokkerende `uncertain_ingredient_match` som stoppet
publisering. Å «velge løk» på nytt hjalp ikke: kortet gjenoppsto ved hver kjøring fordi
kanoniseringens sikkerhetstall (0,75) aldri ble regnet på nytt, og publiseringsgaten leser status fra
selve issue-artefaktet (ADR 0148), ikke fra admins lagrede beslutning.

Repo-eier besluttet at rødløk skal bli en **egen kanonisk ingrediens** som **låner alle data fra løk**
til vi eventuelt har egne kilder – rødløk er ernærings- og miljømessig samme tempererte løkkultur.

## Beslutning

Rødløk (`ing-rodlok`, kategori `grønnsak`) opprettes som eget pipeline-utkast og henter løks data
**per dimensjon fra de samme kildene løk selv bruker** – ikke gjennom én mekanisme, fordi de fire
dimensjonene materialiseres ulikt:

1. **Næring + tetthet** lånes via det deklarative datalånet (ADR 0130): en `IngredientDataBorrow`
   `{ ingredientId: "ing-rodlok", nutritionFromId: "ing-mvt-lok", densityFromId: "ing-mvt-lok" }`.
   De lånte næringsbevisene bærer løks kilde (Matvaretabellen) men får lavere confidence og «lånt»-
   merking (ADR 0115). Tettheten (0,55 g/ml) overføres fra løk.
2. **Standardvekt per stk (160 g)** kan IKKE lånes – datalånet dekker bare næring/tetthet. Løks
   `gramPerPiece = 160` kommer fra Matvaretabellens «1 stk = 160 g»-porsjon (06.042). Verdien føres
   derfor eksplisitt på rødløk-utkastet, med kilde til samme rad. Uten den ville «0,5 stk»-linjen vært
   masse-uløst (0-vekt) og retten skåret lavere enn med løk.
3. **Miljø** (klima/areal/vann/forsuring/eutrofiering + økotoksisitet + biodiversitet) er id-nøklede
   registre i `@etisk-mat/impact`. Rødløk registreres med løks kilder: samme Poore-Nemecek-produkt
   «Onions & Leeks», samme AGRIBALYSE-økotoks-rad («Oignon, cru», 5,57 CTUe/kg) og samme
   biodiversitetsrisiko (low). Pipeline-miljøkartet var portet til `ing-mvt-*`; en eksplisitt
   allowlist `PIPELINE_NON_MVT_ENV_IDS` slipper `ing-rodlok` gjennom (ellers ville linjen fått et
   falskt «mangler miljødata»).
4. **Pris** hentes fra samme Kassalapp-rad som løk («Løk Gul pr Kg First price»), klonet med rødløks id.

Oppskriftslinjen re-nøkles til `ing-rodlok`, og kandidaten kjøres gjennom bevis → skåring → review på
nytt. Det usikre kortet forsvinner (rødløk er nå en trygg, egen kanonisering), og retten publiseres.

**Sideeffekt av publiseringen (miljødekning for de andre ingrediensene):** fremtidsvakten
`environment-coverage.test.ts` (ADR 0107) krever at hver brukt korpus-ingrediens i en PUBLISERT oppskrift
har reell miljødekning. «Gresk salat» var aldri publisert før (holdt tilbake av det røde kortet), så tre
av de andre ingrediensene manglet miljødata: **vannmelon** (mappet til P&N «Other Fruit»), **balsamicoeddik**
(AGRIBALYSE-eddikproxy «Vinaigre de cidre», samme som eplesidereddik) og **havsalt** (lagt til de
dokumenterte miljø-hullene sammen med salt/pepper/krydder – salt har ingen forsvarlig produksjonskilde).
Alle tre bruker plattformens eksisterende, kildebelagte mekanismer (P&N/AGRIBALYSE/dokumentert hull), ikke
oppdiktede tall. En slug↔id-kobling for oppskriften ble også lagt til `RECIPE_FIXTURE_ID_OVERRIDES`.

## Resultat: rødløk skårer likt som løk

Samme oppskrift skårer identisk på VERDI med rødløk som med løk – helse 51,7, miljø 34,3, etikk 42,1 –
fordi massen løses likt (stk → 80 g) og tallene er de samme. Eneste forskjell er at **helse-/etikk-
sikkerheten er marginalt lavere** (helse 0,78 mot 0,84), fordi næringen er *lånt*, ikke målt. Det er
den ærlige, tilsiktede kostnaden ved lån (ADR 0115): verdiene stemmer, men usikkerheten ved analogien
føres eksplisitt. Miljøet er byte-identisk (også sikkerhet), siden miljøkildene er de samme.

## Konsekvenser og presedens

- **Første ikke-`ing-mvt-`-ingrediens med miljøbevis i pipelinen.** Nye slike ingredienser legges til i
  `PIPELINE_NON_MVT_ENV_IDS` sammen med rader i P&N-/økotoks-/bio-registrene. Porten forblir smal
  (eksempel-ids skal fortsatt filtreres bort fra pipelinen).
- **Datalån dekker fortsatt bare næring + tetthet.** Miljø/pris/velferd må registreres per dimensjon i
  sine id-nøklede kilder; standardvekt (`gramPerPiece`) må føres på låntaker-utkastet (kildebelagt til
  utlånerens Matvaretabellen-rad). Dette er mønsteret for framtidige løksorter (sjalottløk, vårløk) og
  liknende kultivarer.
- **Latent svakhet notert (ikke løst her):** `choose_match` oppdaterer ikke kanoniseringsartefaktet, så
  et usikkert kort kan ellers gjenoppstå ved re-kjøring selv etter at admin har valgt en match. For
  rødløk omgås dette ved at linjen kanoniseres som en egen ingrediens (`create_new`), som er unntatt
  usikker-match-deteksjonen. En generell fiks (la et menneskelig valg overstyre maskinens sikkerhet)
  hører hjemme i et eget arbeid.
