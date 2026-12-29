import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  type SourceRecord,
} from "@etisk-mat/domain";
import { formatIssues, validate } from "@etisk-mat/validation";
import type { z } from "zod";
import type { Repository } from "../types";

/**
 * Persistens-orchestrator for den kontrollerte Matvaretabellen-testimporten.
 *
 * Skriver de ferdig mappede domeneobjektene (Ingredient/EvidenceItem/AttributeProvenance) til
 * repository-laget i en avhengighetstrygg rekkefølge. Den er **lagringsuavhengig**: den tar inn
 * `Repository<T>`-porter, så den kjører like godt mot `InMemoryRepository` (test) som mot en framtidig
 * Supabase-impl – UTEN at noe her kobler til en live database.
 *
 * Avgrensning (forberedelse, ikke live-kjøring):
 * - Oppretter IKKE Matvaretabellen-`SourceRecord` (den finnes allerede i kilderegisteret). Hvis et
 *   `sourceRecords`-repo oppgis, brukes det kun til en referansesjekk.
 * - Bygger IKKE en `ProvenanceRun` selv. En kjøring kan oppgis via `options.provenanceRun` (+ et
 *   `provenanceRuns`-repo); da skrives den FØR de øvrige entitetene, og entitetenes `provenanceRunId`
 *   sjekkes mot kjøringen. Uten kjøring fungerer flyten som før (med en caveat). Bygging/kobling av
 *   kjøringen ligger i `@etisk-mat/matvaretabellen`.
 * - Gjør ingen ingrediens `published`, og endrer ikke `isExampleData`.
 */

/** SourceRecord-id for Matvaretabellen (eksisterende kilde; opprettes ikke av importen). */
export const MATVARETABELLEN_SOURCE_RECORD_ID = "src-matvaretabellen";

export interface MatvaretabellenImportData {
  ingredients: readonly Ingredient[];
  evidence: readonly EvidenceItem[];
  attributeProvenance: readonly AttributeProvenance[];
}

export interface MatvaretabellenImportRepositories {
  ingredients: Repository<Ingredient>;
  evidence: Repository<EvidenceItem>;
  attributeProvenance: Repository<AttributeProvenance>;
  /** Valgfritt: brukes KUN til referansesjekk (verifiser at kilden finnes). Skrives aldri til. */
  sourceRecords?: Repository<SourceRecord>;
  /** Valgfritt: kreves når en `provenanceRun` oppgis (kjøringen skrives før de øvrige entitetene). */
  provenanceRuns?: Repository<ProvenanceRun>;
}

export interface PersistMatvaretabellenOptions {
  /** Valider og kontroller uten å skrive noe. Standard `false`. */
  dryRun?: boolean;
  /** Forventet `sourceRecordId` for referansesjekk + at alle bevis peker hit. Standard Matvaretabellen. */
  expectedSourceRecordId?: string;
  /**
   * Valgfri ProvenanceRun for å spore importen som én kjøring. Oppgis sammen med `provenanceRuns`-repo;
   * skrives da før de øvrige entitetene. Orchestratoren BYGGER ikke en kjøring selv.
   */
  provenanceRun?: ProvenanceRun;
}

export type PersistedEntityKind =
  "provenanceRun" | "evidence" | "ingredient" | "attributeProvenance";

/** Resultat for én skrivefase (generisk over entitetsnavn, gjenbrukes av andre seeder). */
export interface SeedPhaseResult<K extends string = PersistedEntityKind> {
  entity: K;
  total: number;
  created: number;
  updated: number;
  /** Ikke skrevet (dry-run, eller stoppet pga. valideringsfeil). */
  skipped: number;
}

export type PersistPhaseResult = SeedPhaseResult;

export interface PersistMatvaretabellenResult {
  dryRun: boolean;
  /** True bare hvis det faktisk ble skrevet (ingen feil, ikke dry-run). */
  wrote: boolean;
  ingredientCount: number;
  evidenceCount: number;
  attributeProvenanceCount: number;
  /** Per entitetstype, i skriverekkefølge. */
  phases: PersistPhaseResult[];
  caveats: string[];
  /** Validerings-/invariant-/referansefeil (tom = alt OK). Tom betyr ikke at skriving skjedde (se dryRun). */
  errors: string[];
  /** Id-en til ProvenanceRun-en importen ble sporet som, hvis en ble oppgitt. */
  provenanceRunId?: string;
}

function entityId(item: unknown): string | undefined {
  if (item !== null && typeof item === "object" && "id" in item) {
    const id = (item as { id: unknown }).id;
    if (typeof id === "string") return id;
  }
  return undefined;
}

function collectSchemaErrors(
  schema: z.ZodTypeAny,
  items: readonly unknown[],
  name: string,
  errors: string[],
): void {
  for (const item of items) {
    const result = validate(schema, item);
    if (!result.ok) {
      const id = entityId(item);
      errors.push(
        `${name}${id !== undefined ? ` "${id}"` : ""} validerer ikke: ${formatIssues(result.issues)}`,
      );
    }
  }
}

/**
 * Så mange rader skrives samtidig i faser der radene er uavhengige av hverandre. Importen har flere tusen
 * bevis med flere databasekall hver, så ventetiden på ett og ett kall dominerte (#783).
 */
const INDEPENDENT_ROW_CONCURRENCY = 4;

export interface PersistPhaseOptions {
  /**
   * Antall rader som skrives samtidig. Standard 1: i rekkefølge, som oppskrifter trenger fordi en
   * underoppskrift må finnes før oppskriften som bruker den.
   */
  concurrency?: number;
}

export async function persistPhase<T extends { id: string }, K extends string>(
  entity: K,
  items: readonly T[],
  repository: Repository<T>,
  writeEnabled: boolean,
  { concurrency = 1 }: PersistPhaseOptions = {},
): Promise<SeedPhaseResult<K>> {
  if (!writeEnabled) {
    return { entity, total: items.length, created: 0, updated: 0, skipped: items.length };
  }
  let created = 0;
  let updated = 0;
  const failures: unknown[] = [];
  // Alle skriverne tar neste rad fra samme iterator, så hver rad skrives nøyaktig én gang.
  const queue = items.values();
  const writeFromQueue = async (): Promise<void> => {
    for (const item of queue) {
      try {
        // `upsert` gjør operasjonen idempotent (ny kjøring → updated, ikke duplikatfeil). `findById`
        // skiller bare created fra updated for rapportering.
        const existing = await repository.findById(item.id);
        await repository.upsert(item);
        if (existing === null) created += 1;
        else updated += 1;
      } catch (error) {
        failures.push(error);
      }
      if (failures.length > 0) return;
    }
  };
  // Feiler en repo-operasjon, begynner ingen på en ny rad, og feilen kastes først når de påbegynte er
  // ferdige. Da skrives ingenting videre etter at kalleren har fått feilen.
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, writeFromQueue));
  if (failures.length > 0) throw failures[0];
  return { entity, total: items.length, created, updated, skipped: 0 };
}

/**
 * Validerer og skriver Matvaretabellen-testimporten via de oppgitte repository-portene.
 * Kaster hvis en repository-operasjon feiler under skriving; validerings-/referansefeil rapporteres i
 * `errors` (uten skriving) i stedet for å kaste, slik at dry-run/safe-bruk gir et tydelig resultat.
 */
export async function persistMatvaretabellenImport(
  data: MatvaretabellenImportData,
  repositories: MatvaretabellenImportRepositories,
  options: PersistMatvaretabellenOptions = {},
): Promise<PersistMatvaretabellenResult> {
  const dryRun = options.dryRun ?? false;
  const expectedSourceRecordId = options.expectedSourceRecordId ?? MATVARETABELLEN_SOURCE_RECORD_ID;
  const caveats: string[] = [];
  const errors: string[] = [];

  // 1) Domeneskjema-validering FØR lagring (repositoryene validerer også, men vi vil ha et samlet,
  //    ikke-kastende bilde som virker i dry-run).
  collectSchemaErrors(Ingredient, data.ingredients, "Ingredient", errors);
  collectSchemaErrors(EvidenceItem, data.evidence, "EvidenceItem", errors);
  collectSchemaErrors(AttributeProvenance, data.attributeProvenance, "AttributeProvenance", errors);

  // 2) Importinvarianter: testdata skal ikke publiseres / ikke være eksempeldata; bevis skal peke på
  //    Matvaretabellen. (Et `published` faktatall ville vært gyldig mot skjemaet, så dette må sjekkes her.)
  for (const ingredient of data.ingredients) {
    if (ingredient.status === "published") {
      errors.push(`Ingrediens "${ingredient.id}" er published; testimporten skal ikke publiseres.`);
    }
    if (ingredient.isExampleData) {
      errors.push(
        `Ingrediens "${ingredient.id}" har isExampleData=true; importert kildedata skal ikke være eksempeldata.`,
      );
    }
  }
  for (const item of data.evidence) {
    if (item.source.sourceRecordId !== expectedSourceRecordId) {
      errors.push(
        `Bevis "${item.id}" har sourceRecordId "${item.source.sourceRecordId ?? "(mangler)"}", forventet "${expectedSourceRecordId}".`,
      );
    }
  }

  // 2b) Kryssreferanser innenfor importsettet: alle `evidenceIds` på ingredienser og
  //     attributt-provenance må peke på bevis som faktisk importeres. Disse er harde FK-er via
  //     join-tabeller i Supabase, men `InMemoryRepository` schema-validerer kun – uten denne sjekken
  //     ville en remapping-bug skrevet «dangling» referanser og rapportert suksess i dry-run/in-memory.
  const importedEvidenceIds = new Set(data.evidence.map((item) => item.id));
  for (const ingredient of data.ingredients) {
    for (const evidenceId of ingredient.evidenceIds) {
      if (!importedEvidenceIds.has(evidenceId)) {
        errors.push(
          `Ingrediens "${ingredient.id}" refererer EvidenceItem "${evidenceId}" som ikke finnes i importen.`,
        );
      }
    }
  }
  for (const attribute of data.attributeProvenance) {
    for (const evidenceId of attribute.evidenceIds) {
      if (!importedEvidenceIds.has(evidenceId)) {
        errors.push(
          `AttributeProvenance "${attribute.id}" refererer EvidenceItem "${evidenceId}" som ikke finnes i importen.`,
        );
      }
    }
  }

  // 2c) ProvenanceRun (valgfri): valider kjøringen, krev et repo å skrive den til, og sjekk at
  //     entitetenes `provenanceRunId` er konsistent med kjøringen (ingen dangling run-referanse).
  const provenanceRun = options.provenanceRun;
  if (provenanceRun !== undefined) {
    collectSchemaErrors(ProvenanceRun, [provenanceRun], "ProvenanceRun", errors);
    if (repositories.provenanceRuns === undefined) {
      errors.push(
        "provenanceRun er oppgitt, men mangler et provenanceRuns-repository å skrive den til.",
      );
    }
  }
  const referencedRunIds = new Set<string>();
  for (const ingredient of data.ingredients) {
    if (ingredient.provenanceRunId !== undefined) referencedRunIds.add(ingredient.provenanceRunId);
  }
  for (const item of data.evidence) {
    if (item.provenanceRunId !== undefined) referencedRunIds.add(item.provenanceRunId);
  }
  for (const attribute of data.attributeProvenance) {
    if (attribute.provenanceRunId !== undefined) referencedRunIds.add(attribute.provenanceRunId);
  }
  if (referencedRunIds.size > 0 && provenanceRun === undefined) {
    errors.push(
      `Entiteter refererer provenanceRunId (${[...referencedRunIds].join(", ")}), men ingen provenanceRun er oppgitt.`,
    );
  }
  if (provenanceRun !== undefined) {
    for (const runId of referencedRunIds) {
      if (runId !== provenanceRun.id) {
        errors.push(
          `Entitet refererer provenanceRunId "${runId}", men oppgitt ProvenanceRun har id "${provenanceRun.id}".`,
        );
      }
    }
  }

  // 3) Referansesjekk: Matvaretabellen-kilden må allerede finnes (den opprettes IKKE her).
  if (repositories.sourceRecords !== undefined) {
    const record = await repositories.sourceRecords.findById(expectedSourceRecordId);
    if (record === null) {
      errors.push(
        `Kilden "${expectedSourceRecordId}" finnes ikke i kilderegisteret; registrer den før import (den opprettes ikke her).`,
      );
    }
  } else {
    caveats.push(
      `Ingen SourceRecord-repository oppgitt – referansesjekk for "${expectedSourceRecordId}" ble hoppet over (forutsetter at kilden finnes).`,
    );
  }

  const wrote = errors.length === 0 && !dryRun;

  // 4) Skriv i avhengighetstrygg rekkefølge. ProvenanceRun FØRST når den er oppgitt (entitetene
  //    refererer den via `provenanceRunId`), deretter EvidenceItem → AttributeProvenance → Ingredient
  //    (ingrediensens evidence-kobling og AttributeProvenance refererer bevis; den polymorfe `subjectId`
  //    FK-sjekkes ikke – se ADR 0020/0022). Ingrediensen skrives SIST: finnes den, er resten på plass,
  //    så et nytt forsøk etter et avbrudd kan hoppe over den (`syncPipelineIngredients`). NB: siden kjøringen skrives først, må den IKKE
  //    enumerere `evidenceIds`/`sourceIds` som peker på rader skrevet i senere faser – Supabase-repoet
  //    referansesjekker dem. `buildMatvaretabellenImportProvenanceRun` holder dem derfor tomme.
  const phases: PersistPhaseResult[] = [];
  if (provenanceRun !== undefined && repositories.provenanceRuns !== undefined) {
    phases.push(
      await persistPhase("provenanceRun", [provenanceRun], repositories.provenanceRuns, wrote),
    );
  }
  const independentRows: PersistPhaseOptions = { concurrency: INDEPENDENT_ROW_CONCURRENCY };
  phases.push(
    await persistPhase("evidence", data.evidence, repositories.evidence, wrote, independentRows),
  );
  phases.push(
    await persistPhase(
      "attributeProvenance",
      data.attributeProvenance,
      repositories.attributeProvenance,
      wrote,
      independentRows,
    ),
  );
  phases.push(
    await persistPhase(
      "ingredient",
      data.ingredients,
      repositories.ingredients,
      wrote,
      independentRows,
    ),
  );

  if (errors.length > 0) {
    caveats.push("Validering/referansesjekk feilet – ingenting ble skrevet.");
  } else if (dryRun) {
    caveats.push(
      "Dry-run: alt validert og kontrollert, men ingenting ble skrevet til repository-laget.",
    );
  }
  if (provenanceRun === undefined) {
    caveats.push("Ingen ProvenanceRun oppgitt – importen spores ikke som én kjøring.");
  }
  caveats.push(
    "Skriving går mot de oppgitte repository-portene (in-memory i enhetstest, Supabase-repos i dev-seed/integrasjonstest).",
  );
  caveats.push("Ingrediensene forblir needs_review – ingen publisering.");

  return {
    dryRun,
    wrote,
    ingredientCount: data.ingredients.length,
    evidenceCount: data.evidence.length,
    attributeProvenanceCount: data.attributeProvenance.length,
    phases,
    caveats,
    errors,
    provenanceRunId: provenanceRun?.id,
  };
}
