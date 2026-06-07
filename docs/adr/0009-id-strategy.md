# ADR 0009: ID-strategi

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Før database/Supabase trenger vi en eksplisitt ID-strategi. Ekte, lagrede data bør
ha globalt unike, ugjettbare ID-er (UUID), mens eksempel-/fixturedata er mer lesbart
og vedlikeholdbart med slug-lignende ID-er (f.eks. `ing-rapsolje`). Vi vil ikke bryte
eksisterende fixturedata.

## Beslutning

- `Id` beholdes som en **bred** type (`z.string().min(1)`) for bakoverkompatibilitet.
  Den brukes fortsatt i alle domeneskjemaer og godtar både UUID-er og lesbare id-er.
- `Uuid` (`z.string().uuid()`) innføres som streng produksjons-ID, med alias
  `ProductionId`. Bruk denne der kun ekte UUID skal godtas.
- `FIXTURE_ID_PATTERN` dokumenterer formatet for lesbare id-er, og hjelpefunksjonene
  `isUuid()` / `isFixtureId()` skiller dem.

### Når er hva tillatt?

- **Produksjon:** ekte, lagrede entiteter skal ha UUID. Persistenslaget (senere) bør
  generere og kreve `Uuid`.
- **Fixtures/seed/test:** lesbare id-er etter `FIXTURE_ID_PATTERN` er tillatt og
  foretrukket for lesbarhet.

## Konsekvenser

- Eksisterende fixtures fungerer uendret (de bruker lesbare id-er).
- Innstramming kan skje gradvis: persistenslaget kan validere `Uuid` på vei inn uten
  å endre domeneskjemaene.
- Skillet er eksplisitt og testbart (`isUuid`/`isFixtureId`).

## Alternativer vurdert

- **Stram inn `Id` til UUID nå:** forkastet – ville brutt all fixturedata.
- **Bytt `Id` til en `EntityId` med refine (UUID eller fixture-mønster) overalt:**
  vurdert, men utsatt – `Id` holdes bevisst bred i denne omgangen; innstramming kan
  gjøres i persistenslaget eller en senere ADR.
