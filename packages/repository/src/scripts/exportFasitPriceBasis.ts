/**
 * Eksporterer prisgrunnlaget for den uavhengige fasiten (issue #628): de gjeldende versjonerte
 * prisradene (`ingredient_price_snapshots`, ADR 0177) til `docs/scoring/fasit/grunnlag/prisrader.json`.
 * Fasittesten legger radene foran det committede Kassalapp-snapshotet, slik live-appen gjør, så testen
 * ser samme pris som appen.
 *
 * KUN LESING mot databasen; skriver bare fila i repoet, og bare når radene er endret.
 *
 *   pnpm fasit:prisgrunnlag            # oppdater fila
 *   pnpm fasit:prisgrunnlag -- --sjekk # bare sjekk; avslutter med feil hvis fila er utdatert
 *
 * Krever SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY i miljøet (logges aldri).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FasitPriceBasis,
  buildFasitPriceBasis,
  diffFasitPriceBasis,
  type FasitPriceBasisDiff,
} from "@etisk-mat/domain";
import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseIngredientPriceSnapshotRepository } from "../supabase/ingredientPriceSnapshotRepository";

const BASIS_PATH = fileURLToPath(
  new URL("../../../../docs/scoring/fasit/grunnlag/prisrader.json", import.meta.url),
);
const SOURCE =
  "Gjeldende rader i ingredient_price_snapshots (DEV-databasen), eksportert med pnpm fasit:prisgrunnlag";

function describeDiff(diff: FasitPriceBasisDiff): string {
  const parts = [
    diff.added.length > 0 ? `ny pris: ${diff.added.join(", ")}` : "",
    diff.changed.length > 0 ? `ny prisversjon: ${diff.changed.join(", ")}` : "",
    diff.removed.length > 0 ? `ikke lenger pris: ${diff.removed.join(", ")}` : "",
  ].filter(Boolean);
  return parts.join("; ");
}

async function main(): Promise<void> {
  const checkOnly = process.argv.includes("--sjekk");
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Mangler SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY i miljøet. Ingenting er gjort.");
    process.exitCode = 1;
    return;
  }

  const client = createSupabaseServerClient({ url, serviceRoleKey: key });
  const current =
    await SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client).listCurrent();
  const committed = existsSync(BASIS_PATH)
    ? FasitPriceBasis.parse(JSON.parse(readFileSync(BASIS_PATH, "utf8"))).snapshots
    : [];
  const diff = diffFasitPriceBasis(committed, current);
  const changed = diff.added.length + diff.changed.length + diff.removed.length > 0;

  if (!changed) {
    console.log(`Prisgrunnlaget er gjeldende (${current.length} rader).`);
    return;
  }
  if (checkOnly) {
    console.error(
      `Prisgrunnlaget er utdatert (${describeDiff(diff)}). Kjør pnpm fasit:prisgrunnlag.`,
    );
    process.exitCode = 1;
    return;
  }
  const basis = buildFasitPriceBasis(current, new Date().toISOString(), SOURCE);
  writeFileSync(BASIS_PATH, `${JSON.stringify(basis, null, 2)}\n`);
  console.log(`Oppdaterte prisgrunnlaget (${describeDiff(diff)}). ${current.length} rader.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
