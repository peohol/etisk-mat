# Kildepolicy (første versjon)

Denne policyen styrer hvor data kan komme fra, og hvordan provenance registreres.
Den er bevisst streng i v1.

## Grunnregler

1. **Ingen publisering uten kilde.** Hver oppskrift, ingrediensopplysning og skår skal kunne
   spores til en `SourceMetadata`.
2. **Ingen fri crawling.** Det er ikke tillatt å hente data fra tilfeldige nettsider i v1.
3. **Bare godkjente kilder.** Data hentes kun fra eksplisitt godkjente kilder (se under).
4. **Respekter rettigheter.** Lisens og bruksvilkår skal registreres og respekteres.
5. **Confidence.** Hver opplysning bærer et usikkerhetstall basert på kildekvalitet og dekning.

## Tillatte kildetyper (`SourceType`)

- `scientific_publication` – fagfellevurderte publikasjoner.
- `database` – etablerte, siterbare databaser (f.eks. nærings- eller miljødatabaser).
- `official_guideline` – offentlige retningslinjer/myndighetskilder.
- `manufacturer` – produsent-/varedeklarasjoner (med forbehold).
- `manual_entry` – manuell, kuratert oppføring (f.eks. eksempeldata). Skal merkes tydelig.
- `other` – kun unntaksvis, med begrunnelse i `notes`.

## Hva som registreres (`SourceMetadata`)

Påkrevd: `id`, `sourceType`, `title`, `retrievedAt`.
Anbefalt der relevant: `url`, `publisher`, `authors`, `publishedAt`, `license`, `notes`.

## Kilderegister (`SourceRecord`)

Før reell datainnhenting skal kilder registreres som `SourceRecord`. Andre entiteter
refererer til registeret via `SourceMetadata.sourceRecordId`, mens `SourceMetadata`
fortsatt bærer snapshot-spesifikke felter (`retrievedAt`, `snapshotHash`, `sourceVersion`).

En `SourceRecord` bærer blant annet `approvalStatus`, `allowedUse`, `allowedForDimensions`,
`reliabilityTier`, `retrievalMethodsAllowed` og `updateCadence`.

### Vurderingsstatus (`approvalStatus`)

- `candidate` – identifisert, men lisens/bruksrett er ikke vurdert. **Skal ikke brukes.**
- `approved` – lisens og tillatt bruk er vurdert og godkjent. Kun disse kan brukes til reell
  data. Krever lisens, konkret `allowedUse` (ikke `unknown`) og minst én tillatt dimensjon.
- `restricted` – kan brukes, men med begrensninger beskrevet i `notes`/`allowedUse`.
- `rejected` – vurdert og forkastet (f.eks. opphavsrett eller kvalitet).

Det er en teknisk invariant i domeneskjemaet at en kilde ikke kan settes til `approved` uten
lisens, konkret `allowedUse` og minst én tillatt dimensjon.

## Kandidatkilder (status: candidate – IKKE godkjent)

Listen under er en **foreløpig, manuell** oversikt for vurdering. Ingenting her er godkjent,
integrert eller hentet inn. Lisens og bruksrett er **ikke** vurdert, og ingen crawling skjer.
Hver kilde må gjennom `SourceRecord`-vurdering før eventuell bruk.

| Kilde | Dimensjon | Foreslått status | Merknad (lisens ikke vurdert) |
| --- | --- | --- | --- |
| Matvaretabellen (Mattilsynet/Helsedirektoratet/UiO) | nutrition | candidate | Offisiell norsk matvaredatabase |
| Helsedirektoratets kostråd | scoring_methodology | candidate | Offisielle norske kostholdsråd |
| SSB – konsumprisindeks for matvarer | price | candidate | Aggregerte prisindekser, ikke butikkpriser |
| Dagligvarekjeders prisdata | price | restricted | Krever eksplisitt avtale/tillatelse |
| Fagfellevurderte LCA-studier for matvarer | environment | candidate | Klimatall (kg CO2e), vann-/arealbruk |
| CONCITO – Den Store Klimadatabase (DK) | environment | candidate | Dansk; relevans og lisens må vurderes |
| Mattilsynet (regelverk/tilsyn) | animal_welfare | candidate | Offentlig myndighetskilde |
| Dyrevelferdsmerking/sertifiseringsordninger | animal_welfare | candidate | Vilkår per ordning |
| Oppskriftsnettsteder, kokebøker, matblogger | recipe | restricted | Opphavsrettsbeskyttet; krever manuell lisensvurdering |

`reliabilityTier` (high/medium/low/unknown) settes per kilde ved vurdering og inngår i confidence.

## Innhenting i v1

- All ingestion er manuell/kuratert. Ingen automatiske jobber kjøres mot eksterne tjenester.
- Eksempeldata i appen bruker `manual_entry`, merkes med `isExampleData` og holdes utenfor
  status `published`.

## Agentregler

- Agenter skal kun bruke kilder registrert som `SourceRecord` med `approvalStatus = approved`.
- Hver påstand knyttes til en `EvidenceItem` med kilde og confidence.
- Agenter skal ikke finne på kilder eller fakta. Mangler kilde, skal påstanden utelates.

## Endring av policyen

Utvidelser (f.eks. å tillate en ny kilde eller automatisk innhenting) krever en ADR i
`docs/adr/` og oppdatering av denne filen.
