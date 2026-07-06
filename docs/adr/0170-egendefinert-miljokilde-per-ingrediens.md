# ADR 0170 – Egendefinert miljøkilde per ingrediens (manuell overstyring av standard miljødata)

- **Status:** vedtatt
- **Dato:** 2026-07-06
- **Beslutningstaker:** Claude (autonomt, etter repo-eier-bestilling: «for fremtidige ingredienser som ikke
  er adekvat dekket av P&N, kan det jo være nyttig å ha mulighet til å legge inn egendefinerte kilder i
  enkelttilfeller versus å ikke skåre i det hele tatt.»)

## Kontekst

Miljøskåren (`environment@1.1.0`) beregnes fra kildebelagte per-kg-bevis. Standardgrunnlaget er Poore &
Nemecek 2018 (ADR 0074): innhentingen mapper en ingrediens til den nærmeste P&N-produktkategorien. For
mange råvarer finnes det ingen god P&N-kategori – enten mangler mappingen helt (dokumenterte hull, ADR
0091), eller så er nærmeste kategori en dårlig stedfortreder (f.eks. «Other Pulses» for mungbønnespirer:
spirer er ikke tørkede belgvekster). I dag betyr det at ingrediensen får «ikke vurdert» på miljø, selv om
repo-eier sitter på en vitenskapelig kilde med reelle tall for nettopp den råvaren.

Nøkkelspenning mot prinsipp 9 (deterministiske tall fra kode, aldri fra en språkmodell): et tall en
**agent** leser ut av en vilkårlig artikkel er forbudt. Men et tall et **menneske** leser av en navngitt
kilde og skriver inn, er et sporbart faktum på lik linje med de kuraterte datasettene – nøyaktig samme
kategori som `enter_data` (ADR 0113) og den deterministiske Kassalapp-pris-innhentingen. Det systemet
forbyr, er at modellen finner på tallet; ikke at en kildebelagt verdi legges inn.

## Beslutning

Innfør **egendefinerte miljøkilder per ingrediens**: admin kan, direkte i miljø-kortet på ingrediens-
siden, legge inn miljøtall for hånd fra en oppgitt kilde. Tallene materialiseres som `EvidenceItem`-er i
`ingredient_admin_evidence` (samme live-lag som «fyll hull»-godkjenninger, ADR 0147) og skåres av
`environmentScoreV1` – helt uten deploy.

Konkret:

- **Indikatorer:** de seks `environmentScoreV1` faktisk leser per kg – klima (`kg_co2e`), areal
  (`m2_land`), vann (`l_water`), forsuring (`g_so2e`), overgjødsling (`g_po4e`) og økotoksisitet
  (`ctue_ecotox`). Alle valgfrie; admin fyller det kilden har. Delvis dekning gir en delvis skår (samme
  re-normalisering og forbehold som ellers).
- **Kilde:** admin oppgir en tittel/referanse og valgfri lenke. Bevisene bygges deterministisk av
  `buildManualEnvironmentEvidence` med `sourceType: "scientific_publication"`, `reliabilityTier: "medium"`
  og `confidence: 0.55` (lavere enn de kuraterte datasettenes 0,8 – enkeltkilde, manuelt avlest). Aldri
  `isExampleData`.
- **Overstyring:** en egendefinert kilde kjennetegnes ved at `SourceMetadata` mangler `sourceRecordId`
  (den er ikke et kuratert datasett). Når slike bevis finnes for en ingrediens, skårer
  `impactScoresFromEvidence` **kun** på dem – de overstyrer standard P&N/kurert data for ingrediensen. Det
  unngår «det mest konservative anslaget vinner»-fellen der en dårlig P&N-proxy ellers kunne skjult admins
  bevisst valgte kilde. For en ingrediens uten standard-data er den egendefinerte kilden uansett den
  eneste, så resultatet er det samme: en skår i stedet for «ikke vurdert».
- **Én kilde per ingrediens:** lagring bruker `replaceFor(ingredientId, "environment", …)` – en ny
  egendefinert kilde (eller en godkjent «fyll hull»-verdi) erstatter hele det forrige admin-miljø-settet.
  «Fjern» tilbakestiller til standard/«ikke vurdert».

## Konsekvenser

- Ingredienser P&N ikke dekker godt kan nå få en kildebelagt, sporbar miljøskår, med admins kilde vist som
  kildemerke på skåren.
- Prinsipp 9 er bevart: tallet skrives av et menneske fra en navngitt kilde, aldri av en språkmodell.
  Prinsipp 1 (provenance) er bevart: hvert bevis bærer `SourceMetadata` med tittel/lenke.
- Kilden er ikke (ennå) en formell `SourceRecord` i kilderegisteret – den lagres som snapshot-metadata på
  beviset. Å løfte egendefinerte miljøkilder inn i kilderegisteret med full lisens-/bruksvurdering er en
  naturlig oppfølging.
- Overstyrings-regelen er ren og sentralisert (`impactScoresFromEvidence`), så både katalog- og live-
  ingredienssiden får samme oppførsel. Live-stien union-er inn admin-bevisene (ADR 0147-oppfølging, samme
  PR-serie), så en egendefinert kilde teller også for admin-opprettede ingredienser.
