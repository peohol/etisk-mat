// Ren kjerne for pris i agentflyten (ADR 0177): kandidatvisning, utregning av en prisversjon fra
// strekkodene agenten valgte, og gjenkjenning av agentens egen versjon ved underkjenning. Ingen database
// eller nettverk her (Kassalapp-kallet injiseres), så alt kan enhetstestes.
import type {
  IngredientPriceSnapshot,
  NewIngredientPriceSnapshot,
  PriceObservation,
} from "@etisk-mat/domain";
import type { PriceCandidate } from "@etisk-mat/agent-api";
import {
  computePriceBand,
  currentPriceNok,
  KASSALAPP_NONREPRESENTATIVE_MARKERS,
  kassalappProductToObservation,
  productToPricePerKg,
  resolveProductWeight,
  type KassalappProduct,
  type PricePerKgContext,
  type PricePerKgReason,
} from "@etisk-mat/public-data";

const REASON_TEXT: Record<PricePerKgReason | "missing_package", string> = {
  missing_price: "mangler pris",
  missing_weight: "mangler pakningsstørrelse",
  missing_package: "mangler pakningsstørrelse",
  unknown_unit: "ukjent enhet på pakningen",
  missing_density: "volumvare, men ingrediensen mangler tetthet",
  missing_gram_per_piece: "stykkvare, men ingrediensen mangler vekt per stykk",
};

/** Viser én Kassalapp-vare slik agenten trenger den: hva den er, og kodens kr/kg (eller hvorfor ikke). */
export function toPriceCandidate(
  product: KassalappProduct,
  ctx: PricePerKgContext,
): PriceCandidate {
  const weight = resolveProductWeight({
    weight: product.weight,
    weightUnit: product.weight_unit,
    name: product.name,
  });
  const packagePrice = currentPriceNok(product) ?? null;
  const price = weight
    ? productToPricePerKg(
        { currentPrice: packagePrice, weight: weight.weight, weightUnit: weight.unit },
        ctx,
      )
    : null;
  const lowerName = product.name.toLowerCase();
  return {
    ean: product.ean ?? null,
    name: product.name,
    brand: product.brand ?? null,
    store: product.store?.name ?? null,
    packageWeight: weight?.weight ?? null,
    packageUnit: weight?.unit ?? null,
    packagePriceNok: packagePrice,
    nokPerKg: price?.ok ? Math.round(price.nokPerKg * 100) / 100 : null,
    notConvertibleReason: price
      ? price.ok
        ? null
        : REASON_TEXT[price.reason]
      : REASON_TEXT.missing_package,
    flags: KASSALAPP_NONREPRESENTATIVE_MARKERS.filter((marker) => lowerName.includes(marker)),
    url: product.url?.trim() || null,
  };
}

export type ObserveOutcome =
  | { ok: true; observation: PriceObservation }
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
      return {
        ok: false,
        code: "invalid_lookup",
        message:
          products.length === 0
            ? `Fant ingen vare med strekkode ${ean} i Kassalapp.`
            : `Varen med strekkode ${ean} kan ikke regnes om til kr/kg (se notConvertibleReason i price_candidates). Velg en annen vare.`,
      };
    }
    typicalPerEan.push(typical);
  }
  const main = { ...typicalPerEan[0]! };
  if (typicalPerEan.length > 1) {
    const band = computePriceBand(
      typicalPerEan.map((row) => row.nokPerKg),
      main.nokPerKg,
    );
    if (band) {
      main.nokPerKgLow = band.low;
      main.nokPerKgHigh = band.high;
      main.bandSampleSize = band.sampleSize;
    }
  }
  return { ok: true, observation: main };
}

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
    current.rationale.trim() === rationale.trim()
  );
}

/** Kort, lesbar oppsummering av en lagret prisversjon. */
export function describePriceObservation(name: string, observation: PriceObservation): string {
  const band =
    observation.nokPerKgLow !== undefined && observation.nokPerKgHigh !== undefined
      ? ` (typisk ${observation.nokPerKgLow}–${observation.nokPerKgHigh} kr/kg, ${observation.bandSampleSize} varer)`
      : "";
  return `Pris for «${name}»: ${observation.nokPerKg} kr/kg${band}, fra «${observation.productName}»${
    observation.store ? ` (${observation.store})` : ""
  } i Kassalapp.`;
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
