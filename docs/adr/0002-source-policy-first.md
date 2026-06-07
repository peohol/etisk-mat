# ADR 0002: Kildepolicy først (provenance før produkt)

- Status: Akseptert
- Dato: 2026-06-06

## Kontekst

Plattformen skal vurdere mat langs sensitive dimensjoner (helse, miljø, dyrevelferd,
etikk). Feil eller ubelagte påstander kan være skadelige og undergrave tillit. Data skal
i stor grad produseres av KI-agenter, som kan finne på fakta hvis de ikke styres stramt.

## Beslutning

Vi innfører en streng kildepolicy fra første versjon (se
`docs/source-policy/initial-source-policy.md`):

- Ingenting publiseres uten `SourceMetadata` (provenance).
- Ingen fri crawling. Kun eksplisitt godkjente kilder.
- All agent-output valideres mot domeneskjema før lagring.
- Hver vurdering knyttes til `EvidenceItem` med kilde og bærer confidence.
- I v1 er all innhenting manuell/kuratert, og eksempeldata merkes tydelig.

Provenance og confidence er modellert som påkrevde felter i domenemodellen, slik at
policyen håndheves teknisk og ikke bare som retningslinje.

## Konsekvenser

- Tregere, men tryggere datafangst. Vi prioriterer etterprøvbarhet og tillit.
- Domenemodellen må bære provenance/confidence som førsteklasses felter (gjort i v1).
- Utvidelser (nye kilder, automatisk innhenting) krever ny ADR og policy-oppdatering.

## Alternativer vurdert

- **Crawle bredt og rydde senere:** forkastet – høy risiko for ubelagte påstander og
  rettighetsproblemer.
- **Provenance som valgfritt felt:** forkastet – da blir prinsippet lett å omgå.
