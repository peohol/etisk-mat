// Integrasjonstest: skriver den kontrollerte Matvaretabellen-testimporten gjennom de EKTE
// Supabase-repository-klassene mot en EPHEMERAL Postgres (samme type service-container som
// migrasjons-CI). Ingen live Supabase, ingen secrets, ingen API-kall mot Matvaretabellen.
//
// Kjøres KUN når DATABASE_URL er satt (egen CI-jobb `supabase-import`, se .github/workflows/ci.yml).
// I vanlig `pnpm test` (uten DB) hoppes hele suiten over, så enhetstestene forblir raske og stabile.
//
// Repositoryene er wiret med `pg`-backede stores (se src/testing/pgStores.ts) som kaller de SAMME
// RPC-funksjonene og tabellene som produksjon. Vi verifiserer dermed repository-klassene +
// RPC-SQL-en + skjemaet/constraints, ikke de tynne HTTP-adapterne (de er fake-enhetstestet).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  computeImportOutputHash,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
} from "@etisk-mat/matvaretabellen";
import {
  applyMigrations,
  countRows,
  createPgPool,
  truncateAll,
  type PgPool,
} from "../testing/postgres";
import { createPgRepositories } from "../testing/pgStores";
import { persistMatvaretabellenImport } from "./matvaretabellen";
import {
  createFixtureIdToUuidMapper,
  prepareMatvaretabellenTestImport,
  seedMatvaretabellenTestImport,
} from "./seedMatvaretabellenTestImport";

const DATABASE_URL = process.env.DATABASE_URL;

// Avledet fra importen, så korpus-vekst (datainnhentingsagenten, ADR 0073) ikke bryter testen.
const EXPECTED_INGREDIENTS = matvaretabellenImport.ingredients.length;
const EXPECTED_EVIDENCE = matvaretabellenImport.evidence.length; // nærings- + masse-bevis
// Kun nærings-bevis lenkes via ingredient.evidenceIds (masse-bevis holdes utenfor) – join-tabellen.
const EXPECTED_INGREDIENT_EVIDENCE = matvaretabellenImport.ingredients.reduce(
  (sum, ingredient) => sum + ingredient.evidenceIds.length,
  0,
);
const EXPECTED_ATTRIBUTE_PROVENANCE = matvaretabellenImport.attributeProvenance.length;
const EXPECTED_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length;

// Skrivetestene gjør EKTE Postgres-round-trips for hele korpuset; idempotens-testen skriver det to
// ganger. Når korpuset vokser (ADR 0073) nærmer dette seg standardgrensen på 5 s på trege CI-løpere –
// gi disse integrasjonstestene rikelig margin (migrasjonene har allerede 60 s) uten å la en ekte hang
// kjøre i det uendelige.
const PG_WRITE_TIMEOUT_MS = 30_000;

describe.skipIf(!DATABASE_URL)(
  "Matvaretabellen-testimport mot ephemeral Postgres (Supabase-repositoryer)",
  () => {
    let pool: PgPool;
    // Deterministisk fixture-id → UUID-mapper, delt på tvers av kjøringer (stabil for idempotens).
    const mapId = createFixtureIdToUuidMapper();

    beforeAll(async () => {
      pool = createPgPool(DATABASE_URL as string);
      await applyMigrations(pool);
    }, 60_000);

    afterAll(async () => {
      await pool.end();
    });

    beforeEach(async () => {
      await truncateAll(pool);
    });

    it(
      "skriver hele importen gjennom repositoryene og leser den tilbake",
      async () => {
        const repos = createPgRepositories(pool);
        const { prepared, persist } = await seedMatvaretabellenTestImport(repos, { mapId });

        expect(persist.errors).toEqual([]);
        expect(persist.wrote).toBe(true);
        expect(persist.provenanceRunId).toBe(prepared.runId);

        // Faktisk lagring: direkte radtelling.
        expect(await countRows(pool, "provenance_runs")).toBe(1);
        expect(await countRows(pool, "ingredients")).toBe(EXPECTED_INGREDIENTS);
        expect(await countRows(pool, "evidence_items")).toBe(EXPECTED_EVIDENCE);
        expect(await countRows(pool, "attribute_provenance")).toBe(EXPECTED_ATTRIBUTE_PROVENANCE);
        expect(await countRows(pool, "ingredient_evidence")).toBe(EXPECTED_INGREDIENT_EVIDENCE);
        expect(await countRows(pool, "attribute_provenance_evidence")).toBe(
          EXPECTED_ATTRIBUTE_PROVENANCE,
        );
        // AttributeProvenance i testimporten har kun evidenceIds (ingen sourceIds).
        expect(await countRows(pool, "attribute_provenance_sources")).toBe(0);
        expect(await countRows(pool, "source_snapshots")).toBe(EXPECTED_SNAPSHOTS);
        expect(await countRows(pool, "source_records")).toBe(1);

        // Les tilbake gjennom repositoryene (full round-trip + revalidering mot domeneskjemaet).
        const ingredients = await repos.ingredients.list();
        expect(ingredients).toHaveLength(EXPECTED_INGREDIENTS);
        for (const ingredient of ingredients) {
          expect(ingredient.status).toBe("needs_review");
          expect(ingredient.isExampleData).toBe(false);
          expect(ingredient.provenanceRunId).toBe(prepared.runId);
        }
        expect(ingredients.some((ingredient) => ingredient.status === "published")).toBe(false);

        const evidence = await repos.evidence.list();
        expect(evidence).toHaveLength(EXPECTED_EVIDENCE);
        for (const item of evidence) {
          expect(item.source.sourceRecordId).toBe(prepared.expectedSourceRecordId);
          expect(item.provenanceRunId).toBe(prepared.runId);
        }

        const attributeProvenance = await repos.attributeProvenance.list();
        expect(attributeProvenance).toHaveLength(EXPECTED_ATTRIBUTE_PROVENANCE);
        for (const attribute of attributeProvenance) {
          expect(attribute.provenanceRunId).toBe(prepared.runId);
        }

        const run = await repos.provenanceRuns.getById(prepared.runId);
        expect(run.runType).toBe("source_import");
        expect(run.status).toBe("succeeded");
        // Deterministisk outputHash (identiteten til HVA som ble importert, uavhengig av lagrings-id-er).
        expect(run.outputHash).toBe(computeImportOutputHash());
      },
      PG_WRITE_TIMEOUT_MS,
    );

    it(
      "er idempotent: andre kjøring oppdaterer i stedet for å duplisere",
      async () => {
        const repos = createPgRepositories(pool);
        await seedMatvaretabellenTestImport(repos, { mapId });
        const second = await seedMatvaretabellenTestImport(repos, { mapId });

        expect(second.persist.errors).toEqual([]);
        expect(second.persist.wrote).toBe(true);
        for (const phase of second.persist.phases) {
          expect(phase.created).toBe(0);
          expect(phase.updated).toBe(phase.total);
        }

        // Radtall uendret etter andre kjøring.
        expect(await countRows(pool, "provenance_runs")).toBe(1);
        expect(await countRows(pool, "ingredients")).toBe(EXPECTED_INGREDIENTS);
        expect(await countRows(pool, "evidence_items")).toBe(EXPECTED_EVIDENCE);
        expect(await countRows(pool, "attribute_provenance")).toBe(EXPECTED_ATTRIBUTE_PROVENANCE);
        expect(await countRows(pool, "ingredient_evidence")).toBe(EXPECTED_INGREDIENT_EVIDENCE);
      },
      PG_WRITE_TIMEOUT_MS,
    );

    it("stopper før skriving når SourceRecord mangler (ingen delvis skriving)", async () => {
      const repos = createPgRepositories(pool);
      // Forbered importen, men seed BEVISST ikke kilde-record/snapshots.
      const prepared = prepareMatvaretabellenTestImport({ mapId });
      const persist = await persistMatvaretabellenImport(prepared.importData, repos, {
        provenanceRun: prepared.provenanceRun,
        expectedSourceRecordId: prepared.expectedSourceRecordId,
      });

      expect(persist.wrote).toBe(false);
      expect(persist.errors.some((error) => error.includes(prepared.expectedSourceRecordId))).toBe(
        true,
      );

      // Ingenting skrevet – referansesjekken stoppet importen før skrivefasen.
      expect(await countRows(pool, "provenance_runs")).toBe(0);
      expect(await countRows(pool, "evidence_items")).toBe(0);
      expect(await countRows(pool, "ingredients")).toBe(0);
      expect(await countRows(pool, "attribute_provenance")).toBe(0);
    });
  },
);
