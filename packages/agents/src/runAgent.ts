import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
  ProvenanceRun,
  type AgentStepType,
  type ProvenanceRunType,
  type PromptVersionRef,
} from "@etisk-mat/domain";
import { formatIssues, validate, validateOrThrow } from "@etisk-mat/validation";
import type { ModelClient } from "./modelClient";
import { contentHash } from "./hash";

/**
 * Frakoblet agent-orkestrering (ADR 0030).
 *
 * `runAgent` kjører ÉN agent-omgang deterministisk og uten policy-antakelser: bygg-prompten lages av
 * kalleren (typisk via `@etisk-mat/prompts`), sendes til en injisert `ModelClient`, og svaret parses
 * som JSON og valideres mot et eksplisitt domeneskjema (`@etisk-mat/validation`). Resultatet pakkes i
 * en validert `ProvenanceRun` med korrekt status:
 *
 *   - gyldig output            → `succeeded` (med outputHash), `data` returneres,
 *   - output finnes men er ugyldig (JSON-/skjemafeil) → `needs_review` (validationErrors fylt),
 *   - modellen/transporten feilet → `failed`.
 *
 * Funksjonen gjør INGEN nettverkskall selv, lagrer ingenting, og kaster ikke på modell-/valideringsfeil
 * (feil blir data på kjøringen). `confidence` settes IKKE av en innebygd policy – den oppgis av kalleren
 * (confidence-rubrikk er en åpen beslutning, se `docs/scoring/principles.md` og ADR 0030).
 */
export interface RunAgentOptions<TSchema extends z.ZodTypeAny> {
  /** Hvilken type kjøring dette er (f.eks. "recipe_standardization"). */
  runType: ProvenanceRunType;
  /** Steg-typen som beskriver arbeidet (default: "extraction"). */
  stepType?: AgentStepType;
  /** Hvilken prompt-versjon `prompt` kommer fra (sporing). */
  promptVersion: PromptVersionRef;
  /** Ferdig bygget prompt-tekst (kalleren bygger den, f.eks. via @etisk-mat/prompts). */
  prompt: string;
  /** Domeneskjemaet output skal valideres mot. */
  schema: TSchema;
  /** Skjemanavn + -versjon for AgentOutput-sporing (f.eks. "Recipe", "0.2.0"). */
  schemaName: string;
  schemaVersion: string;
  /** Den injiserte modellen. Bruk `createStubModelClient` i tester / uten leverandør. */
  client: ModelClient;
  /** Kallerbestemt confidence (policy utsatt). */
  confidence?: number;
  /** Kilder (SourceMetadata-id-er) som inngikk i kjøringen. */
  sourceIds?: string[];
  /** Injiserbar klokke (for deterministiske tester). Default: `Date`. */
  now?: () => Date;
  /** Injiserbar id-generator (for deterministiske tester). */
  createId?: () => string;
}

export interface RunAgentResult<T> {
  /** Validert provenance for kjøringen (alltid satt). */
  run: ProvenanceRun;
  /** Parset + validert output. Kun satt når kjøringen lyktes. */
  data?: T;
}

/** Forsøker å parse rå modell-tekst som JSON. Returnerer en feilmelding i stedet for å kaste. */
function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Kunne ikke parse modell-output som JSON: ${message}` };
  }
}

export async function runAgent<TSchema extends z.ZodTypeAny>(
  options: RunAgentOptions<TSchema>,
): Promise<RunAgentResult<z.infer<TSchema>>> {
  const now = options.now ?? (() => new Date());
  // Klokkeslettet er bare for lesbarhet. Kjøringsloggen lagres med id-en som filnavn, og to prosesser kan
  // starte i samme millisekund, så id-en må være unik i seg selv.
  const createId = options.createId ?? (() => `run-${now().getTime()}-${randomUUID()}`);

  const startedAt = now().toISOString();
  const inputHash = contentHash(options.prompt);
  const stepType: AgentStepType = options.stepType ?? "extraction";

  // 1) Kjør modellen (injisert). En kastet feil = transport-/modellfeil → kjøringen failer.
  let responseText: string;
  let modelRef: RunAgentResult<unknown>["run"]["modelRef"];
  try {
    const response = await options.client.generate({
      prompt: options.prompt,
      promptVersion: options.promptVersion,
    });
    responseText = response.text;
    modelRef = response.modelRef;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failedAt = now().toISOString();
    return {
      run: validateOrThrow(
        ProvenanceRun,
        {
          id: createId(),
          runType: options.runType,
          status: "failed",
          createdBy: "agent",
          startedAt,
          completedAt: failedAt,
          promptVersion: options.promptVersion,
          inputHash,
          sourceIds: options.sourceIds ?? [],
          confidence: options.confidence,
          errors: [`Modellkall feilet: ${message}`],
          steps: [
            {
              id: createId(),
              stepType,
              status: "failed",
              startedAt,
              completedAt: failedAt,
              errors: [message],
            },
          ],
        },
        "ProvenanceRun",
      ),
    };
  }

  // 2) Parse JSON og 3) valider mot domeneskjemaet (begge ikke-kastende → blir data på kjøringen).
  const parsed = parseJson(responseText);
  const validation = parsed.ok ? validate(options.schema, parsed.value) : undefined;
  const validationErrors = parsed.ok
    ? validation && !validation.ok
      ? [formatIssues(validation.issues)]
      : []
    : [parsed.error];
  const succeeded = parsed.ok && validation?.ok === true;

  const outputHash = succeeded ? contentHash(responseText) : undefined;
  const completedAt = now().toISOString();
  const output = {
    schemaName: options.schemaName,
    schemaVersion: options.schemaVersion,
    validated: succeeded,
    validationErrors,
    ...(outputHash ? { outputHash } : {}),
  };

  const run = validateOrThrow(
    ProvenanceRun,
    {
      id: createId(),
      runType: options.runType,
      status: succeeded ? "succeeded" : "needs_review",
      createdBy: "agent",
      startedAt,
      completedAt,
      promptVersion: options.promptVersion,
      ...(modelRef ? { modelRef } : {}),
      inputHash,
      ...(outputHash ? { outputHash } : {}),
      sourceIds: options.sourceIds ?? [],
      confidence: options.confidence,
      outputs: [output],
      steps: [
        {
          id: createId(),
          stepType,
          status: succeeded ? "succeeded" : "needs_review",
          startedAt,
          completedAt,
          output,
          ...(options.confidence !== undefined ? { confidence: options.confidence } : {}),
          errors: validationErrors,
        },
      ],
      errors: succeeded ? [] : ["Output ble ikke validert; krever gjennomgang."],
    },
    "ProvenanceRun",
  );

  return succeeded
    ? { run, data: (validation as { ok: true; data: z.infer<TSchema> }).data }
    : { run };
}
