# Research-brief: datakilder vi trenger for å komme videre

> **Til deg som leser:** Dette dokumentet er ment å limes rett inn i et «deep research»-verktøy
> (f.eks. ChatGPT). Det beskriver nøyaktig hvilke data plattformen mangler, og **hvordan hver kilde
> skal brukes i praksis** i vår pipeline. Svaret vi ønsker er en **kildeliste per behov** med vurdering
> av lisens, tilgangsmåte, granularitet og egnethet.

---

## Kontekst (les dette først)

Vi bygger en norsk, **kildebelagt** oppskriftsplattform. Hver tallverdi vi viser er et `EvidenceItem`
med: en **dimensjon** (`EvidenceItem.dimension`, fra vokabularet `health`, `environment`, `welfare`,
`ethics`, `price`, `availability`), en **enhet** (`valueUnit`, f.eks. `kg_co2e`), et **grunnlag**
(`valueBasis`, f.eks. `per_kg`), en **confidence**, og en lenke til en godkjent **kilde**
(`SourceRecord`). Kilden vurderes separat for hva den er *tillatt brukt til*
(`SourceRecord.allowedForDimensions`, et eget vokabular: `nutrition`, `environment`, `animal_welfare`,
`price`, `recipe`, `scoring_methodology`). Merk skillet: f.eks. lagres næringsbevis som
`EvidenceItem.dimension = health`, mens kilden godkjennes for `nutrition`; velferdsbevis lagres som
`welfare`, mens kilden godkjennes for `animal_welfare`. Versjonerte formler kombinerer disse til
forklarbare skårer for **helse, miljø, dyrevelferd og etikk**, på ingrediens- og oppskriftsnivå.

**Ikke-forhandlelig:** ingen påstand uten kilde. Vi reproduserer kun **faktatall** (som ikke er
opphavsrettsbeskyttet) og oppgir alltid kilden. Vi cacher/mellomlagrer data (snapshot), så kilden må
tillate det.

**Arbeidsflyt for ingredienser (viktig for å forstå behovet):** Vi laster **ikke** inn alle tenkelige
ingredienser på forhånd. I stedet finner agenter oppskrifter, parser og kategoriserer ingrediensene,
sjekker om ingrediensen allerede finnes (også under andre navn/synonymer), og legger til **nye**
ingredienser fortløpende – og henter da inn data (Matvaretabellen m.fl.) for nettopp den ingrediensen.
Kildene bør derfor være **oppslagbare per matvare/ingrediens** (helst maskinlesbart: API/CSV/Excel/JSON).

### Hva vi ønsker tilbake per kilde
For hver foreslåtte kilde, oppgi: **navn, utgiver, URL, lisens** (og om den tillater
mellomlagring + gjengivelse av faktatall med kildehenvisning), **tilgangsmåte** (åpent API / nedlastbar
fil / paywall / kun PDF), **geografisk dekning** (Norge/Norden/EU/global), **granularitet** (per
matvare? per matgruppe? per produksjonssystem?), **enheter og årgang/versjon**, og en kort **vurdering
av egnethet + forbehold**. Prioritér **åpne, maskinlesbare, norske/nordiske** kilder; globale kilder er
akseptable som reserve, men marker at norsk kontekst må justeres separat. Ranger gjerne funnene.

### Generelle lisenskrav
- Må tillate **mellomlagring** (snapshot) og **gjengivelse av faktatall** med kildehenvisning.
- Åpne lisenser (CC BY, NLOD, offentlig sektor-data, fagfellevurderte artikler med åpne datasett) er
  sterkt foretrukket. Marker tydelig om en kilde er lukket/betalt.

### Hva vi allerede har godkjent (ikke let etter disse)
- **Helse/næring:** Matvaretabellen (Mattilsynet/Hdir/UiO) – godkjent for `nutrition`.
- **Miljø:** Poore & Nemecek (2018), Science – godkjent for `environment` (klima + areal i bruk; se
  under for indikatorer vi ennå **ikke** henter fra denne).
- **Dyrevelferd (fisk):** Veterinærinstituttets Fiskehelserapport – godkjent for `animal_welfare`.
- **Under vurdering:** Mattilsynets åpne data (venter på konkret endepunkt/lisens), SSB (pris).

---

## Behov 1 – Helse: tre delskårer mangler datagrunnlag

Helseskåren har fem delskårer; to er dekket (næringstetthet, uheldig belastning fra Matvaretabellen).
Vi trenger kilder til de tre andre. Hver verdi blir et `EvidenceItem` med `dimension = health`
(kilden godkjennes for `nutrition`) og en `[0,100]`-delskår **per matvare eller matgruppe**.

1. **Matrise og prosessering (vekt 15):** En klassifisering av **prosesseringsgrad** per matvare
   (f.eks. NOVA-gruppe 1–4) som vi kan avbilde til `[0,100]`. *Bruk:* hver ingrediens får en
   prosesserings-delskår. Ønsker: en åpen, helst norsk/europeisk liste som knytter matvarer til
   prosesseringsgrad (NOVA eller tilsvarende).
2. **Biotilgjengelighet og interaksjoner (vekt 10):** Faktorer for **opptak/biotilgjengelighet**
   (f.eks. jern/sink-opptak, fytat-innhold, hemmende/fremmende interaksjoner). *Bruk:* en
   biotilgjengelighets-delskår per ingrediens. Ønsker: fagfellevurderte oversikter/tabeller.
3. **Utfallsdata for matgruppen (vekt 20):** **Epidemiologiske utfallsdata** som knytter matgrupper
   til helseutfall (relativ risiko for hjerte-kar, diabetes type 2, kreft, total dødelighet).
   *Bruk:* en utfalls-delskår **per matgruppe** (ikke per enkeltmatvare). Ønsker: GBD 2019 dietary
   risk factors, store paraply-/metaanalyser, NNR 2023, WHO/Helsedirektoratet. Må kunne gjengis som
   tallfestede relative risikoer per matgruppe.

---

## Behov 2 – Miljø: fem delskårer mangler (eller bruker proxy)

Miljøskåren har sju delskårer; klima og areal er dekket av Poore & Nemecek. Vi trenger:

1. **Eutrofiering og forsuring (vekt 10):** **Sjekk om dette allerede ligger i Poore & Nemecek 2018**
   (datasettet har kolonner for forsuring `g SO2eq` og eutrofiering `g PO4eq` per funksjonell enhet).
   *Bruk:* hvis ja, trenger vi bare bekreftet kolonne/enhet for å hente det inn som
   `EvidenceItem` (`per_kg`). Hvis utilstrekkelig: foreslå supplerende LCA-kilde.
2. **Biodiversitet / habitat / avskoging (vekt 20):** Indikator for **biodiversitetstap eller
   avskogingsrisiko** per matvare. *Bruk:* en `[0,100]`-delskår per ingrediens. Ønsker: LC-IMPACT,
   artstaps-faktorer (PDF/species·yr), avskogings-fotavtrykk (f.eks. Pendrill et al.), IUCN-baserte
   datasett. Marker enhet og om det er per kg produkt.
3. **Vannbruk vektet for lokal knapphet (vekt 10):** Vi bruker i dag rått vannvolum som **proxy**.
   Vi trenger **knapphetsvektet** vannbruk. *Bruk:* `EvidenceItem` med vannbruk × knapphet per kg.
   Ønsker: **AWARE**-karakteriseringsfaktorer (WULCA) og vannfotavtrykk per matvare; sjekk også om
   Poore & Nemecek-vanntallene er stress-vektet.
4. **Pesticid- og økotoksisk belastning (vekt 10):** **Pesticidbruk / økotoksisitet** per kultur.
   *Bruk:* en `[0,100]`-delskår per ingrediens (særlig viktig for frukt/bær/grønt). Ønsker: USEtox
   økotoksisitetsfaktorer, pesticid-belastningsindikatorer, Mattilsynets pesticidrest-overvåking
   (norsk), Pesticide Load Indicator (DK).
5. **Norsk logistikk / sesong / kjølekjede (vekt 10):** **Transportavstander, sesong og
   kjølekjede-energi** for norsk marked. *Bruk:* et logistikk-tillegg per ingrediens. Ønsker:
   NIBIO, norske transport-utslippsfaktorer, importstatistikk (SSB), sesongkalendre.
6. **Norsk kontekstjustering av global LCA:** Kilder som lar oss justere globale P&N-snitt til
   **norske produksjonsforhold** (f.eks. NIBIO livsløpsdata for norsk landbruk/oppdrett).

---

## Behov 3 – Dyrevelferd: landdyr mangler helt; fisk trenger flere indikatorer

Velferdsskåren bruker fem Welfare Quality-delskårer (`wq_*` i `[0,100]`). Vi har en rubrikk for
**oppdrettsfisk** drevet av dødelighet; vi trenger mer.

1. **Flere fiskeindikatorer (for å stramme rubrikkens sjablonger):** **lakselus per fisk**,
   **vannkvalitet**, **avlusingsmetode** og **slaktemetode**. *Bruk:* mater `wq_environment`,
   `wq_slaughter` for oppdrettsfisk. Ønsker: BarentsWatch lakselus-data (åpent?), Mattilsynet,
   Veterinærinstituttet, Havforskningsinstituttet.
2. **Landdyr (storfe, melkeku, gris, fjørfe, egg) – mangler helt:** Indikatorer per **norsk
   produksjonssystem**: dødelighet, plass/areal, berikelse, transport, bedøving/slakt, sykdomsbyrde.
   *Bruk:* en artsspesifikk velferdsrubrikk → `wq_*`-delskårer per animalsk ingrediens. Ønsker:
   Animalia/KSL, Dyrevernalliansens rapporter, EFSA-velferdsuttalelser, Welfare Quality-protokoller,
   norsk husdyrstatistikk, Rådet for dyreetikk. Marker hvilke som er kvantitative nok til scoring.

---

## Behov 4 – Pris (egen dimensjon, ennå ikke formalisert)

Vi trenger **norske utsalgspriser per ingrediens** (NOK per kg / 100 g). *Bruk:* `EvidenceItem`
(`dimension: price`, `valueUnit: nok`, `per_kg`/`per_100g`) → pris per porsjon. Ønsker: SSB
detaljert matvarepris/konsumpris, eventuelle **åpne** dagligvare-pris-API-er (vurder lisens nøye).
Marker tydelig hva som er åpent vs. betalt.

---

## Behov 5 – Tilgjengelighet og sesong (egen dimensjon, ennå ikke designet)

**Sesong og tilgjengelighet** i norsk marked per råvare. *Bruk:* en tilgjengelighets-/sesongdimensjon
senere. Ønsker: norske sesongkalendre (Opplysningskontoret for frukt og grønt o.l.), tilgjengelighet
i dagligvare.

---

## Behov 6 – Oppskriftskilder og ingrediens-matching (for agent-arbeidsflyten)

1. **Oppskriftskilder:** Hvilke **norske oppskriftskilder** tillater at vi parser oppskrifter
   (ingredienser, mengder, steg) og gjengir/standardiserer dem? *Bruk:* agenter henter og
   standardiserer oppskrifter. **Lisens er det kritiske** – vi trenger kilder som eksplisitt tillater
   gjenbruk/bearbeiding, eller åpne/CC-lisensierte oppskriftssamlinger.
2. **Ingrediens-matching/-synonymer:** Ressurser for å matche **fritekst-ingrediensnavn → kanonisk
   matvare** (og koble til Matvaretabellen-id), inkl. **synonymer** og bøyninger på norsk. *Bruk:*
   når en agent møter en ingrediens, må den avgjøre om den finnes fra før (annet navn) eller er ny.
   Ønsker: norske matvare-synonymlister, matvareontologier (LanguaL/EuroFIR/FoodEx2), eller
   Matvaretabellens egne navn/alias.

---

## Oppsummert prioritering (gjerne fokuser her først)
1. **Miljø – eutrofiering/forsuring fra P&N** (sannsynligvis raskt: bekreft kolonne/enhet).
2. **Miljø – knapphetsvektet vann (AWARE)** og **biodiversitet/avskoging**.
3. **Helse – utfallsdata per matgruppe (GBD/metaanalyser)** og **prosesseringsklassifisering (NOVA)**.
4. **Dyrevelferd – landdyr-indikatorer (norsk produksjon)** og **fiskelus/vannkvalitet (BarentsWatch)**.
5. **Oppskriftskilder med tillatende lisens** + **norsk ingrediens-synonymressurs**.
