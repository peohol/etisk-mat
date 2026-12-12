# Visjon

## Formål

Etisk Mat skal gjøre det enklere å lage sunn, god og etisk mat. Plattformen samler
matoppskrifter, standardiserer dem til norsk bokmål og norske enheter, bygger en
ingrediensdatabase, og beregner forklarbare skårer for flere dimensjoner.

## Hva vi bygger mot

- **Standardiserte oppskrifter** på norsk bokmål, med tillatte visningsenheter `g`, `ml`, `ts`, `ss`.
- **En ingrediensdatabase** med kanoniske navn, aliaser og kildebelagte data.
- **Forklarbare skårer** for helse, miljø, dyrevelferd, etikk og pris.
  Smak/nytelse skåres ikke (ADR 0036): den dekkes av brukervurderinger fra ekte mennesker.
- **Sporbarhet:** hver opplysning og hver skår kan spores tilbake til en kilde.

## Verdier / prinsipper

1. Provenance før publisering – ingen kilde, ingen publisering.
2. Etterprøvbarhet – versjonerte formler og lagrede forklaringer.
3. Ærlighet om usikkerhet – alt har confidence, og eksempeldata merkes tydelig.
4. Ingen overdrivelser – ingen reelle helse-, miljø- eller etikkpåstander uten belegg.
5. Norsk først – brukerrettet tekst på bokmål, norske enheter.

## Avgrensning for første versjon

Første versjon er en grunnmur: datamodeller, struktur, en enkel brukerflate med
eksempeldata, og versjonerte placeholder-skårer. Vi kobler **ikke** til database, kjører
**ikke** agenter mot eksterne tjenester, og henter **ikke** inn ekte data ennå.

## Ikke-mål (nå)

- Ikke en komplett, vitenskapelig validert skåringsmodell.
- Ikke automatisk innhenting/standardisering av ekte oppskrifter.
- Ikke en kommersiell lansering.
<!-- kontrolltest -->
