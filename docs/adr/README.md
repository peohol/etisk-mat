# Architecture Decision Records (ADR)

Korte notater om viktige beslutninger: kontekst, beslutning og konsekvenser.

- [0001 – Monorepo og teknologivalg](0001-architecture.md)
- [0002 – Kildepolicy først (provenance før produkt)](0002-source-policy-first.md)
- [0003 – Provenance- og skåringsfelter i datamodellen](0003-provenance-fields.md)
- [0004 – Pipeline-provenance (agent-/prosess-sporbarhet)](0004-pipeline-provenance.md)
- [0005 – Repository-lag som håndhever validering før lagring](0005-repository-layer.md)
- [0006 – `stk` som visningsenhet og mengdekonsistens](0006-stk-unit-and-quantity-consistency.md)
- [0007 – Attributt-nivå provenance](0007-attribute-provenance.md)
- [0008 – Kilderegister før datainnhenting](0008-source-registry-before-ingestion.md)
- [0009 – ID-strategi](0009-id-strategy.md)
- [0010 – Kontrollert enhetsvokabular for EvidenceItem](0010-evidence-value-units.md)
- [0011 – Persistensdesign (Postgres/Supabase) før tilkobling](0011-persistence-design.md)
- [0012 – Første Supabase-integrasjon avgrenset til SourceRecord](0012-supabase-source-records.md)
- [0013 – Persistens for source_snapshots og evidence_items (8B-2A)](0013-supabase-snapshots-evidence.md)
- [0014 – Persistens for ingredients, ingredient_evidence og ingredient_aliases (8B-2B)](0014-supabase-ingredients.md)
- [0015 – Persistens for recipes og recipe_ingredients (8B-2C-i)](0015-supabase-recipes.md)
- [0016 – Persistens for pipeline-provenance (8B-2C-ii-a)](0016-supabase-provenance.md)
- [0017 – Score-persistens og midlertidig ScoreRecord (8B-2C-ii-b)](0017-supabase-scores.md)
- [0018 – Persistens for attribute_provenance (8B-2C-ii-c)](0018-supabase-attribute-provenance.md)
- [0019 – Valgfri provenanceRunId-kobling i produserte entiteter (8B-2C-ii-d)](0019-entity-provenance-run-id.md)
- [0020 – Harmonisert referanse-eksistenssjekk i repository-laget (9B-2B)](0020-reference-check-policy.md)
- [0021 – Semantikk for per-porsjon-helseskår (før implementasjon)](0021-per-serving-score-semantics.md)
- [0022 – Attributt-provenance for skåring og publisering (plan)](0022-attribute-provenance-for-scoring.md)
- [0023 – Matvaretabellen-pakke og admin-review av testimport](0023-matvaretabellen-package-and-admin-review.md)
- [0024 – Generell `source_import` ProvenanceRun-type](0024-source-import-provenance-run-type.md)
- [0025 – Integrasjonstest av Matvaretabellen-importen mot ephemeral Postgres](0025-supabase-import-integration-test.md)
- [0026 – Strukturert RecipeStep-modell for veiledet matlagingsmodus](0026-recipe-step-model.md)
- [0027 – Lagring av veiledede steg og kobling til oppskrift (fase 3, design)](0027-recipe-step-persistence.md)

Ny ADR: kopier formatet over, nummerér fortløpende, og sett status (Foreslått / Akseptert /
Erstattet).
