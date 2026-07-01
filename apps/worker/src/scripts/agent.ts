import { existsSync } from "node:fs";
import path from "node:path";
import {
  handleGapFillApprove,
  handleGapFillList,
  handleGapFillStart,
  handleGapFillSubmit,
  handleSubstitutionsStart,
  handleSubstitutionsStartFromRecipe,
  handleSubstitutionsSubmit,
  handleWelfareSourceList,
  handleWelfareSourceStart,
  handleWelfareSourceSubmit,
} from "../pipeline/agentSuggestCli";

/**
 * Agent-CLI (ADR 0140): Routine-håndtrykk for de FRAKOBLEDE forslags-workflowene – får dem til å kjøre
 * mot en modell uten API-nøkkel (Claude Code-Routine på abonnement, ADR 0053). Speiler `pnpm pipeline`.
 *
 *   pnpm agent welfare-source start  --ingredient <id> [--name <navn>] [--category <kat>] [--description <tekst>]
 *   pnpm agent welfare-source submit --ingredient <id> [--dry-run]
 *   pnpm agent substitutions  start  --input <ctx.json> --key <key>
 *   pnpm agent substitutions  submit --key <key>
 *
 * Håndtrykket: `start` skriver den versjonerte prompten til en fil, Routinen svarer med KUN JSON i
 * svar-fila, og `submit` mater svaret gjennom workflowen via en ekko-ModelClient (samme validering +
 * provenance som en direkte API-klient). Datakatalogen er data/pipeline/ (overstyr med PIPELINE_DATA_DIR).
 */

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 10; i += 1) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(
    "Fant ikke repo-roten (pnpm-workspace.yaml). Kjør fra repoet eller sett PIPELINE_DATA_DIR.",
  );
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const USAGE = [
  "Bruk:",
  "  pnpm agent welfare-source list",
  "  pnpm agent welfare-source start  --ingredient <id> [--name <navn>] [--category <kat>] [--description <tekst>]",
  "  pnpm agent welfare-source submit --ingredient <id> [--dry-run]",
  "  pnpm agent substitutions  start  --recipe <id> [--key <key>]   (bygger kontekst fra oppskriften)",
  "  pnpm agent substitutions  start  --input <ctx.json> --key <key>   (håndskrevet kontekst)",
  "  pnpm agent substitutions  submit --key <key>",
  "  pnpm agent gap-fill       list",
  "  pnpm agent gap-fill       start   --ingredient <id> --dimension <nutrition|environment|price|welfare>",
  "  pnpm agent gap-fill       submit  --ingredient <id> --dimension <dim>",
  "  pnpm agent gap-fill       approve --ingredient <id> --dimension <dim>   (materialisér + lukk hint)",
].join("\n");

async function main(): Promise<number> {
  const baseDir =
    process.env.PIPELINE_DATA_DIR ?? path.join(findRepoRoot(process.cwd()), "data", "pipeline");
  const workflow = process.argv[2];
  const action = process.argv[3];
  const dryRun = process.argv.includes("--dry-run");

  if (workflow === "welfare-source") {
    if (action === "list") {
      const result = await handleWelfareSourceList(baseDir);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    const ingredient = arg("ingredient");
    if (!ingredient) {
      console.error("Mangler --ingredient <id>.\n" + USAGE);
      return 1;
    }
    if (action === "start") {
      const result = await handleWelfareSourceStart(ingredient, baseDir, {
        ...(arg("name") ? { name: arg("name") } : {}),
        ...(arg("category") ? { category: arg("category") } : {}),
        ...(arg("description") ? { description: arg("description") } : {}),
      });
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    if (action === "submit") {
      const result = await handleWelfareSourceSubmit(ingredient, baseDir, { dryRun });
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    console.error("Ukjent handling. Bruk «list», «start» eller «submit».\n" + USAGE);
    return 1;
  }

  if (workflow === "substitutions") {
    if (action === "start") {
      const recipe = arg("recipe");
      const input = arg("input");
      if (recipe) {
        const result = await handleSubstitutionsStartFromRecipe(recipe, arg("key") ?? recipe, baseDir);
        console.log(result.message);
        return result.ok ? 0 : 1;
      }
      const key = arg("key");
      if (!input || !key) {
        console.error("Mangler --recipe <id>, eller --input <ctx.json> + --key <key>.\n" + USAGE);
        return 1;
      }
      const result = await handleSubstitutionsStart(input, key, baseDir);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    if (action === "submit") {
      const key = arg("key");
      if (!key) {
        console.error("Mangler --key <key>.\n" + USAGE);
        return 1;
      }
      const result = await handleSubstitutionsSubmit(key, baseDir, { dryRun });
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    console.error("Ukjent handling. Bruk «start» eller «submit».\n" + USAGE);
    return 1;
  }

  if (workflow === "gap-fill") {
    if (action === "list") {
      const result = await handleGapFillList();
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    const ingredient = arg("ingredient");
    const dimension = arg("dimension");
    if (!ingredient || !dimension) {
      console.error("Mangler --ingredient <id> og/eller --dimension <dim>.\n" + USAGE);
      return 1;
    }
    if (action === "start") {
      const result = await handleGapFillStart(ingredient, dimension, baseDir);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    if (action === "submit") {
      const result = await handleGapFillSubmit(ingredient, dimension, baseDir);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    if (action === "approve") {
      const result = await handleGapFillApprove(ingredient, dimension, baseDir);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }
    console.error("Ukjent handling. Bruk «list», «start», «submit» eller «approve».\n" + USAGE);
    return 1;
  }

  console.error(
    "Ukjent workflow. Bruk «welfare-source», «substitutions» eller «gap-fill».\n" + USAGE,
  );
  return 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Agent-CLI feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
