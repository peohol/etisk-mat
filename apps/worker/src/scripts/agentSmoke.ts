import { appendFileSync } from "node:fs";
import { PROMPT_VERSIONS } from "@etisk-mat/prompts";
import { standardizeRecipe } from "../workflows";
import {
  DEFAULT_ANTHROPIC_MODEL,
  createAnthropicModelClient,
} from "../modelClient/anthropicModelClient";

/**
 * Røyktest av Anthropic-adapteren (ADR 0050): kjører ÉN standardize-recipe-omgang mot Claude-API-et
 * og rapporterer resultatet. Verifiserer at nøkkel + adapter + modell + valideringspipeline henger
 * sammen – IKKE promptkvalitet (en `needs_review` betyr at tilkoblingen virker, men at modell-output
 * ikke validerte mot Recipe-skjemaet ennå).
 *
 * Standard er DRY-RUN: ingen API-kall, ingen kostnad. Ett ekte kall (koster penger) krever eksplisitt
 * AGENT_SMOKE_RUN=true (eller --run). Lagrer ingenting, publiserer ingenting, logger aldri nøkkelen.
 */

const SAMPLE_INPUT = {
  rawRecipeText: [
    "Havregrøt til én person:",
    "1 dl havregryn, 2 dl vann, en klype salt.",
    "Kok opp vann med salt, rør inn havregrynene og la småkoke i 3 minutter under omrøring.",
  ].join("\n"),
  sourceDescription:
    "Manuelt skrevet eksempeltekst KUN for røyktest av modell-adapteren (manual_entry; ingen ekstern kilde, skal aldri publiseres).",
};

function appendStepSummary(markdown: string): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${markdown}\n`);
  }
}

async function main(): Promise<number> {
  const model = process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL;
  const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
  const shouldRun = process.env.AGENT_SMOKE_RUN === "true" || process.argv.includes("--run");

  console.log("Agent-røyktest (Anthropic-adapter, ADR 0050)");
  console.log(`  Modell:         ${model}`);
  console.log(`  Prompt:         ${PROMPT_VERSIONS.recipeStandardization}`);
  console.log(`  API-nøkkel:     ${hasKey ? "til stede (logges aldri)" : "MANGLER"}`);
  console.log(
    `  Modus:          ${shouldRun ? "EKTE KJØRING (ett betalt modellkall)" : "dry-run"}`,
  );

  if (!shouldRun) {
    console.log("");
    console.log("Dry-run: ingen API-kall gjøres og ingenting koster penger.");
    console.log("Kjør ett ekte modellkall med: AGENT_SMOKE_RUN=true pnpm agent:smoke");
    appendStepSummary("## Agent-røyktest\n\nDry-run – ingen modellkall gjort.");
    return 0;
  }

  if (!hasKey) {
    console.error(
      "ANTHROPIC_API_KEY mangler. Legg nøkkelen i .env lokalt eller som GitHub-secret (miljøet «development»).",
    );
    appendStepSummary("## Agent-røyktest ❌\n\nANTHROPIC_API_KEY mangler i miljøet.");
    return 1;
  }

  const client = createAnthropicModelClient();
  const startedAt = Date.now();
  const result = await standardizeRecipe(SAMPLE_INPUT, client);
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  const run = result.run;
  console.log("");
  console.log(`Status:           ${run.status} (${seconds} s)`);
  console.log(`Modell (svarte):  ${run.modelRef?.provider ?? "?"}/${run.modelRef?.name ?? "?"}`);

  const validationErrors = run.outputs[0]?.validationErrors ?? [];
  const lines: string[] = [
    "## Agent-røyktest (Anthropic)",
    "",
    `- Status: **${run.status}** (${seconds} s)`,
    `- Modell: \`${run.modelRef?.name ?? model}\``,
    `- Prompt: \`${PROMPT_VERSIONS.recipeStandardization}\``,
  ];

  if (run.status === "succeeded" && result.data) {
    console.log(
      `Oppskrift:        «${result.data.title}» (${result.data.ingredients.length} ingredienser)`,
    );
    console.log(
      "Tolkning: tilkobling, adapter og validering virker – output validerte mot Recipe-skjemaet.",
    );
    lines.push(
      `- Resultat: «${result.data.title}» (${result.data.ingredients.length} ingredienser)`,
      "- Tolkning: ✅ nøkkel + adapter + modell + validering virker ende til ende.",
    );
  } else if (run.status === "needs_review") {
    console.log(
      "Tolkning: tilkoblingen VIRKER (modellen svarte), men output validerte ikke mot skjemaet.",
    );
    console.log(
      "Det er forventet inntil promptene er beriket med skjemadetaljer – neste steg i TODO.md.",
    );
    for (const error of validationErrors) {
      console.log(`  Valideringsfeil: ${error.slice(0, 1500)}`);
    }
    lines.push(
      "- Tolkning: ⚠️ tilkoblingen virker (modellen svarte), men output validerte ikke mot Recipe-skjemaet.",
      "  Forventet inntil promptene beriket med skjemadetaljer (neste steg).",
      ...(validationErrors.length
        ? [
            "",
            "<details><summary>Valideringsfeil</summary>",
            "",
            "```",
            validationErrors.join("\n").slice(0, 3000),
            "```",
            "</details>",
          ]
        : []),
    );
  } else {
    console.error(`Feil: ${run.errors.join("; ")}`);
    console.error("Tolkning: modellkallet feilet (nøkkel/nett/modell). Sjekk feilmeldingen over.");
    lines.push(
      `- Feil: ${run.errors.join("; ").slice(0, 1500)}`,
      "- Tolkning: ❌ modellkallet feilet – sjekk API-nøkkelen og feilmeldingen.",
    );
  }

  appendStepSummary(lines.join("\n"));
  return run.status === "failed" ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Uventet feil i røyktesten:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
