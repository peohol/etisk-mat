import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AgentRole } from "@etisk-mat/domain";
import { generateAgentKey, hashAgentKey } from "./auth";

/**
 * Utsteder en agentnøkkel (ADR 0177). Utstedelse er en ny fullmakt og krever repo-eiers ja.
 *
 *   pnpm --filter @etisk-mat/agent-api run ny-nokkel -- --label "Kunnskap tråd" --role kunnskap \
 *     --fil /mnt/project-files/.hemmelig/etisk-mat-agent.nokkel
 *
 * Nøkkelen skrives KUN til fila (rettigheter 600) og aldri til terminalen. Det som skrives ut er
 * SQL-en som registrerer hashen; den legges i en migrasjon slik at utstedelsen er sporbar i git.
 */

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

export function keyRegistrationSql(label: string, role: AgentRole, keyHash: string): string {
  const escapedLabel = label.replace(/'/g, "''");
  return (
    "insert into agent_keys (label, role, key_hash)\n" +
    `values ('${escapedLabel}', '${role}', '${keyHash}')\n` +
    "on conflict (key_hash) do nothing;"
  );
}

function main(): void {
  const label = arg("label");
  const role = AgentRole.parse(arg("role"));
  const file = arg("fil");
  if (!label || !file) throw new Error("Bruk: --label <navn> --role <rolle> --fil <sti>");
  if (existsSync(file)) throw new Error(`Fila finnes allerede: ${file}. Velg en annen sti.`);
  mkdirSync(path.dirname(file), { recursive: true });
  const key = generateAgentKey();
  writeFileSync(file, `${key}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  process.stdout.write(
    `Nøkkel skrevet til ${file}.\n\n${keyRegistrationSql(label, role, hashAgentKey(key))}\n`,
  );
}

if (process.argv[1]?.endsWith("issueKey.ts")) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
