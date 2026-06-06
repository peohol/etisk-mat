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

## Innhenting i v1

- All ingestion er manuell/kuratert. Ingen automatiske jobber kjøres mot eksterne tjenester.
- Eksempeldata i appen bruker `manual_entry` og er merket som ikke-publiserte data.

## Agentregler

- Agenter får en eksplisitt liste over godkjente kilder og skal kun bruke disse.
- Hver påstand knyttes til en `EvidenceItem` med kilde og confidence.
- Agenter skal ikke finne på kilder eller fakta. Mangler kilde, skal påstanden utelates.

## Endring av policyen

Utvidelser (f.eks. å tillate en ny kilde eller automatisk innhenting) krever en ADR i
`docs/adr/` og oppdatering av denne filen.
