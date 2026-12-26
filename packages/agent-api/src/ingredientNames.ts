import { z } from "zod";
import { SEARCH_TERM_MAX } from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import {
  countsAsExisting,
  exactMatches,
  knownNames,
  sameName,
  type IndexedIngredient,
  type IngredientIndex,
} from "./ingredientDedup";
import { ingredientIdFor } from "./ingredientLookup";
import { loadIngredientIndex, type NewIngredientPort } from "./newIngredients";
import type { AgentApiPorts } from "./ports";
import { createTaskHolder, isActionResult, type TaskHelpers } from "./taskHold";

/**
 * Andre navn på en ingrediens (#638). To slag, med vilje lagret hver for seg:
 *
 * - `synonym`: et annet navn på nøyaktig samme ingrediens («cayennepepper»). Lagres i aliasregisteret
 *   (`ingredient_aliases`), som også brukes når nye ingredienser kobles til eksisterende.
 * - `search_term`: et ord som bare finner egnede varer i butikkene («rødvinseddik» for vineddik). Brukes
 *   bare i prissøket, aldri til å kjenne igjen ingrediensen i en oppskrift.
 *
 * Agenten foreslår, og ingenting lagres før en uavhengig kontrollør har godkjent navnet.
 */
export const INGREDIENT_NAME_KINDS = ["synonym", "search_term"] as const;
export type IngredientNameKind = (typeof INGREDIENT_NAME_KINDS)[number];

export interface IngredientSearchTerm {
  /** Databasens ingrediens-id, som i aliasregisteret. */
  ingredientId: string;
  term: string;
}

export interface IngredientNamePort {
  listSearchTerms(): Promise<IngredientSearchTerm[]>;
  /** Legger til et søkeord (idempotent per ingrediens og ord, uten hensyn til store bokstaver). */
  addSearchTerm(input: { ingredientId: string; term: string; createdBy: string }): Promise<void>;
}

/** Søkeordene for én ingrediens. En lesefeil skal ikke velte oppslaget rundt, så den gir tom liste. */
export async function searchTermsFor(ports: AgentApiPorts, databaseId: string): Promise<string[]> {
  try {
    const terms = (await ports.ingredientNames?.listSearchTerms()) ?? [];
    return terms.filter((row) => row.ingredientId === databaseId).map((row) => row.term);
  } catch {
    return [];
  }
}

const REVIEW_WITH = "review_ingredient_name";
const REVIEW_DETAIL_PREFIX = "ingredient_name:";

/** Navnet slik det sammenlignes og lagres: små bokstaver og enkle mellomrom. */
function normalizeName(name: string): string {
  return name.normalize("NFKC").toLocaleLowerCase("nb-NO").replace(/\s+/g, " ").trim();
}

const IngredientName = z
  .string()
  .trim()
  .min(2)
  .max(SEARCH_TERM_MAX)
  .regex(/\p{L}/u, "Navnet må ha minst én bokstav.")
  .transform(normalizeName);

const NamePayload = z.object({
  kind: z.enum(INGREDIENT_NAME_KINDS),
  name: IngredientName,
  proposedBy: z.string(),
});

type NameCheck = { ok: true } | { ok: false; code: string; message: string };

/**
 * Om navnet kan legges til. Kjøres både når agenten foreslår og når kontrolløren godkjenner, fordi
 * registeret kan ha endret seg imellom.
 */
export function checkIngredientName(
  index: IngredientIndex,
  entry: IndexedIngredient,
  input: { kind: IngredientNameKind; name: string },
  searchTerms: readonly string[],
): NameCheck {
  if (!countsAsExisting(entry)) {
    return {
      ok: false,
      code: "invalid_target",
      message:
        "Ingrediensen er et utkast som ikke er godkjent, eller er slått sammen med en annen. Bruk decide_new_ingredient for utkast.",
    };
  }
  const known =
    input.kind === "synonym"
      ? knownNames(entry).some((name) => sameName(name, input.name))
      : [...knownNames(entry), ...searchTerms].some((name) => normalizeName(name) === input.name);
  if (known) {
    return {
      ok: false,
      code: "name_known",
      message: `«${input.name}» er allerede registrert på ${entry.name}.`,
    };
  }
  // Et søkeord kan være navnet på en annen ingrediens uten å skape forveksling; et synonym kan ikke.
  const owners = input.kind === "synonym" ? exactMatches(index, input.name, entry.id) : [];
  if (owners.length > 0) {
    return {
      ok: false,
      code: "name_taken",
      message: `«${input.name}» er allerede navnet på en annen ingrediens (${owners.map((m) => m.name).join(", ")}).`,
    };
  }
  return { ok: true };
}

export function ingredientNameActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);

  function namePorts(
    ports: AgentApiPorts,
  ): { names: IngredientNamePort; aliases: NewIngredientPort } | null {
    return ports.ingredientNames && ports.newIngredients
      ? { names: ports.ingredientNames, aliases: ports.newIngredients }
      : null;
  }
  const unavailable = (): ActionResult =>
    fail("unavailable", "Navneregisteret er ikke tilgjengelig her.");

  const proposeInput = z
    .object({
      ingredient: z.string().trim().min(1).max(200),
      name: IngredientName,
      kind: z.enum(INGREDIENT_NAME_KINDS),
      rationale: z.string().trim().min(10).max(2000),
    })
    .strict();
  const propose: ActionDefinition<typeof proposeInput> = {
    name: "propose_ingredient_name",
    description:
      "Foreslå et annet navn på en eksisterende ingrediens (id eller slug). kind=synonym: et annet navn på nøyaktig samme ingrediens («cayennepepper» for kajennepepper); brukes i søk, prissøk og når nye ingredienser kobles til eksisterende. kind=search_term: et ord som bare finner egnede varer i butikkene («rødvinseddik» for vineddik); brukes bare i price_candidates. Er du i tvil om det er nøyaktig samme ingrediens, velg search_term. Ingenting lagres før en uavhengig kontrollør har godkjent.",
    roles: ["kunnskap", "koordinator"],
    input: proposeInput,
    handler: async (ports, caller, input) => {
      const registry = namePorts(ports);
      if (!registry) return unavailable();
      const index = await loadIngredientIndex(ports, registry.aliases);
      const entry = index.byLookup.get(input.ingredient);
      if (!entry) {
        return fail("not_found", `Fant ingen ingrediens «${input.ingredient}». Bruk search.`);
      }
      const check = checkIngredientName(index, entry, input, await searchTermsFor(ports, entry.id));
      if (!check.ok) return fail(check.code, check.message);
      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: ingredientIdFor(ports, entry),
        // Navnet er med, så flere navn på samme ingrediens kan vente på kontroll samtidig.
        subjectDetail: `${REVIEW_DETAIL_PREFIX}${input.name}`,
        payload: {
          reviewWith: REVIEW_WITH,
          proposedBy: caller.label,
          ingredientName: entry.name,
          slug: entry.slug,
          kind: input.kind,
          name: input.name,
          rationale: input.rationale,
        },
        priority: 0,
        createdBy: caller.label,
      });
      if (!review.created && review.task.payload.kind !== input.kind) {
        return fail(
          "review_pending",
          `«${input.name}» venter allerede på kontroll som ${String(review.task.payload.kind)}. Vent til kontrollen er ferdig.`,
        );
      }
      return ok({
        ingredient: { id: ingredientIdFor(ports, entry), slug: entry.slug, name: entry.name },
        name: input.name,
        kind: input.kind,
        qualityCheckTaskId: review.task.id,
        ...(review.created ? {} : { note: "Navnet ventet allerede på kontroll." }),
      });
    },
  };

  const reviewInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      verdict: z.enum(["approve", "reject"]),
      reason: z.string().trim().min(10).max(2000),
    })
    .strict();
  const review: ActionDefinition<typeof reviewInput> = {
    name: REVIEW_WITH,
    description:
      "Uavhengig kontroll av et foreslått navn på en ingrediens (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_ingredient_name). Et synonym må være nøyaktig samme ingrediens, også når ordet står i en oppskrift. Et søkeord må finne egnede varer i price_candidates. approve lagrer navnet, reject forkaster det. Leverer kontrolloppgaven.",
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const registry = namePorts(ports);
      if (!registry) return unavailable();
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "quality_check" &&
          candidate.subjectType === "ingredient" &&
          candidate.payload.reviewWith === REVIEW_WITH,
        "Dette er ikke en kontrolloppgave for et navn på en ingrediens.",
      );
      if (isActionResult(task)) return task;
      const proposal = NamePayload.safeParse(task.payload);
      if (!proposal.success) return fail("wrong_task", "Kontrolloppgaven mangler forslaget.");
      const { kind, name, proposedBy } = proposal.data;

      if (input.verdict === "approve") {
        const index = await loadIngredientIndex(ports, registry.aliases);
        const entry = index.byLookup.get(task.subjectId);
        if (!entry) return fail("not_found", "Ingrediensen finnes ikke lenger.");
        const check = checkIngredientName(
          index,
          entry,
          { kind, name },
          await searchTermsFor(ports, entry.id),
        );
        // `name_known`: et tidligere forsøk lagret navnet uten å rekke å levere. Da gjenstår bare leveringen.
        if (!check.ok && check.code !== "name_known") {
          return fail(check.code, `${check.message} Underkjenn med reject og forklar.`);
        }
        if (check.ok && kind === "synonym") {
          const added = await registry.aliases.addAlias({ ingredientId: entry.id, alias: name });
          if (!added.ok) {
            return fail(added.code, `${added.message} Underkjenn med reject og forklar.`);
          }
        } else if (check.ok) {
          await registry.names.addSearchTerm({
            ingredientId: entry.id,
            term: name,
            createdBy: `${proposedBy} (kontrollert av ${caller.label})`,
          });
        }
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          input.verdict === "approve"
            ? `Kontrollert: «${name}» er lagret.`
            : `Underkjent: «${name}» er ikke lagret.`,
        attempts: [],
        references: [],
        review: { verdict: input.verdict, reason: input.reason, kind, name },
      });
      return ok({ verdict: input.verdict, kind, name, completed: completed.ok });
    },
  };

  return [propose, review] as unknown as ActionDefinition[];
}
