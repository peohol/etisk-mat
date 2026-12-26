/**
 * Eksporterer databasegrunnlaget for den uavhengige fasiten til `docs/scoring/fasit/grunnlag/`:
 * - `pris`: de gjeldende versjonerte prisradene (`ingredient_price_snapshots`, issue #628)
 * - `klima`: klimabevisene skåringen bruker (`ingredient_admin_evidence`, issue #635)
 * Fasittesten legger dem foran de committede filene, slik live-appen gjør, så testen ser samme pris og
 * klima som appen. To filer, så pris og klima kan oppdateres hver for seg.
 *
 * KUN LESING mot databasen; skriver bare fila i repoet, og bare når innholdet er endret.
 *
 *   pnpm fasit:prisgrunnlag             # oppdater prisene
 *   pnpm fasit:klimagrunnlag            # oppdater klimabevisene
 *   pnpm fasit:klimagrunnlag -- --sjekk # bare sjekk; avslutter med feil hvis fila er utdatert
 *
 * Krever SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY i miljøet (logges aldri).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FasitClimateBasis,
  FasitPriceBasis,
  buildFasitClimateBasis,
  buildFasitPriceBasis,
  diffFasitClimateBasis,
  diffFasitPriceBasis,
  relevantDbAdminEvidence,
  type FasitBasisDiff,
} from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseIngredientAdminEvidenceRepository } from "../supabase/ingredientAdminEvidenceRepository";
import { SupabaseIngredientPriceSnapshotRepository } from "../supabase/ingredientPriceSnapshotRepository";

const BASIS_DIR = new URL("../../../../docs/scoring/fasit/grunnlag/", import.meta.url);

interface LoadedBasis {
  /** Forskjellen mellom fila i repoet og databasen. */
  diff: FasitBasisDiff;
  /** Antall gjeldende rader i databasen. */
  count: number;
  /** Nytt innhold til fila. */
  build: (exportedAt: string) => unknown;
}

interface BasisKind {
  file: string;
  /** «Prisgrunnlaget», til meldingene. */
  name: string;
  command: string;
  /** `committed` er innholdet i fila, eller undefined når fila ikke finnes. */
  load: (client: SupabaseClient, committed: unknown) => Promise<LoadedBasis>;
}

const KINDS: Record<string, BasisKind> = {
  pris: {
    file: "prisrader.json",
    name: "Prisgrunnlaget",
    command: "pnpm fasit:prisgrunnlag",
    async load(client, committed) {
      const current =
        await SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client).listCurrent();
      const before = committed === undefined ? [] : FasitPriceBasis.parse(committed).snapshots;
      return {
        diff: diffFasitPriceBasis(before, current),
        count: current.length,
        build: (exportedAt) =>
          buildFasitPriceBasis(
            current,
            exportedAt,
            "Gjeldende rader i ingredient_price_snapshots (DEV-databasen), eksportert med pnpm fasit:prisgrunnlag",
          ),
      };
    },
  },
  klima: {
    file: "klimabevis.json",
    name: "Klimagrunnlaget",
    command: "pnpm fasit:klimagrunnlag",
    async load(client, committed) {
      const current =
        await SupabaseIngredientAdminEvidenceRepository.fromSupabaseClient(client).list();
      const before = committed === undefined ? [] : FasitClimateBasis.parse(committed).evidence;
      return {
        diff: diffFasitClimateBasis(before, current),
        count: relevantDbAdminEvidence(current).length,
        build: (exportedAt) =>
          buildFasitClimateBasis(
            current,
            exportedAt,
            "Klimabevisene skåringen bruker fra ingredient_admin_evidence (DEV-databasen), eksportert med pnpm fasit:klimagrunnlag",
          ),
      };
    },
  },
};

function describeDiff(diff: FasitBasisDiff): string {
  return [
    diff.added.length > 0 ? `ny: ${diff.added.join(", ")}` : "",
    diff.changed.length > 0 ? `endret: ${diff.changed.join(", ")}` : "",
    diff.removed.length > 0 ? `fjernet: ${diff.removed.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

async function main(): Promise<void> {
  const kind = KINDS[process.argv[2] ?? ""];
  if (!kind) {
    console.error(`Oppgi hvilket grunnlag som skal eksporteres: ${Object.keys(KINDS).join(", ")}.`);
    process.exitCode = 1;
    return;
  }
  const checkOnly = process.argv.includes("--sjekk");
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Mangler SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY i miljøet. Ingenting er gjort.");
    process.exitCode = 1;
    return;
  }

  const path = fileURLToPath(new URL(kind.file, BASIS_DIR));
  const committed: unknown = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
  const { diff, count, build } = await kind.load(
    createSupabaseServerClient({ url, serviceRoleKey: key }),
    committed,
  );
  const changed = diff.added.length + diff.changed.length + diff.removed.length > 0;

  if (committed !== undefined && !changed) {
    console.log(`${kind.name} er gjeldende (${count} rader).`);
    return;
  }
  if (checkOnly) {
    console.error(`${kind.name} er utdatert (${describeDiff(diff)}). Kjør ${kind.command}.`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(path, `${JSON.stringify(build(new Date().toISOString()), null, 2)}\n`);
  console.log(`Oppdaterte ${kind.name.toLowerCase()} (${describeDiff(diff)}). ${count} rader.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
