import { existsSync } from "node:fs";
import path from "node:path";
import {
  handleWelfareSourceList,
  handleWelfareSourceStart,
  handleWelfareSourceSubmit,
} from "../pipeline/agentSuggestCli";

/**
 * Agent-CLI (ADR 0140): fil-håndtrykk for kildedyr-klassifiseringen, så utføreren kan svare uten
 * API-nøkkel (ADR 0053). Speiler `pnpm pipeline`. Hull ellers fylles av agentkøen (ADR 0177).
 *
 *   pnpm agent welfare-source start  --ingredient <id> [--name <navn>] [--category <kat>] [--description <tekst>]
 *   pnpm agent welfare-source submit --ingredient <id> [--dry-run]
 *
 * Håndtrykket: `start` skriver den versjonerte prompten til en fil, utføreren svarer med KUN JSON i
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

  console.error("Ukjent workflow. Bruk «welfare-source».\n" + USAGE);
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
