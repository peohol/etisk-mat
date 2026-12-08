import { existsSync, readFileSync } from "node:fs";

/**
 * CLI for Claude Code-tråder (ADR 0177): `pnpm kall <handling> ['<json>']`.
 *
 *   pnpm kall describe                       # hvilke handlinger nøkkelen din har, med skjema
 *   pnpm kall overview
 *   pnpm kall search '{"query":"feta"}'
 *   pnpm kall claim_task '{"kinds":["fill_gap"]}'
 *
 * Nøkkelen leses fra `ETISK_MAT_AGENT_KEY`, ellers fra fila i `ETISK_MAT_AGENT_KEY_FILE`
 * (standard: prosjektmappens `.hemmelig/etisk-mat-agent.nokkel`). Adressen fra `ETISK_MAT_AGENT_URL`.
 * Nøkkelen skrives aldri ut.
 */

const DEFAULT_KEY_FILE = "/mnt/project-files/.hemmelig/etisk-mat-agent.nokkel";
const DEFAULT_URL = "https://www.etiskmat.no/api/agent";

export function readAgentKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const direct = env.ETISK_MAT_AGENT_KEY?.trim();
  if (direct) return direct;
  const file = env.ETISK_MAT_AGENT_KEY_FILE ?? DEFAULT_KEY_FILE;
  return existsSync(file) ? readFileSync(file, "utf8").trim() || null : null;
}

export function parseCliArgs(argv: string[]): { action: string; input: unknown } {
  const [action, json] = argv;
  if (!action) throw new Error("Bruk: pnpm kall <handling> ['<json>'] (prøv: pnpm kall describe)");
  if (json === undefined) return { action, input: {} };
  try {
    return { action, input: JSON.parse(json) as unknown };
  } catch {
    throw new Error('Input må være gyldig JSON, f.eks. \'{"query":"feta"}\'.');
  }
}

async function main(): Promise<void> {
  const { action, input } = parseCliArgs(process.argv.slice(2));
  const key = readAgentKey();
  if (!key) {
    throw new Error(
      "Fant ingen agentnøkkel. Sett ETISK_MAT_AGENT_KEY eller legg nøkkelfila i prosjektmappen (.hemmelig/).",
    );
  }
  const url = process.env.ETISK_MAT_AGENT_URL ?? DEFAULT_URL;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ action, input }),
  });
  const text = await response.text();
  process.stdout.write(`${text}\n`);
  if (!response.ok) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("cli.ts")) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
