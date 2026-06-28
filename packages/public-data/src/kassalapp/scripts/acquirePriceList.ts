/**
 * Batch-innhenting av pris fra Kassalapp for ingrediensene i de PUBLISERTE oppskriftene.
 *
 *   pnpm --filter @etisk-mat/public-data acquire-kassalapp-pricelist [--dry-run]
 *
 * Leser den kuraterte mappingen (`ingredientMap.ts`), henter tetthet/gram-per-stykk fra
 * Matvaretabellen-ingrediensen (én kilde til sannhet), og henter pris pr ingrediens:
 *   1. `productsByEan(pinnet EAN)` – stabil produktidentitet, ferske priser fra flere butikker.
 *   2. fallback `searchProducts(search)` filtrert på `match` hvis EAN-oppslaget ikke gir treff.
 * Hvert konverterbart treff regnes om til NOK/kg (`productToPricePerKg` + `resolveProductWeight`);
 * vi velger DETERMINISTISK den laveste gyldige NOK/kg (beste tilgjengelige pris) og skriver en
 * snapshot-rad. Rate-limit-vennlig (pause mellom ingredienser; gratis-tier = 60 req/min).
 *
 * Uten API-nøkkel/egress gjør skriptet INGEN kall: det forklarer hva som mangler og avslutter rent.
 * Fabrikkerer ALDRI priser – ingredienser uten konverterbart treff utelates (ærlig lavere dekning).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  readApiToken,
  searchProducts,
  productsByEan,
  currentPriceNok,
  type KassalappProduct,
} from "../api";
import { productToPricePerKg, resolveProductWeight } from "../price";
import { KASSALAPP_INGREDIENT_MAP, type KassalappIngredientMapping } from "../ingredientMap";
import { computePriceBand, type PriceBand } from "../priceBand";
import type { KassalappPriceSelectionRow } from "../priceList";

/**
 * Global eksklusjon fra «typisk spenn»-grunnlaget. Økologisk/premium holdes utenfor (repo-eier-valg).
 * I tillegg utelukker vi tydelig bearbeidede former/sammensatte produkter og barnemat/snacks som ofte
 * sniker seg inn på et råvare-søk og forvrenger kr/kg (f.eks. «stappe», «6mnd», kjente barnemat-merker).
 */
const GLOBAL_BAND_EXCLUDE = [
  "økologisk",
  "organic",
  "øko ",
  "demeter",
  "biodynamisk",
  "premium",
  "luksus",
  "gourmet",
  "stappe",
  "mos",
  "puré av",
  "suppe",
  "grøt",
  "smoothie",
  "puffs",
  "puffer",
  "snack",
  "baby",
  "ellas",
  "semper",
  "nestle",
  "nestlé",
  "lillego",
];

/** Bredere navnefilter for båndet: `match` uten størrelses-token (beholder form-ord som «siktet»/«knuste»). */
function bandMatchOf(match: string): string {
  return match
    .replace(/\b\d+(?:[.,]\d+)?\s*(kg|g|hg|mg|l|dl|cl|ml|stk|pk)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const SELECTION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "kassalapp-price-selection.json",
);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const round2 = (n: number) => Math.round(n * 100) / 100;

const ingredientById = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));

interface Candidate {
  row: KassalappPriceSelectionRow;
}

/** Regner ett produkt om til en kandidat-rad (NOK/kg), eller undefined hvis det ikke lar seg gjøre. */
function toCandidate(
  m: KassalappIngredientMapping,
  product: KassalappProduct,
  density: number | undefined,
  gpp: number | undefined,
  retrievedAt: string,
): Candidate | undefined {
  const rw = resolveProductWeight({
    weight: product.weight,
    weightUnit: product.weight_unit,
    name: product.name,
  });
  if (!rw) return undefined;
  const price = productToPricePerKg(
    { currentPrice: currentPriceNok(product), weight: rw.weight, weightUnit: rw.unit },
    { densityGramPerMl: density, gramPerPiece: gpp },
  );
  if (!price.ok) return undefined;
  return {
    row: {
      ingredientId: m.ingredientId,
      ean: product.ean ?? m.ean,
      productName: product.name,
      store: product.store?.name ?? null,
      nokPerKg: round2(price.nokPerKg),
      currency: "NOK",
      sourcePrice: currentPriceNok(product) ?? null,
      packageWeight: rw.weight,
      packageUnit: rw.unit,
      weightSource: rw.source,
      basis: price.basis,
      url: product.url ?? null,
      retrievedAt,
    },
  };
}

async function collectCandidates(
  m: KassalappIngredientMapping,
  retrievedAt: string,
): Promise<Candidate[]> {
  const ingredient = ingredientById.get(m.ingredientId);
  const density = ingredient?.densityGramPerMl;
  const gpp = ingredient?.gramPerPiece;
  const candidates: Candidate[] = [];

  // 1) Pinnet EAN – stabil identitet, flere butikker.
  for (const product of await productsByEan(m.ean)) {
    const c = toCandidate(m, product, density, gpp, retrievedAt);
    if (c) candidates.push(c);
  }
  // 2) Fallback: søk + navnefilter, kun hvis EAN-oppslaget ikke ga noe konverterbart.
  if (candidates.length === 0) {
    await sleep(1100);
    const needle = m.match.toLowerCase();
    for (const product of await searchProducts(m.search)) {
      if (!product.name.toLowerCase().includes(needle)) continue;
      const c = toCandidate(m, product, density, gpp, retrievedAt);
      if (c) candidates.push(c);
    }
  }
  return candidates;
}

/** Samler kr/kg for sammenlignbare HVERDAGSvarer (samme form, uten økologisk/premium) til båndet. */
async function collectBandValues(m: KassalappIngredientMapping): Promise<number[]> {
  const ingredient = ingredientById.get(m.ingredientId);
  const density = ingredient?.densityGramPerMl;
  const gpp = ingredient?.gramPerPiece;
  const needle = bandMatchOf(m.match);
  const excludes = [...GLOBAL_BAND_EXCLUDE, ...(m.exclude ?? [])];
  const values: number[] = [];
  for (const product of await searchProducts(m.search)) {
    const name = product.name.toLowerCase();
    if (!name.includes(needle)) continue;
    if (excludes.some((ex) => name.includes(ex))) continue;
    const rw = resolveProductWeight({
      weight: product.weight,
      weightUnit: product.weight_unit,
      name: product.name,
    });
    if (!rw) continue;
    const price = productToPricePerKg(
      { currentPrice: currentPriceNok(product), weight: rw.weight, weightUnit: rw.unit },
      { densityGramPerMl: density, gramPerPiece: gpp },
    );
    if (price.ok) values.push(round2(price.nokPerKg));
  }
  return values;
}

async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");

  if (readApiToken() === undefined) {
    console.log(
      [
        "BLOKKERT: Kassalapp-innhenting krever to ting (repo-eier-/miljø-handlinger):",
        "  1. Legg kassal.app i kjøremiljøets egress-allowlist (Claude Code på web – miljøoppsett).",
        "  2. Sett KASSALAPP_API_TOKEN=<bearer-token> i .env lokalt og som GitHub-secret.",
        "Kjør på nytt når begge er på plass. Ingen priser er hentet.",
      ].join("\n"),
    );
    return 0;
  }

  const rows: KassalappPriceSelectionRow[] = [];
  const missing: string[] = [];
  for (const m of KASSALAPP_INGREDIENT_MAP) {
    const retrievedAt = new Date().toISOString();
    try {
      const candidates = await collectCandidates(m, retrievedAt);
      if (candidates.length === 0) {
        missing.push(m.ingredientId);
        console.log(
          `  – ${m.ingredientId}: ingen konverterbare treff (EAN ${m.ean} / «${m.search}»).`,
        );
      } else {
        // Hovedtall: laveste gyldige NOK/kg for det kuraterte produktet (deterministisk).
        candidates.sort((a, b) => a.row.nokPerKg - b.row.nokPerKg);
        const best = candidates[0]!.row;
        // Typisk spenn: trimmet bånd fra sammenlignbare hverdagsvarer (ekskl. økologisk/premium).
        // Båndet er VALGFRITT – en transient feil her (f.eks. 429) skal degradere til «uten spenn»,
        // ikke droppe det gyldige hovedtallet vi allerede har for ingrediensen.
        let band: PriceBand | undefined;
        try {
          await sleep(1100);
          band = computePriceBand(await collectBandValues(m), best.nokPerKg);
        } catch (error) {
          console.log(
            `    (spenn hoppet over for ${m.ingredientId}: ${error instanceof Error ? error.message : error})`,
          );
        }
        if (band) {
          best.nokPerKgLow = band.low;
          best.nokPerKgHigh = band.high;
          best.bandSampleSize = band.sampleSize;
        }
        rows.push(best);
        console.log(
          `  ✓ ${m.ingredientId}: ${best.nokPerKg} kr/kg` +
            (band ? ` (typisk ${band.low}–${band.high}, n=${band.sampleSize})` : " (uten spenn)") +
            ` – ${best.productName} (${best.store ?? "?"}).`,
        );
      }
    } catch (error) {
      missing.push(m.ingredientId);
      console.log(
        `  ! ${m.ingredientId}: feil – ${error instanceof Error ? error.message : error}`,
      );
    }
    await sleep(1100); // ~55 req/min, godt innenfor 60/min-grensen
  }

  rows.sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
  console.log(`\nFikk pris for ${rows.length}/${KASSALAPP_INGREDIENT_MAP.length} ingredienser.`);
  if (missing.length > 0) console.log(`Uten pris (utelatt): ${missing.join(", ")}.`);

  if (dryRun) {
    console.log("TØRRKJØRING – ingenting skrevet.");
    return 0;
  }
  mkdirSync(dirname(SELECTION_PATH), { recursive: true });
  writeFileSync(SELECTION_PATH, `${JSON.stringify(rows, null, 2)}\n`, "utf8");
  console.log(`Skrev ${SELECTION_PATH}. Husk å committe fixtures/.`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(
      "Kassalapp prisliste-innhenting feilet:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  });
