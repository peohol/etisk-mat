import { createHash } from "node:crypto";
import { z } from "zod";
import {
  CUISINES,
  DIFFICULTY_LEVELS,
  menuFactsBasis,
  menuFactsErrors,
  menuFactsStepTexts,
  menuFactsWarnings,
  RecipeMenuFacts,
  type AgentTask,
  type Recipe,
  type StoredMenuFacts,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, Caller } from "./ports";
import { effectiveRecipeForAgent } from "./recipeOverrides";
import { createTaskHolder, isActionResult, type TaskHelpers } from "./taskHold";

/**
 * Opplysningene om retter til menyplanleggingen (`RecipeMenuFacts`). Én agent foreslår, og en kontrollør med en annen
 * nøkkel avgjør. Nettstedet viser bare godkjente vurderinger som gjelder oppskriften slik den er nå, så ingen kjøring,
 * PR eller utrulling trengs.
 */

const MenuFactsRejection = z.enum(["not_found", "already_decided", "same_agent", "forbidden"]);
export type MenuFactsRejection = z.infer<typeof MenuFactsRejection>;

/** Svaret fra databasefunksjonen `review_recipe_menu_facts`. */
export const MenuFactsReviewOutcome = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), code: MenuFactsRejection }),
]);
export type MenuFactsReviewOutcome = z.infer<typeof MenuFactsReviewOutcome>;

export interface RecipeMenuFactsPort {
  /** Det som gjelder, det som venter, og det som er underkjent. Erstattede vurderinger er ikke med. */
  list(recipeId?: string): Promise<StoredMenuFacts[]>;
  /** Lagrer forslaget. Venter et annet forslag alt, returneres det uendret. */
  propose(input: {
    recipeId: string;
    facts: RecipeMenuFacts;
    basis: string;
    stepsVersion: string;
    proposedBy: string;
    proposedByKeyId: string;
  }): Promise<{ created: boolean; stored: StoredMenuFacts }>;
  review(input: {
    id: string;
    approve: boolean;
    reviewedBy: string;
    reviewedByKeyId: string;
    note: string;
  }): Promise<MenuFactsReviewOutcome>;
}

const REVIEW_WITH = "review_recipe_menu_facts";
/** Én kontroll per forslag, så en gammel oppgave aldri står i veien for et nytt forslag. */
const reviewDetail = (proposalId: string) => `menu_facts:${proposalId}`;
const ReviewPayload = z.object({
  reviewWith: z.literal(REVIEW_WITH),
  proposalId: z.string().uuid(),
});

const isMenuFactsReview = (task: AgentTask) =>
  task.kind === "quality_check" && task.payload.reviewWith === REVIEW_WITH;

const REJECTIONS: Record<MenuFactsRejection, string> = {
  not_found: "Forslaget finnes ikke lenger.",
  already_decided: "Forslaget er alt avgjort.",
  same_agent: "Du kan ikke kontrollere ditt eget forslag.",
  forbidden: "Bare en kontrollør kan avgjøre et forslag.",
};

/** Id-en vurderingen lagres på: den samme som i oppskriftsfila og på nettstedet. */
const factsId = (recipe: Recipe) => recipe.externalId ?? recipe.id;

const mark = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
/** Kort merke for oppskriften slik den er nå. Forslaget må oppgi det, så det ikke gjelder en eldre versjon. */
const versionOf = (recipe: Recipe) => mark(`${menuFactsBasis(recipe)}${stepsVersionOf(recipe)}`);
const stepsVersionOf = (recipe: Recipe) => mark(menuFactsStepTexts(recipe).join("\n"));

type FactsState = "missing" | "outdated" | "awaiting_review" | "approved";

function stateOf(rows: readonly StoredMenuFacts[], recipe: Recipe) {
  const approved = rows.find(({ status }) => status === "approved");
  const waiting = rows.find(({ status }) => status === "awaiting_review");
  const rejected = rows
    .filter(({ status }) => status === "rejected")
    .sort((a, b) => b.proposedAt.localeCompare(a.proposedAt))[0];
  const state: FactsState = waiting
    ? "awaiting_review"
    : !approved
      ? "missing"
      : approved.basis === menuFactsBasis(recipe)
        ? "approved"
        : "outdated";
  const stepsChanged =
    state === "approved" && approved !== undefined
      ? approved.stepsVersion !== stepsVersionOf(recipe)
      : undefined;
  return { state, stepsChanged, approved, waiting, rejected };
}

const RULES = [
  "time: aktiv tid er når hendene er opptatt eller du må stå ved komfyren, også for en uøvd kokk. Totaltid er fra du begynner til maten kan spises. Ventetid kommer fra oppskriften. Bløtlegging, heving og kjøling uten tilsyn som må skje før, står i advanceMinutes. Regn steg for steg og skriv det i basis. Tell ikke det som gjøres samtidig, to ganger. Oppgi et ærlig spenn.",
  `difficulty: det vanskeligste i oppskriften bestemmer, og tid teller ikke. ${DIFFICULTY_LEVELS.map(({ id, criterion }) => `${id}: ${criterion}`).join(" ")}`,
  "mainIngredientIds: én eller to råvarer retten er bygget rundt, ikke nødvendigvis de som veier mest.",
  `cuisine: bare når kilden eller retten er tydelig, ellers null. ${CUISINES.map(({ id, label }) => `${id} (${label})`).join(", ")}.`,
  "leftover: egner retten seg som rest, og kan den fryses? Er du i tvil, er svaret null (ukjent).",
  "sourceDifficulty: kildens egen vanskelighet fra 1 til 5, når den oppgir det.",
  "Det du ikke kan anslå forsvarlig, er null. Da vises det som ukjent.",
].join(" ");

export function recipeMenuFactsActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);

  const portOrFail = (ports: AgentApiPorts): RecipeMenuFactsPort | ActionResult =>
    ports.recipeMenuFacts ??
    fail("unavailable", "Opplysningene om retter er ikke tilgjengelige her.");

  /** Oppskriften slik leseren får den, eller et feilsvar når redaktørendringene ikke kan leses. */
  const currentRecipe = async (ports: AgentApiPorts, stored: Recipe) => {
    const { editorOverride, ...recipe } = await effectiveRecipeForAgent(ports, stored);
    return editorOverride && "unavailable" in editorOverride
      ? fail("unavailable", editorOverride.note)
      : recipe;
  };

  const findRecipe = async (ports: AgentApiPorts, lookup: string) => {
    const stored = (await ports.content.listRecipes()).find(({ id, slug, externalId }) =>
      [id, slug, externalId].includes(lookup),
    );
    return stored
      ? currentRecipe(ports, stored)
      : fail("not_found", `Fant ingen oppskrift «${lookup}». Bruk list_recipe_menu_facts.`);
  };

  const orderReview = (
    ports: AgentApiPorts,
    caller: Caller,
    recipe: Recipe,
    stored: StoredMenuFacts,
  ) =>
    ports.queue.enqueue({
      kind: "quality_check",
      subjectType: "recipe",
      subjectId: recipe.id,
      subjectDetail: reviewDetail(stored.id),
      payload: {
        reviewWith: REVIEW_WITH,
        proposalId: stored.id,
        title: recipe.title,
        slug: recipe.slug,
      },
      priority: 0,
      createdBy: caller.label,
    });

  const listInput = z.object({ recipe: z.string().trim().min(1).max(200).optional() }).strict();
  const list: ActionDefinition<typeof listInput> = {
    name: "list_recipe_menu_facts",
    description:
      "Opplysningene menyplanleggingen trenger om rettene: tid, vanskelighet, hovedråvare, kjøkken og rester. Uten recipe: tilstanden for alle publiserte oppskrifter. missing = ikke vurdert, outdated = oppskriften er endret siden, så vurderingen gjelder ikke, awaiting_review = venter på kontroll, approved = vises på nettstedet. stepsChanged: true betyr at teksten i stegene er ny siden vurderingen; les den, og foreslå på nytt hvis tiden eller vanskeligheten er en annen. Med recipe (id eller slug): gjeldende vurdering, forslaget som venter med avvik fra kilden (warnings), siste underkjenning med begrunnelse, og recipeVersion, som propose_recipe_menu_facts trenger.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: listInput,
    handler: async (ports, _caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      if (input.recipe !== undefined) {
        const recipe = await findRecipe(ports, input.recipe);
        if (isActionResult(recipe)) return recipe;
        const basis = menuFactsBasis(recipe);
        const stepsVersion = stepsVersionOf(recipe);
        const { state, stepsChanged, approved, waiting, rejected } = stateOf(
          await port.list(factsId(recipe)),
          recipe,
        );
        const present = (row: StoredMenuFacts | undefined) => {
          if (!row) return null;
          const { basis: rowBasis, stepsVersion: rowSteps, recipeId: _recipeId, ...rest } = row;
          return {
            ...rest,
            appliesToCurrentRecipe: rowBasis === basis,
            stepsChanged: rowSteps !== stepsVersion,
            warnings: menuFactsWarnings(row.facts, recipe),
          };
        };
        return ok({
          id: recipe.id,
          slug: recipe.slug,
          title: recipe.title,
          state,
          stepsChanged,
          recipeVersion: versionOf(recipe),
          sourceTotalMinutes: recipe.totalTimeMinutes ?? null,
          approved: present(approved),
          waiting: present(waiting),
          lastRejected: present(rejected),
        });
      }
      // Redaktørendringene leses én gang for alle oppskriftene.
      const overrides = ports.content.listRecipeOverrides();
      const shared = {
        ...ports,
        content: { ...ports.content, listRecipeOverrides: () => overrides },
      };
      const [recipes, rows] = await Promise.all([ports.content.listRecipes(), port.list()]);
      const result = [];
      for (const stored of recipes.filter(({ status }) => status === "published")) {
        const recipe = await currentRecipe(shared, stored);
        if (isActionResult(recipe)) return recipe;
        const { state, stepsChanged } = stateOf(
          rows.filter(({ recipeId }) => recipeId === factsId(recipe)),
          recipe,
        );
        result.push({
          slug: recipe.slug,
          title: recipe.title,
          meals: recipe.categories?.meals ?? [],
          servingRoles: recipe.categories?.servingRoles ?? [],
          state,
          stepsChanged,
        });
      }
      return ok({ recipes: result });
    },
  };

  const proposeInput = z
    .object({
      recipe: z.string().trim().min(1).max(200),
      recipeVersion: z.string().trim().min(1).max(64),
      facts: RecipeMenuFacts,
    })
    .strict();
  const propose: ActionDefinition<typeof proposeInput> = {
    name: "propose_recipe_menu_facts",
    description: `Foreslå opplysningene om én oppskrift, også når de skal rettes. Les hele oppskriften med get_recipe først, og hent recipeVersion med list_recipe_menu_facts. ${RULES} En kontrollør må godkjenne før noe vises. Det som alt er godkjent, gjelder til da.`,
    roles: ["kunnskap", "koordinator"],
    input: proposeInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const recipe = await findRecipe(ports, input.recipe);
      if (isActionResult(recipe)) return recipe;
      if (recipe.status !== "published") {
        return fail("not_published", "Bare publiserte oppskrifter kan få disse opplysningene.");
      }
      if (input.recipeVersion !== versionOf(recipe)) {
        return fail(
          "recipe_changed",
          "Oppskriften er endret siden du leste den. Les den på nytt, og hent ny recipeVersion med list_recipe_menu_facts.",
        );
      }
      const errors = menuFactsErrors(input.facts, recipe);
      if (errors.length > 0) return fail("invalid_facts", errors.join(" "));
      const { created, stored } = await port.propose({
        recipeId: factsId(recipe),
        facts: input.facts,
        basis: menuFactsBasis(recipe),
        stepsVersion: stepsVersionOf(recipe),
        proposedBy: caller.label,
        proposedByKeyId: caller.keyId,
      });
      // Bestilles også når forslaget fantes fra før (idempotent), så det aldri blir stående uten kontroll.
      const review = await orderReview(ports, caller, recipe, stored);
      if (!created) {
        return fail(
          "awaiting_review",
          "Et annet forslag for oppskriften venter på kontroll, så dette er ikke lagret. Vent til det er avgjort.",
          { proposalId: stored.id, reviewTaskId: review.task.id },
        );
      }
      return ok({
        proposalId: stored.id,
        reviewTaskId: review.task.id,
        warnings: menuFactsWarnings(input.facts, recipe),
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
    description: `Uavhengig kontroll av opplysningene om én oppskrift (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = ${REVIEW_WITH}). Les oppskriften med get_recipe og gjør ditt eget anslag før du ser på forslaget med list_recipe_menu_facts. ${RULES} approve viser opplysningene på nettstedet, merket som anslag. reject når tiden ikke overlapper godt med din, nivået er et annet, eller noe annet er feil; skriv hva du selv kom til. Blir dere ikke enige etter to runder, skal feltet være null (ukjent). Er oppskriften endret etter forslaget, underkjennes det av koden. Leverer kontrolloppgaven.`,
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        isMenuFactsReview,
        "Dette er ikke en kontrolloppgave for opplysninger om en oppskrift.",
      );
      if (isActionResult(task)) return task;
      const payload = ReviewPayload.safeParse(task.payload);
      if (!payload.success) return fail("wrong_task", "Kontrolloppgaven mangler forslaget.");
      const { proposalId } = payload.data;

      let verdict: "approve" | "reject" | "stale" = input.verdict;
      let reason = input.reason;
      if (verdict === "approve") {
        const recipe = await findRecipe(ports, task.subjectId);
        if (isActionResult(recipe) && !recipe.ok && recipe.code !== "not_found") return recipe;
        const proposal = isActionResult(recipe)
          ? undefined
          : (await port.list(factsId(recipe))).find(({ id }) => id === proposalId);
        if (isActionResult(recipe) || proposal?.basis !== menuFactsBasis(recipe)) {
          verdict = "stale";
          reason = "Oppskriften er endret eller tatt bort etter at forslaget ble laget.";
        }
      }
      const decided = await port.review({
        id: proposalId,
        approve: verdict === "approve",
        reviewedBy: caller.label,
        reviewedByKeyId: caller.keyId,
        note: reason,
      });
      if (!decided.ok && decided.code !== "already_decided" && decided.code !== "not_found") {
        return fail(decided.code, REJECTIONS[decided.code]);
      }
      if (!decided.ok) {
        verdict = "stale";
        reason = REJECTIONS[decided.code];
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: {
          approve: "Kontrollert og godkjent; opplysningene vises på nettstedet.",
          reject: "Underkjent: ingenting vises før et nytt forslag er godkjent.",
          stale: "Utdatert: forslaget gjelder ikke lenger.",
        }[verdict],
        attempts: [],
        references: [],
        review: { verdict, reason },
      });
      return ok({ verdict, reason, completed: completed.ok });
    },
  };

  return [list, propose, review] as unknown as ActionDefinition[];
}
