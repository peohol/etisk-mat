import "server-only";
import { MAX_WAITING_IMPORTS, type RecipeImportPort } from "@etisk-mat/agent-api";
import { buildRecipeSubmission, normalizeSourceUrlKey } from "@etisk-mat/domain";
import { submissionRoute, type CrawlableRecipePage } from "@etisk-mat/recipe-crawler";
import { requestPipelineRun } from "./pipeline-run";
import { loadKnownPages, loadRecipeImportViews } from "./recipe-import-views";
import { submitRecipes } from "./submit-recipes";

/** Innsendte oppskrifter for agentkøen (ADR 0188), og innsending av bestilte lenker (ADR 20261228-mpzw). */
export function createWebRecipeImportPort(): RecipeImportPort {
  return {
    list: loadRecipeImportViews,

    async get(submissionId) {
      return (
        (await loadRecipeImportViews()).find((view) => view.submissionId === submissionId) ?? null
      );
    },

    requestRun: (submissionIds, reason) =>
      requestPipelineRun({ submissionIds }, reason, "Agentkøen (follow_up_import)"),

    async submitLinks({ urls, orderMessageId, submittedBy }) {
      const pages = new Map<string, CrawlableRecipePage>();
      const notApproved: string[] = [];
      for (const url of urls) {
        const route = submissionRoute({ sourceUrl: url });
        if (route.kind === "approved_link") {
          pages.set(normalizeSourceUrlKey(route.page.url), route.page);
        } else notApproved.push(url);
      }
      if (notApproved.length > 0) return { ok: false, code: "source_not_approved", notApproved };

      const { find, newSubmissionId, waiting } = await loadKnownPages();
      const alreadyKnown = [...pages.values()].flatMap(({ url }) => {
        const known = find(url);
        return known ? [{ url, ...known }] : [];
      });
      const newPages = [...pages.values()].filter(({ url }) => !find(url));
      if (newPages.length > 0 && waiting + newPages.length > MAX_WAITING_IMPORTS) {
        return { ok: false, code: "too_many_waiting", waiting };
      }
      const now = new Date().toISOString();
      const submissions = newPages.map(({ url, title }) =>
        buildRecipeSubmission(
          {
            rawText: url,
            sourceUrl: url,
            sourceTitle: title,
            submittedBy,
            note: `Bestilt av repo-eier (melding ${orderMessageId}).`,
          },
          { id: newSubmissionId(url), now },
        ),
      );
      const result = await submitRecipes(submissions, {
        reason: "Bestilte oppskrifter i innboksen.",
        requestedBy: `${submittedBy} (submit_recipe_links)`,
      });
      if (!result) return { ok: false, code: "unavailable" };
      const describe = ({ id, sourceUrl }: (typeof submissions)[number]) => ({
        url: sourceUrl ?? "",
        submissionId: id,
      });
      return {
        ok: true,
        submitted: result.saved.map(describe),
        alreadyKnown: [
          ...alreadyKnown,
          // Et samtidig kall for den samme siden kom først.
          ...result.existing.map((submission) => ({
            ...describe(submission),
            state: "waiting_for_intake" as const,
            candidate: null,
          })),
        ],
        failed: result.failed.map(({ sourceUrl }) => sourceUrl ?? ""),
        run: result.run,
      };
    },
  };
}
