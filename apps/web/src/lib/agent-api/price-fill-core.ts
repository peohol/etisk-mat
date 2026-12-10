// Ren kjerne for pris i agentflyten (ADR 0177): kandidatvisning, utregning av en prisversjon fra
// strekkodene agenten valgte, og gjenkjenning av agentens egen versjon ved underkjenning. Ingen database
// eller nettverk her (Kassalapp-kallet injiseres), så alt kan enhetstestes.
import {
  PRICE_RATIONALE_MAX,
  type Ingredient,
  type IngredientPriceSnapshot,
  type NewIngredientPriceSnapshot,
  type PriceObservation,
} from "@etisk-mat/domain";
import {
  parsePriceLookupKey,
  type IngredientCurrentPrice,
  type PriceCandidate,
} from "@etisk-mat/agent-api";
import { lookupMassFacts } from "./mass-facts";
import {
  computePriceBand,
  currentPriceNok,
  DRAINED_FRACTION_TABLES,
  drainedFractionFor,
  KASSALAPP_NONREPRESENTATIVE_MARKERS,
  kassalappProductToObservation,
  PRICE_PER_KG_REASON_TEXT,
  priceBandLimits,
  productPricePerKg,
  type KassalappProduct,
  type PricePerKgContext,
} from "@etisk-mat/public-data";

/**
 * Tetthet og vekt per stykk prisen regnes om med. Ingrediensens egne tall går først; mangler de, hentes
 * de deterministisk fra godkjente kilder (Matvaretabellen, ellers FAO/INFOODS) med samme oppslag som
 * kildekortet for volum og vekt bruker. Aldri fra en LLM (prinsipp 9).
 */
export function priceMassContext(
  ingredient: Pick<Ingredient, "id" | "canonicalName" | "densityGramPerMl" | "gramPerPiece">,
  options: { assumeWaterDensity?: boolean; allowDrainedFraction?: boolean } = {},
): PriceMassContext {
  const sourced =
    ingredient.densityGramPerMl === undefined || ingredient.gramPerPiece === undefined
      ? lookupMassFacts(ingredient.id, ingredient.canonicalName)
      : undefined;
  const knownDensity = ingredient.densityGramPerMl ?? sourced?.densityGramPerMl;
  // Redaksjonens regel (ADR 0184, `assume_water_density`) gjelder bare når ingen kilde har tettheten.
  const densityAssumed = knownDensity === undefined && options.assumeWaterDensity === true;
  const densityGramPerMl = densityAssumed ? WATER_DENSITY_GRAM_PER_ML : knownDensity;
  const gramPerPiece = ingredient.gramPerPiece ?? sourced?.gramPerPiece;
  return {
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
    ...(densityAssumed ? { densityAssumed: true as const } : {}),
    ...(options.allowDrainedFraction ? { allowDrainedFraction: true } : {}),
  };
}

/** Tettheten og vekten prisen regnes om med, og om tettheten er redaksjonens antakelse (vann). */
export interface PriceMassContext extends PricePerKgContext {
  densityAssumed?: true;
}

/** Vannets tetthet (g/ml) ved romtemperatur, avrundet; brukes bare som merket antakelse. */
export const WATER_DENSITY_GRAM_PER_ML = 1;

/** Fast merknad på en pris som bygger på antatt tetthet, så antakelsen alltid er sporbar. */
export const WATER_DENSITY_ASSUMPTION_NOTE =
  "Antakelse etter redaksjonens regel: tettheten er regnet som vann (1 g/ml) fordi ingen godkjent kilde har den.";

/**
 * Om en lagret pris bygger på antatt tetthet: når hovedvaren eller en vare i «typisk spenn» faktisk er
 * regnet fra volum.
 */
export function usesAssumedDensity(
  counted: readonly PriceObservation[],
  ctx: PriceMassContext,
): boolean {
  return ctx.densityAssumed === true && counted.some((row) => row.basis === "volume");
}

/** Fast merknad på en pris der avrent vekt er anslått med standardens andel (ADR 0191). */
export function drainedFractionNote(source: string): string {
  return `Antakelse etter redaksjonens regel: avrent vekt er anslått med minste avrente andel fra ${source}, så prisen per kilo er et øvre anslag.`;
}

/** Alle faste antakelsesmerknader, i den rekkefølgen de settes på en begrunnelse. */
const PRICE_ASSUMPTION_NOTES: readonly string[] = [
  WATER_DENSITY_ASSUMPTION_NOTE,
  ...new Set(DRAINED_FRACTION_TABLES.map((table) => drainedFractionNote(table.source))),
];

/**
 * Antakelsene prisen faktisk bygger på (tetthet som vann, anslått avrent vekt), som faste merknader i fast
 * rekkefølge. Tom liste = ingen antakelse.
 */
export function priceAssumptionNotes(
  counted: readonly PriceObservation[],
  ctx: PriceMassContext,
): string[] {
  const used = new Set<string>();
  if (usesAssumedDensity(counted, ctx)) used.add(WATER_DENSITY_ASSUMPTION_NOTE);
  for (const row of counted) {
    if (row.weightSource !== "drained_estimated") continue;
    const fraction = drainedFractionFor(row.productName);
    if (fraction) used.add(drainedFractionNote(fraction.source));
  }
  return PRICE_ASSUMPTION_NOTES.filter((note) => used.has(note));
}

/**
 * Begrunnelsen som lagres: agentens egen, pluss de faste merknadene for antakelsene prisen bygger på.
 * Agentens tekst kortes ved behov så summen holder seg innenfor databasens grense.
 */
export function storedPriceRationale(rationale: string, notes: readonly string[]): string {
  const own = rationale.trim();
  if (notes.length === 0) return own;
  const suffix = notes.join(" ");
  const room = PRICE_RATIONALE_MAX - suffix.length - 1;
  return `${own.slice(0, room).trimEnd()} ${suffix}`;
}

/** Alle begrunnelser en agentfylling kan ha blitt lagret med (hver kombinasjon av merknader). */
function storedPriceRationaleVariants(rationale: string): string[] {
  const variants: string[] = [];
  for (let mask = 0; mask < 1 << PRICE_ASSUMPTION_NOTES.length; mask += 1) {
    const notes = PRICE_ASSUMPTION_NOTES.filter((_, index) => (mask & (1 << index)) !== 0);
    variants.push(storedPriceRationale(rationale, notes));
  }
  return variants;
}

/** Kodens kr/kg for én Kassalapp-vare, eller hvorfor den ikke kan regnes om. */
function priceOf(product: KassalappProduct, ctx: PricePerKgContext) {
  return productPricePerKg({ ...product, currentPrice: currentPriceNok(product) ?? null }, ctx);
}

/** Viser én Kassalapp-vare slik agenten trenger den: hva den er, og kodens kr/kg (eller hvorfor ikke). */
export function toPriceCandidate(
  product: KassalappProduct,
  ctx: PricePerKgContext,
): PriceCandidate {
  const price = priceOf(product, ctx);
  const lowerName = product.name.toLowerCase();
  return {
    ean: product.ean ?? null,
    name: product.name,
    brand: product.brand ?? null,
    store: product.store?.name ?? null,
    packageWeight: price.package?.weight ?? null,
    packageUnit: price.package?.unit ?? null,
    drainedWeight:
      price.package?.source === "drained" || price.package?.source === "drained_estimated",
    packagePriceNok: currentPriceNok(product) ?? null,
    nokPerKg: price.ok ? Math.round(price.nokPerKg * 100) / 100 : null,
    notConvertibleReason: price.ok ? null : PRICE_PER_KG_REASON_TEXT[price.reason],
    flags: KASSALAPP_NONREPRESENTATIVE_MARKERS.filter((marker) => lowerName.includes(marker)),
    url: product.url?.trim() || null,
  };
}

export type ObserveOutcome =
  /** `notes`: det agenten må vite om resultatet, f.eks. spennvarer som falt ut av «typisk spenn». */
  /** `counted`: varene tallene bygger på (hovedvaren og spennvarene som ble med i «typisk spenn»). */
  | { ok: true; observation: PriceObservation; notes: string[]; counted: PriceObservation[] }
  | { ok: false; code: "invalid_lookup" | "error"; message: string };

/**
 * Regner ut en prisversjon fra strekkodene agenten valgte. Hver strekkode hentes på nytt fra Kassalapp
 * (`fetchByEan`), og butikken i midten (nedre median av kr/kg) gjelder for varen. Laveste pris lot en
 * enkelt utsalgsbutikk eller avvikende pakning styre tallet (pilotfunn 2026-12-09); midten er robust mot
 * én avviker i hver retning og er fortsatt en ekte observasjon fra én butikk. Første strekkode er
 * hovedvaren; alle varene sammen gir «typisk spenn» (ADR 0080).
 */
export async function observeFromEans(input: {
  ingredientId: string;
  eans: readonly string[];
  ctx: PricePerKgContext;
  retrievedAt: string;
  fetchByEan: (ean: string) => Promise<KassalappProduct[]>;
}): Promise<ObserveOutcome> {
  const typicalPerEan: PriceObservation[] = [];
  for (const ean of input.eans) {
    let products: KassalappProduct[];
    try {
      products = await input.fetchByEan(ean);
    } catch {
      return { ok: false, code: "error", message: "Kassalapp svarte ikke. Prøv igjen om litt." };
    }
    const rows = products
      .map((product) =>
        kassalappProductToObservation(
          input.ingredientId,
          ean,
          product,
          input.ctx,
          input.retrievedAt,
        ),
      )
      .filter((row): row is PriceObservation => row !== undefined)
      .sort((a, b) => a.nokPerKg - b.nokPerKg);
    const typical = rows[Math.floor((rows.length - 1) / 2)];
    if (!typical) {
      const first = products[0];
      const failed = first ? priceOf(first, input.ctx) : undefined;
      const reason = failed && !failed.ok ? `: ${PRICE_PER_KG_REASON_TEXT[failed.reason]}` : "";
      return {
        ok: false,
        code: "invalid_lookup",
        message: first
          ? `Varen med strekkode ${ean} («${first.name}») kan ikke regnes om til kr/kg${reason}. Velg en annen vare, eller fjern den fra lookupKey.`
          : `Fant ingen vare med strekkode ${ean} i Kassalapp.`,
      };
    }
    typicalPerEan.push(typical);
  }
  const main = { ...typicalPerEan[0]! };
  const notes: string[] = [];
  const counted: PriceObservation[] = [typicalPerEan[0]!];
  const bandRows = typicalPerEan.slice(1);
  if (bandRows.length > 0) {
    const band = computePriceBand(
      typicalPerEan.map((row) => row.nokPerKg),
      main.nokPerKg,
    );
    const { lo, hi } = priceBandLimits(main.nokPerKg);
    const keptInBand: PriceObservation[] = [];
    for (const row of bandRows) {
      if (row.nokPerKg >= lo && row.nokPerKg <= hi) {
        keptInBand.push(row);
        continue;
      }
      notes.push(
        `Spennvaren «${row.productName}» (${row.ean ?? "uten strekkode"}, ${row.nokPerKg} kr/kg) er utelatt fra «typisk spenn» fordi prisen er under ${round2(lo)} eller over ${round2(hi)} kr/kg (for langt fra hovedvaren).`,
      );
    }
    if (band) {
      main.nokPerKgLow = band.low;
      main.nokPerKgHigh = band.high;
      main.bandSampleSize = band.sampleSize;
      counted.push(...keptInBand);
    } else {
      notes.push(
        "Ingen «typisk spenn» ble lagret: for få sammenlignbare varer var igjen etter at ytterpunkter ble utelatt. Prisen gjelder bare hovedvaren.",
      );
    }
  }
  return { ok: true, observation: main, notes, counted };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Bygger raden som lagres for en agents valg. */
export function agentPriceSnapshot(
  observation: PriceObservation,
  lookupKey: string,
  rationale: string,
  createdBy: string,
): NewIngredientPriceSnapshot {
  return {
    ...observation,
    sourceRecordId: "src-kassalapp",
    origin: "agent",
    lookupKey,
    rationale,
    createdBy,
  };
}

/**
 * Er gjeldende prisversjon fortsatt nøyaktig agentens fylling (samme oppslag og begrunnelse)? Bare da
 * kan en underkjenning trekke den tilbake; ellers er den endret av andre og skal stå.
 */
export function isSameAgentPriceFill(
  current: IngredientPriceSnapshot | undefined,
  lookupKey: string,
  rationale: string,
): current is IngredientPriceSnapshot {
  return (
    current !== undefined &&
    current.origin === "agent" &&
    current.lookupKey === lookupKey.trim() &&
    storedPriceRationaleVariants(rationale).includes(current.rationale.trim())
  );
}

/** Kort, lesbar oppsummering av en lagret prisversjon, med eventuelle merknader til slutt. */
export function describePriceObservation(
  name: string,
  observation: PriceObservation,
  notes: readonly string[] = [],
): string {
  const band =
    observation.nokPerKgLow !== undefined && observation.nokPerKgHigh !== undefined
      ? ` (typisk ${observation.nokPerKgLow}–${observation.nokPerKgHigh} kr/kg, ${observation.bandSampleSize} varer)`
      : "";
  const drained =
    observation.weightSource === "drained"
      ? " Regnet ut fra avrent vekt."
      : observation.weightSource === "drained_estimated"
        ? " Regnet ut fra anslått avrent vekt."
        : "";
  const summary = `Pris for «${name}»: ${observation.nokPerKg} kr/kg${band}, fra «${observation.productName}»${
    observation.store ? ` (${observation.store})` : ""
  } i Kassalapp.${drained}`;
  return notes.length > 0 ? `${summary} Merk: ${notes.join(" ")}` : summary;
}

/**
 * Om en agent kan skrive en ny prisversjon, gitt hvor gjeldende Kassalapp-pris kommer fra (`db`, `seed`
 * eller ingen). `fill` (fill_gap) bare uten Kassalapp-pris; `update` (update_price) bare med, så en
 * agent aldri legger seg over en pris en redaktør har lagt inn. `null` = lov.
 */
export function priceWriteBlocker(
  mode: "fill" | "update",
  current: "db" | "seed" | null,
): { ok: false; code: "already_covered" | "ineligible"; message: string } | null {
  if (mode === "fill" && current !== null) {
    return {
      ok: false,
      code: "already_covered",
      message: "Ingrediensen har allerede pris. Lever oppgaven som løst, eller bruk update_price.",
    };
  }
  if (mode === "update" && current === null) {
    return {
      ok: false,
      code: "ineligible",
      message:
        "Ingrediensen har ingen Kassalapp-pris å oppdatere. Et prishull fylles med fill_gap; en pris en redaktør har lagt inn, endres ikke av agenter.",
    };
  }
  return null;
}

/** Strekkodene en prisrad bygger på: hele oppslaget for DB-rader, ellers hovedvarens strekkode. */
function eansOf(
  observation: PriceObservation,
  snapshot: IngredientPriceSnapshot | undefined,
): string[] {
  const fromLookup = snapshot ? parsePriceLookupKey(snapshot.lookupKey) : null;
  if (fromLookup) return fromLookup;
  return observation.ean ? [observation.ean] : [];
}

/** Gjeldende pris slik get_ingredient viser den. */
export function presentCurrentPrice(
  observation: PriceObservation,
  snapshot: IngredientPriceSnapshot | undefined,
): IngredientCurrentPrice {
  return {
    nokPerKg: observation.nokPerKg,
    nokPerKgLow: observation.nokPerKgLow ?? null,
    nokPerKgHigh: observation.nokPerKgHigh ?? null,
    bandSampleSize: observation.bandSampleSize ?? null,
    productName: observation.productName,
    store: observation.store ?? null,
    eans: eansOf(observation, snapshot),
    packageWeight: observation.packageWeight,
    packageUnit: observation.packageUnit,
    weightSource: observation.weightSource,
    retrievedAt: observation.retrievedAt,
    origin: snapshot ? "database" : "snapshot",
  };
}

/** Ingrediens-id-ene der strekkoden inngår i gjeldende pris (hovedvare eller spennvare). */
export function ingredientIdsForBarcode(
  ean: string,
  observations: ReadonlyMap<string, PriceObservation>,
  snapshots: ReadonlyMap<string, IngredientPriceSnapshot>,
): string[] {
  const ids: string[] = [];
  for (const [ingredientId, observation] of observations) {
    if (eansOf(observation, snapshots.get(ingredientId)).includes(ean)) ids.push(ingredientId);
  }
  return ids;
}
