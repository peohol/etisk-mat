# ADR 0089: Fjern tilgjengelighet som skåringsdimensjon

- Status: Akseptert
- Dato: 2026-06-16
- Relatert: ADR 0036 (samme mønster, fjerning av hedonisme), CLAUDE.md (skåringsdimensjoner),
  `packages/domain` (ScoreDimension), Supabase-migrasjon `20260616120000`

## Kontekst

Plattformen planla en beregnet «tilgjengelighetsskår» – hvor lett maten er å få tak i (sesong,
butikktilbud). Den fikk aldri en formel, kilder eller data, og var bare en placeholder i
dimensjonslistene. Repo-eier har besluttet å fjerne dimensjonen: vi har ikke data på
tilgjengelighet og forventer ikke å få tak i en åpen, lisensmessig trygg og norsk per-råvare-kilde.
En tom dimensjon som alltid viser «ikke vurdert» skaper mer støy enn nytte for brukerne.

## Beslutning

1. **`availability` fjernes fra `ScoreDimension`** i domenet (med etikett), fra UI-ets
   dimensjonslister (`DETAIL_DIMENSIONS`), forklaringer (`DIMENSION_EXPLAINERS`) og ikon-settet, og
   fra web-appens metode-/skårvisninger.
2. **DB-constraintene strammes inn** (`evidence_items.dimension`, `scores.dimension`) slik at
   databasen fortsetter å speile Zod-enumet.
3. Ingen erstatning: dimensjonen utgår. Sesong/tilgjengelighet kan revurderes som et eget
   faktatall senere hvis en god kilde dukker opp, men da som ny beslutning.

## Konsekvenser

- Plattformens beregnede dimensjoner er nå: helse, miljø, dyrevelferd, etikk og pris. Alle med
  kildekrav (pris vises som faktatall, ikke skår).
- Fjerningen er en brytende endring av datakontrakten, men ingen reelle data finnes (kun
  eksempeldata i kode, aldri importert), så ingen datamigrering trengs.

## Alternativer vurdert

- **Beholde dimensjonen som tom placeholder:** avvist – den viste alltid «ikke vurdert» og ga
  brukerne inntrykk av manglende kvalitet snarere enn et bevisst valg.
