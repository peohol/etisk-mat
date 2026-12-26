/**
 * Innhentings-/beredskapsskript for pris fra Kassalapp.
 *
 *   pnpm --filter @etisk-mat/public-data acquire-kassalapp-price \
 *     --ingredient-id ing-mvt-melk --ean 7038010009457 \
 *     [--density 1.03] [--gram-per-piece 60] [--dry-run]
 *
 * Kjenner du ikke strekkoden, viser `--name "lettmelk"` i stedet for `--ean` treffene med strekkode, uten å
 * lagre noe: en pris lagres bare for en vare noen har valgt.
 *
 * Uten API-nøkkel (KASSALAPP_API_TOKEN) eller egress til kassal.app gjør skriptet INGEN kall: det
 * forklarer hva repo-eier må gjøre, og avslutter rent. Med nøkkel henter det produkter, regner om til
 * NOK/kg og bygger et `price`-bevis (skriver det ut + appender til en prisliste). Fabrikkerer ALDRI priser.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  readApiToken,
  searchProducts,
  productsByEan,
  currentPriceNok,
  type KassalappProduct,
} from "../api";
import { productPricePerKg, withSharedPackageSize, type PricePerKgContext } from "../price";
import { buildKassalappPriceEvidence } from "../evidence";
import { KASSALAPP_PRICE_DENYLIST } from "../priceDenylist";

const SELECTION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "kassalapp-price-selection.json",
);

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}
function numArg(name: string): number | undefined {
  const raw = arg(name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

async function main(): Promise<number> {
  const ingredientId = arg("ingredient-id");
  const name = arg("name");
  const ean = arg("ean");
  const dryRun = process.argv.includes("--dry-run");
  const ctx: PricePerKgContext = {
    ...(numArg("density") !== undefined ? { densityGramPerMl: numArg("density") } : {}),
    ...(numArg("gram-per-piece") !== undefined ? { gramPerPiece: numArg("gram-per-piece") } : {}),
  };

  if (readApiToken() === undefined) {
    console.log(
      [
        "BLOKKERT: Kassalapp-innhenting krever to ting (repo-eier-/miljø-handlinger):",
        "  1. Legg kassal.app i kjøremiljøets egress-allowlist (Claude Code på web – miljøoppsett).",
        "  2. Sett KASSALAPP_API_TOKEN=<bearer-token> i .env lokalt og som GitHub-secret.",
        "     Gratis-tilgangen er tiltenkt hobbybruk. Nøkkelen er en hemmelighet og committes ALDRI.",
        "",
        "Kjør på nytt når begge er på plass. Ingen priser er hentet.",
      ].join("\n"),
    );
    return 0;
  }
  if (ingredientId === undefined || (name === undefined && ean === undefined)) {
    console.error(
      'Bruk: acquire-kassalapp-price --ingredient-id <id> (--ean <strekkode> | --name "<søk>") [--density <g/ml>] [--gram-per-piece <g>] [--dry-run]',
    );
    return 1;
  }
  // Prisdenyliste (ADR 0139): vann o.l. prises aldri – avvis FØR nettverk, slik at dette
  // beredskapsskriptet ikke kan gjenskape den feilaktige flaskevannsraden (Codex P2).
  if (KASSALAPP_PRICE_DENYLIST.has(ingredientId)) {
    console.log(
      `${ingredientId} står på prisdenylisten (ADR 0139) – prises ikke fra Kassalapp ` +
        "(springvann er gratis; flaskevann er ikke en representativ råvarepris). Ingenting hentet.",
    );
    return 0;
  }

  if (ean === undefined) {
    const found = await searchProducts(name ?? "");
    console.log(
      `Fant ${found.length} treff for «${name}». Velg en vare og kjør på nytt med --ean:`,
    );
    for (const p of found) {
      console.log(`  ${p.ean ?? "(uten strekkode)"}  ${p.name} (${p.store?.name ?? "?"})`);
    }
    return 0;
  }
  const products: KassalappProduct[] = await productsByEan(ean);
  console.log(`Fant ${products.length} produkter for EAN ${ean}.`);

  let chosen: { product: KassalappProduct; nokPerKg: number; packageKg: number } | undefined;
  for (const product of withSharedPackageSize(ean, products)) {
    const price = productPricePerKg({ ...product, currentPrice: currentPriceNok(product) }, ctx);
    if (price.ok) {
      chosen = { product, nokPerKg: price.nokPerKg, packageKg: price.packageKg };
      const retrievedAt = new Date().toISOString();
      const evidence = buildKassalappPriceEvidence({ ingredientId, product, price, retrievedAt });
      console.log(
        `Valgt: ${product.name} → ${evidence.value} kr/kg (${product.store?.name ?? "?"}).`,
      );
      console.log(`  ${evidence.claim}`);

      if (!dryRun) {
        const list: Record<string, unknown>[] = existsSync(SELECTION_PATH)
          ? (JSON.parse(readFileSync(SELECTION_PATH, "utf8")) as Record<string, unknown>[])
          : [];
        const next = list.filter((e) => e.ingredientId !== ingredientId);
        // Samme rad-format som batch-runneren (validert av KassalappPriceSelection i priceList.ts).
        next.push({
          ingredientId,
          ean: product.ean ?? null,
          productName: product.name,
          store: product.store?.name ?? null,
          nokPerKg: Math.round(price.nokPerKg * 100) / 100,
          currency: "NOK",
          sourcePrice: currentPriceNok(product) ?? null,
          packageWeight: price.package.weight,
          packageUnit: price.package.unit,
          weightSource: price.package.source,
          basis: price.basis,
          url: product.url ?? null,
          retrievedAt,
        });
        next.sort((a, b) => String(a.ingredientId).localeCompare(String(b.ingredientId)));
        mkdirSync(dirname(SELECTION_PATH), { recursive: true });
        writeFileSync(SELECTION_PATH, `${JSON.stringify(next, null, 2)}\n`, "utf8");
        console.log(`Skrev ${SELECTION_PATH}. Husk å committe fixtures/.`);
      } else {
        console.log("TØRRKJØRING – ingenting skrevet.");
      }
      break;
    }
  }
  if (chosen === undefined) {
    console.error(
      "Fant ingen produkter med en pris som kunne regnes om til kr/kg (mangler pris/vekt/enhet, eller tetthet/gram-per-stykk for volum-/stykkvare).",
    );
    return 1;
  }
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Kassalapp-innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
