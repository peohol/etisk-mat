# Architecture Decision Records (ADR)

Korte notater om viktige beslutninger: kontekst, beslutning og konsekvenser. Mappen sortert på
filnavn er oversikten (eldste først).

## Ny ADR

Kjør fra roten av repoet:

```sh
pnpm adr:ny "Kort tittel på beslutningen"
```

Kommandoen lager `docs/adr/ÅÅÅÅMMDD-xxxx-tittel.md` med en ferdig mal. ID-en er dato (Oslo-tid) +
fire tilfeldige tegn, for eksempel `20261211-x4av`, og henvises til som «ADR 20261211-x4av». Fyll ut
kontekst, beslutning og konsekvenser, og sett status (Foreslått / Akseptert / Erstattet).

Ikke velg nummer selv: parallelle tråder tok tidligere samme «neste nummer» og fikk dubletter
([ADR 20261211-x4av](20261211-x4av-konfliktfrie-id-er-for-nye-adr-er.md)). CI avviser nye
fortløpende nummer, dubletter, ugyldige filnavn og henvisninger til ADR-ID-er som ikke finnes.

## Gamle ADR-er (0001–0193)

Fortløpende nummer til og med 0193 beholdes uendret, så gamle henvisninger virker. Disse nummerne
ble brukt to ganger før ordningen ble endret – sjekk tema for å finne riktig fil:

- 0082: [0082-density-dimension-and-fao-infoods-source.md](0082-density-dimension-and-fao-infoods-source.md), [0082-recipe-review-decisions-in-supabase.md](0082-recipe-review-decisions-in-supabase.md)
- 0086: [0086-recipe-crawler-and-orchestrator.md](0086-recipe-crawler-and-orchestrator.md), [0086-shopping-list.md](0086-shopping-list.md)
- 0089: [0089-fullstendighets-gate-parkering.md](0089-fullstendighets-gate-parkering.md), [0089-remove-availability-dimension.md](0089-remove-availability-dimension.md)
- 0101: [0101-deterministic-numbers-and-quantity-cross-check.md](0101-deterministic-numbers-and-quantity-cross-check.md), [0101-health-1-2-1-kalibrering.md](0101-health-1-2-1-kalibrering.md)
- 0102: [0102-generalisert-review-modell.md](0102-generalisert-review-modell.md), [0102-reference-intake-percent-display.md](0102-reference-intake-percent-display.md)
- 0136: [0136-persist-recipe-display-fields.md](0136-persist-recipe-display-fields.md), [0136-source-animal-driven-welfare.md](0136-source-animal-driven-welfare.md)
- 0139: [0139-value-unit-check-migrations-not-valid.md](0139-value-unit-check-migrations-not-valid.md), [0139-water-not-priced-from-kassalapp.md](0139-water-not-priced-from-kassalapp.md)
- 0141: [0141-live-db-read-published-recipes.md](0141-live-db-read-published-recipes.md), [0141-pig-broiler-welfare-rubrics.md](0141-pig-broiler-welfare-rubrics.md)
- 0149: [0149-live-admin-evidence-og-intuitiv-gap-fill-godkjenning.md](0149-live-admin-evidence-og-intuitiv-gap-fill-godkjenning.md), [0149-resolution-effect-preview.md](0149-resolution-effect-preview.md)
- 0150: [0150-entitetsbilder-storage-og-ki-generering.md](0150-entitetsbilder-storage-og-ki-generering.md), [0150-gap-fill-welfare-and-nutrition-approval.md](0150-gap-fill-welfare-and-nutrition-approval.md)
- 0166: [0166-hele-siden-stengt-for-ikke-admin.md](0166-hele-siden-stengt-for-ikke-admin.md), [0166-ingrediens-visningsnavn-og-kategori-overlegg.md](0166-ingrediens-visningsnavn-og-kategori-overlegg.md)
