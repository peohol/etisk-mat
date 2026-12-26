import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { Recipe } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  POORE_NEMECEK_PRODUCT_NAMES,
  pooreNemecekProductByIngredientId,
  runEnvironmentAcquire,
} from "@etisk-mat/impact";
import {
  assessIngredientReadiness,
  describeHeldBack,
  type IngredientGap,
} from "./ingredientReadiness";
import { advanceCandidate, recipeBorrowedNutrition, type PipelineStores } from "./steps";
import { loadPipelineDbOverlay, withDbOverlay } from "./dbOverlay";
import {
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  loadCandidate,
} from "./fileStores";

/**
 * Admin-utfylling for tilbakeholdte oppskrifter (ADR 0095): `pnpm pipeline fill-in`.
 *
 *   --list                      lister tilbakeholdte kandidater (blocked_on_ingredients) + arbeidsliste.
 *   --candidate <id>            skriver en utfyllingsmal (work/<id>/fill-in.json) med hver hull-linje.
 *   --candidate <id> --apply    leser den utfylte mala, setter masse på oppskriftslinjene, og RE-INNTAR
 *                               kandidaten (blocked_on_ingredients → canonicalized) for ny kjøring.
 *
 * Dette trinnet (1/2) fyller MASSE på oppskriftslinja: `canonicalQuantity` (g/ml) + `canonicalUnit`
 * for `stk`-linjer uten kanonisk mengde (f.eks. «1 stk avokado ≈ 200 g»). Rationale er påkrevd og
 * legges på linjas `note` (sporbarhet). Miljø (P&N) og ernæring fylles IKKE her – de rapporteres i
 * mala, men krever egne mekanismer (ADR 0095: miljø kommer som trinn 2/2).
 */

export interface FillInResult {
  ok: boolean;
  message: string;
}

export interface FillInOptions {
  /** List tilbakeholdte kandidater (default når ingen candidate er gitt). */
  list?: boolean;
  /** Kandidat-id for mal-skriving / apply. */
  candidateId?: string;
  /** Bruk den utfylte mala og re-innta kandidaten. */
  apply?: boolean;
  now?: () => Date;
  createId?: () => string;
  /** Injiserbare stores (test); default: fil-baserte. */
  stores?: PipelineStores;
  /** Fixtures-katalog for P&N-miljømapping (test). Default: @etisk-mat/impact sin egen (delt). */
  impactFixturesDir?: string;
}

/**
 * Én rad i utfyllingsmala. `canonicalQuantity`/`canonicalUnit`/`rationale` er `null` til admin fyller
 * dem. Masse brukes bare når ALLE tre er satt (rationale er kildebegrunnelsen, ADR 0095).
 */
export const FillInEntry = z.object({
  ingredientId: z.string().min(1),
  name: z.string().min(1),
  /** Manglende kjernedimensjoner for denne linja («masse»/«ernæring»/«miljø»), kun informativt. */
  missing: z.array(z.string()),
  /** Kanonisk mengde for linja (g/ml). Fyll for «masse»-hull. */
  canonicalQuantity: z.number().positive().nullable().default(null),
  /** Kanonisk enhet. Oppgis sammen med canonicalQuantity. */
  canonicalUnit: z.enum(["g", "ml"]).nullable().default(null),
  /** P&N-produktnavn for miljø-mapping. Fyll for «miljø»-hull (velg fra pooreNemecekProductOptions). */
  pooreNemecekProduct: z.string().min(1).nullable().default(null),
  /** Kildebegrunnelse – PÅKREVD når du fyller inn en verdi (masse eller miljø). */
  rationale: z.string().min(1).nullable().default(null),
});
export type FillInEntry = z.infer<typeof FillInEntry>;

export const FillInTemplate = z.object({
  candidateId: z.string().min(1),
  recipeTitle: z.string().optional(),
  instructions: z.string().optional(),
  /** Gyldige P&N-produktnavn å velge mellom for miljø (informativt; ignoreres ved apply). */
  pooreNemecekProductOptions: z.array(z.string()).optional(),
  entries: z.array(FillInEntry),
});
export type FillInTemplate = z.infer<typeof FillInTemplate>;

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(baseDir, "work", candidateId, file);
}

const TEMPLATE_INSTRUCTIONS =
  "Fyll inn for hver linje som har et hull, og sett rationale (PÅKREVD når du fyller inn en verdi): " +
  "for «masse» → canonicalQuantity (tall) + canonicalUnit ('g'/'ml'), f.eks. 1 stk avokado ≈ 200 g; " +
  "for «miljø» → pooreNemecekProduct (velg ETT navn fra pooreNemecekProductOptions). Ernæring kan " +
  "ikke fylles her (krever Matvaretabellen-mapping). Kjør så: pnpm pipeline fill-in --candidate <id> --apply";

/** Bygger utfyllingsmala fra arbeidslista (gaps). Ren funksjon. */
export function buildFillInTemplate(
  candidateId: string,
  recipeTitle: string,
  gaps: readonly IngredientGap[],
): FillInTemplate {
  return {
    candidateId,
    recipeTitle,
    instructions: TEMPLATE_INSTRUCTIONS,
    pooreNemecekProductOptions: [...POORE_NEMECEK_PRODUCT_NAMES],
    entries: gaps.map((gap) => ({
      ingredientId: gap.ingredientId,
      name: gap.name,
      missing: gap.missing,
      canonicalQuantity: null,
      canonicalUnit: null,
      pooreNemecekProduct: null,
      rationale: null,
    })),
  };
}

export interface FillInApplyOutcome {
  /** Oppdatert oppskrift (validert). */
  recipe: Recipe;
  /** Linjer som faktisk fikk masse. */
  applied: {
    ingredientId: string;
    name: string;
    canonicalQuantity: number;
    canonicalUnit: string;
  }[];
  /** Ikke-blokkerende hopp (ufylte/ugyldige rader), som lesbare meldinger. */
  skipped: string[];
}

/**
 * Bruker masseverdiene fra mala på oppskriftslinjene. REN funksjon (muterer ikke inn-oppskriften):
 * for hver rad med både `canonicalQuantity`, `canonicalUnit` og `rationale` settes mengden på de
 * `stk`-linjene for ingrediensen som mangler kanonisk mengde, og rationale legges på `note`. Validerer
 * resultatet mot `Recipe`.
 */
export function applyMassFillIn(recipe: Recipe, template: FillInTemplate): FillInApplyOutcome {
  const applied: FillInApplyOutcome["applied"] = [];
  const skipped: string[] = [];
  const lines = recipe.ingredients.map((line) => ({ ...line }));

  for (const entry of template.entries) {
    const hasMass = entry.canonicalQuantity != null && entry.canonicalUnit != null;
    if (!hasMass) {
      if (entry.missing.includes("masse")) {
        skipped.push(`${entry.name}: masse ikke fylt (canonicalQuantity + canonicalUnit mangler).`);
      }
      continue;
    }
    if (entry.rationale == null) {
      skipped.push(
        `${entry.name}: hoppet over – rationale er påkrevd når du fyller inn en mengde.`,
      );
      continue;
    }
    // Sett bare på `stk`-linjer som mangler kanonisk mengde (deterministiske g/ml-linjer har den alt
    // og må stemme med omregningen – dem rører vi aldri).
    const targets = lines.filter(
      (line) =>
        line.ingredientId === entry.ingredientId &&
        line.displayUnit === "stk" &&
        line.canonicalQuantity === undefined &&
        line.unspecifiedQuantity !== true &&
        line.isGarnish !== true,
    );
    if (targets.length === 0) {
      skipped.push(
        `${entry.name} (${entry.ingredientId}): ingen stk-linje uten kanonisk mengde å sette mengde på.`,
      );
      continue;
    }
    for (const line of targets) {
      line.canonicalQuantity = entry.canonicalQuantity ?? undefined;
      line.canonicalUnit = entry.canonicalUnit ?? undefined;
      const note = `Admin-utfylling (ADR 0095): ${entry.rationale}`;
      line.note = line.note ? `${line.note} · ${note}` : note;
    }
    applied.push({
      ingredientId: entry.ingredientId,
      name: entry.name,
      canonicalQuantity: entry.canonicalQuantity!,
      canonicalUnit: entry.canonicalUnit!,
    });
  }

  const updated = validateOrThrow(Recipe, { ...recipe, ingredients: lines }, "Recipe");
  return { recipe: updated, applied, skipped };
}

export interface EnvFillInOutcome {
  /** Ingredienser som fikk en P&N-miljømapping. */
  acquired: { ingredientId: string; name: string; product: string }[];
  /** Ikke-blokkerende hopp (ufylte/ugyldige/allerede-mappede), som lesbare meldinger. */
  skipped: string[];
}

/**
 * Bruker miljø-verdiene fra mala: for hver rad med `pooreNemecekProduct` + `rationale` mappes
 * ingrediensen til P&N-produktet via `runEnvironmentAcquire` (SIDE-EFFEKT: skriver den delte
 * `@etisk-mat/impact`-fixturen, samme mekanisme som auto-innhentingen, ADR 0095). Validerer
 * produktnavnet mot {@link POORE_NEMECEK_PRODUCT_NAMES} og hopper trygt over ukjente/allerede-mappede
 * ingredienser i stedet for å kaste. `impactFixturesDir` injiseres i test.
 */
export function applyEnvironmentFillIn(
  template: FillInTemplate,
  impactFixturesDir?: string,
): EnvFillInOutcome {
  const acquired: EnvFillInOutcome["acquired"] = [];
  const skipped: string[] = [];

  for (const entry of template.entries) {
    const product = entry.pooreNemecekProduct;
    if (product == null) {
      if (entry.missing.includes("miljø")) {
        skipped.push(`${entry.name}: miljø ikke fylt (pooreNemecekProduct mangler).`);
      }
      continue;
    }
    if (entry.rationale == null) {
      skipped.push(
        `${entry.name}: miljø hoppet over – rationale er påkrevd når du fyller inn en verdi.`,
      );
      continue;
    }
    if (!POORE_NEMECEK_PRODUCT_NAMES.includes(product)) {
      skipped.push(
        `${entry.name}: ukjent P&N-produkt «${product}» – velg fra pooreNemecekProductOptions.`,
      );
      continue;
    }
    // Vokt mot dobbel-mapping: en allerede kuratert/auto-hentet ingrediens skal ikke få et duplikat.
    if (pooreNemecekProductByIngredientId.has(entry.ingredientId)) {
      skipped.push(`${entry.name}: har allerede en miljømapping – hopper over.`);
      continue;
    }
    try {
      const result = runEnvironmentAcquire({
        ingredientId: entry.ingredientId,
        name: entry.name,
        product,
        rationale: `Admin-utfylling (ADR 0095): ${entry.rationale}`,
        ...(impactFixturesDir ? { fixturesDir: impactFixturesDir } : {}),
      });
      if (result.status === "acquired") {
        acquired.push({ ingredientId: entry.ingredientId, name: entry.name, product });
      } else {
        skipped.push(`${entry.name}: ${result.message}`);
      }
    } catch (error) {
      skipped.push(
        `${entry.name}: kunne ikke mappe miljø (${error instanceof Error ? error.message : String(error)}).`,
      );
    }
  }

  return { acquired, skipped };
}

/** Lister tilbakeholdte kandidater med arbeidslista (lastError). */
async function listHeldBack(baseDir: string): Promise<FillInResult> {
  const candidates = await listCandidates(baseDir);
  const parked = candidates.filter((c) => c.status === "blocked_on_ingredients");
  if (parked.length === 0) {
    return { ok: true, message: "Ingen tilbakeholdte oppskrifter (blocked_on_ingredients)." };
  }
  const lines = parked.map(
    (c) =>
      `  - ${c.id}${c.recipeId ? ` (${c.recipeId})` : ""}: ${c.lastError ?? "(ingen arbeidsliste registrert)"}`,
  );
  return {
    ok: true,
    message:
      `${parked.length} tilbakeholdt(e) oppskrift(er):\n${lines.join("\n")}\n` +
      "  Neste: pnpm pipeline fill-in --candidate <id> (skriver utfyllingsmal til work/<id>/fill-in.json).",
  };
}

export async function handleFillIn(
  baseDir: string,
  options: FillInOptions = {},
): Promise<FillInResult> {
  await ensurePipelineDirs(baseDir);

  if (options.list || options.candidateId === undefined) {
    return listHeldBack(baseDir);
  }

  const candidateId = options.candidateId;
  const candidate = await loadCandidate(baseDir, candidateId);
  if (candidate.status !== "blocked_on_ingredients") {
    return {
      ok: false,
      message: `Kandidaten har status «${candidate.status}», men fill-in gjelder tilbakeholdte (blocked_on_ingredients).`,
    };
  }

  const recipe = validateOrThrow(
    Recipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
    "Recipe",
  );
  // Hull som allerede er fylt i databasen (ADR 0177) skal ikke havne i utfyllingsmalen.
  const fileStores = createFilePipelineStores(baseDir, {
    now: options.now,
    createId: options.createId,
  });
  const stores =
    options.stores ??
    withDbOverlay(fileStores, await loadPipelineDbOverlay(fileStores.ingredients));
  const templatePath = workPath(baseDir, candidateId, "fill-in.json");

  // MAL-SKRIVING: skriv en utfyllingsmal fra arbeidslista.
  if (!options.apply) {
    // Samme aktive datalån som skåringen og gaten, ellers havner en låntaker i malen som et falskt hull.
    const nutritionFromBorrow = new Set((await recipeBorrowedNutrition(recipe, stores)).keys());
    const readiness = await assessIngredientReadiness(recipe, stores, { nutritionFromBorrow });
    // Blindvei-vakt (Fase A-funn #3, ADR 0163): uten fyllbare hull ville mala vært TOM og --apply
    // umulig – forklar situasjonen i stedet for å skrive en mal som ikke kan løse noe.
    if (readiness.gaps.length === 0) {
      return {
        ok: false,
        message:
          `Ingen utfyllingsmal skrevet for ${candidateId}: arbeidslista er tom (ingen fyllbare hull).\n` +
          `  ${describeHeldBack(readiness)}`,
      };
    }
    const template = buildFillInTemplate(candidateId, recipe.title, readiness.gaps);
    await writeFile(templatePath, `${JSON.stringify(template, null, 2)}\n`, "utf8");
    const massGaps = readiness.gaps.filter((g) => g.missing.includes("masse")).length;
    const envGaps = readiness.gaps.filter((g) => g.missing.includes("miljø")).length;
    const nutritionGaps = readiness.gaps
      .filter((g) => g.missing.includes("ernæring"))
      .map((g) => g.name);
    const nutritionNote =
      nutritionGaps.length > 0
        ? `\n  Ernæring kan IKKE fylles her (krever Matvaretabellen-mapping): ${nutritionGaps.join(", ")}.`
        : "";
    return {
      ok: true,
      message:
        `Skrev utfyllingsmal: ${templatePath}\n` +
        `  Fyllbart: ${massGaps} masse-hull (canonicalQuantity + canonicalUnit), ${envGaps} miljø-hull (pooreNemecekProduct) – husk rationale.${nutritionNote}\n` +
        `  Deretter: pnpm pipeline fill-in --candidate ${candidateId} --apply`,
    };
  }

  // APPLY: les mala, sett masse, re-innta.
  if (!existsSync(templatePath)) {
    return {
      ok: false,
      message: `Fant ingen utfyllingsmal (${templatePath}). Kjør «fill-in --candidate ${candidateId}» først, fyll den ut, og kjør --apply.`,
    };
  }
  const template = validateOrThrow(
    FillInTemplate,
    JSON.parse(await readFile(templatePath, "utf8")),
    "FillInTemplate",
  );
  if (template.candidateId !== candidateId) {
    return {
      ok: false,
      message: `Mala gjelder kandidat «${template.candidateId}», ikke «${candidateId}».`,
    };
  }

  const mass = applyMassFillIn(recipe, template);
  const env = applyEnvironmentFillIn(template, options.impactFixturesDir);
  const skipped = [...mass.skipped, ...env.skipped];

  if (mass.applied.length === 0 && env.acquired.length === 0) {
    const detail = skipped.length > 0 ? `\n${skipped.map((s) => `  - ${s}`).join("\n")}` : "";
    return {
      ok: false,
      message: `Ingen verdier fylt inn i mala – ingenting å bruke.${detail}`,
    };
  }

  // Masse settes på oppskriftslinja → skriv recipe.json på nytt (kun ved masse-endringer).
  if (mass.applied.length > 0) {
    await writeFile(
      workPath(baseDir, candidateId, "recipe.json"),
      `${JSON.stringify(mass.recipe, null, 2)}\n`,
      "utf8",
    );
  }
  // blocked_on_ingredients → canonicalized (tillatt overgang; statusmaskinen håndhever den).
  await advanceCandidate(candidate, "canonicalized", {}, stores);

  const appliedLines = [
    ...mass.applied.map((a) => `  - ${a.name}: masse ${a.canonicalQuantity} ${a.canonicalUnit}`),
    ...env.acquired.map((a) => `  - ${a.name}: miljø → P&N «${a.product}»`),
  ];
  const skipNote =
    skipped.length > 0 ? `\n  Hoppet over:\n${skipped.map((s) => `    - ${s}`).join("\n")}` : "";
  const envNote =
    env.acquired.length > 0
      ? "\n  Merk: miljømappingen ble skrevet til @etisk-mat/impact-fixturen (commit den sammen med kjøringen)."
      : "";
  return {
    ok: true,
    message:
      `Fylte inn ${mass.applied.length} masse + ${env.acquired.length} miljø og re-inntok kandidaten (→ canonicalized):\n` +
      `${appliedLines.join("\n")}${skipNote}${envNote}\n` +
      `  Neste: pnpm pipeline submit --candidate ${candidateId} --step evidence (levedyktighets-gaten sjekker på nytt).`,
  };
}
