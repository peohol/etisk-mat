import { z } from "zod";
import { numbersWithoutBasis, quantityFoundInText } from "./quantityCrossCheck";
import { FRACTION_CHARS, readLeadingNumber } from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";
import type { ReviewIssue } from "./reviewIssue";
import { DisplayUnit } from "./units";

/**
 * Retting av en oppskrift som avviker fra kilden (#881). Dev registrerer avviket med kildens ord, en agent
 * foreslår rettet notat, mengde eller fremgangsmåte, og en annen kontrollerer. Reglene her avgjør hvilke
 * tall forslaget kan ha, og gjelder både når forslaget legges frem og når det tas i bruk.
 */

/** Det forslaget endrer. Utelatte felt er uendret; et tomt notat fjerner det. */
export const SourceCorrection = z.object({
  note: z.string().optional(),
  displayQuantity: z.number().positive().finite().optional(),
  displayUnit: DisplayUnit.optional(),
  steps: z.array(z.string().min(1)).min(1).optional(),
});
export type SourceCorrection = z.infer<typeof SourceCorrection>;

/** Linjen slik både domeneobjektet og agent-API-ets visning har den. */
interface CorrectableLine {
  sourceLines?: readonly string[] | undefined;
  displayQuantity?: number | null | undefined;
  displayUnit?: string | null | undefined;
  note?: string | null | undefined;
}

/** Andeler skrevet med ord. Bare former der andelen gjelder en mengde, ikke «half a cup». */
const HALF =
  /(?<!\p{L})(?:half[\s-]+and[\s-]+half|half\s+(?:of|the|as\s+much)|halvt\s+om\s+halvt|halvparten|halve\s+mengden)(?!\p{L})/giu;
const PARTS =
  /(?<!\p{L})(?:(one|a|en|two|to|three|tre)[\s-]+)?(?:(thirds?\s+of|tredjedel(?:en|er)?)|(quarters?\s+of|fourths?\s+of|fjerdedel(?:en|er)?))(?!\p{L})/giu;
const NUMERIC_SHARE = new RegExp(
  `(?<![\\d.,/]\\s?)(\\d\\s?/\\s?\\d|[${FRACTION_CHARS}])\\s+(?:of|av)(?!\\p{L})`,
  "giu",
);
const NUMERATORS: Record<string, number> = { two: 2, to: 2, three: 3, tre: 3 };

/**
 * Andelen kildens ord oppgir («half and half», «halvparten», «two thirds of»), med ordene den er lest av.
 * `null` når teksten ikke har nettopp én andel mellom 0 og 1. Ren funksjon.
 */
export function sourceShare(text: string): { factor: number; words: string } | null {
  const shares = [
    ...[...text.matchAll(HALF)].map((match) => ({ factor: 1 / 2, words: match[0] })),
    ...[...text.matchAll(PARTS)].map((match) => ({
      factor: (NUMERATORS[match[1]?.toLowerCase() ?? ""] ?? 1) / (match[2] ? 3 : 4),
      words: match[0],
    })),
    ...[...text.matchAll(NUMERIC_SHARE)].map((match) => ({
      factor: readLeadingNumber(match[1]!)?.value ?? 0,
      words: match[0],
    })),
  ];
  const [first] = shares;
  if (first === undefined || shares.some(({ factor }) => factor !== first.factor)) return null;
  return first.factor > 0 && first.factor < 1 ? first : null;
}

/** Hvor en ny mengde kommer fra: kilden oppgir den, eller koden har regnet den ut av en andel. */
export type SourceQuantityBasis =
  | { method: "stated" }
  | {
      method: "source_share";
      factor: number;
      words: string;
      fromQuantity: number;
      displayQuantity: number;
      displayUnit: string;
    };

/** Gram og milliliter lagres som hele tall, andre enheter med to desimaler. */
const roundsToWhole = (unit: string): boolean => unit === "g" || unit === "ml";

/** Andelen av en mengde, avrundet slik den lagres på linjen. */
const shareOf = (quantity: number, factor: number, unit: string): number =>
  roundsToWhole(unit) ? Math.round(quantity * factor) : Number((quantity * factor).toFixed(2));

/**
 * Følger den nye mengden av kildens ord? Enten står den der, eller så oppgir ordene en andel av mengden
 * linjen har nå, og forslaget er nøyaktig det koden regner ut. Linjens mengde må selv stå i kildelinjen, så
 * en mengde som alt er rettet, ikke deles én gang til. Ren funksjon.
 */
export function sourceQuantityBasis(
  line: CorrectableLine,
  sourceText: string,
  proposed: { displayQuantity: number; displayUnit: string },
): SourceQuantityBasis | { problem: string } {
  const sourceLines = line.sourceLines ?? [];
  const { displayQuantity: fromQuantity, displayUnit } = line;
  if (quantityFoundInText([sourceText], proposed)) return { method: "stated" };
  const share = sourceShare(sourceText);
  if (share === null || !fromQuantity || !displayUnit) {
    return quantityFoundInText(sourceLines, proposed)
      ? { method: "stated" }
      : {
          problem:
            "Mengden står ikke i kildens ord, og ordene oppgir ikke én andel («halvparten», «half and half») som koden kan regne med.",
        };
  }
  if (!quantityFoundInText(sourceLines, { displayQuantity: fromQuantity, displayUnit })) {
    return {
      problem: `Kildens ord oppgir en andel, men linjens mengde (${fromQuantity} ${displayUnit}) står ikke i kildelinjen, så andelen kan ikke regnes ut.`,
    };
  }
  const displayQuantity = shareOf(fromQuantity, share.factor, displayUnit);
  if (proposed.displayUnit !== displayUnit || proposed.displayQuantity !== displayQuantity) {
    return {
      problem: `Kilden sier «${share.words}», og ${fromQuantity} ${displayUnit} blir da ${displayQuantity} ${displayUnit}. Oppgi displayQuantity ${displayQuantity} og displayUnit ${displayUnit}.`,
    };
  }
  return { method: "source_share", ...share, fromQuantity, displayQuantity, displayUnit };
}

/**
 * Kontrollerer et forslag mot kildens ord og oppskriften slik den er. `line` er linjen avviket gjelder, eller
 * `undefined` når det bare gjelder fremgangsmåten. Ren funksjon.
 */
export function checkSourceCorrection(
  correction: SourceCorrection,
  sourceText: string,
  recipe: { ingredients: readonly CorrectableLine[]; steps: readonly string[] },
  line: CorrectableLine | undefined,
): { ok: true; quantity?: SourceQuantityBasis } | { ok: false; problem: string } {
  const { note, displayQuantity, displayUnit, steps } = correction;
  const setsQuantity = displayQuantity !== undefined || displayUnit !== undefined;
  if (line === undefined && (note !== undefined || setsQuantity)) {
    return {
      ok: false,
      problem: "Avviket gjelder ikke en ingredienslinje, så bare stegene kan rettes.",
    };
  }
  const unchanged =
    (note === undefined || note.trim() === (line?.note ?? "")) &&
    (!setsQuantity ||
      (displayQuantity === line?.displayQuantity && displayUnit === line?.displayUnit)) &&
    (steps === undefined || JSON.stringify(steps) === JSON.stringify(recipe.steps));
  if (unchanged) {
    return { ok: false, problem: "Forslaget endrer verken notat, mengde eller fremgangsmåte." };
  }
  let quantity: SourceQuantityBasis | undefined;
  if (line !== undefined && setsQuantity) {
    if (displayQuantity === undefined || displayUnit === undefined) {
      return { ok: false, problem: "En ny mengde krever både displayQuantity og displayUnit." };
    }
    const basis = sourceQuantityBasis(line, sourceText, { displayQuantity, displayUnit });
    if ("problem" in basis) return { ok: false, problem: basis.problem };
    quantity = basis;
  }
  const basis = {
    texts: [sourceText, ...recipe.steps, line?.note ?? "", ...(line?.sourceLines ?? [])],
    lines: [...recipe.ingredients, { displayQuantity, displayUnit }],
  };
  const unsupported = [note ?? "", ...(steps ?? [])].flatMap((text) =>
    numbersWithoutBasis(text, basis),
  );
  if (unsupported.length > 0) {
    return {
      ok: false,
      problem: `Teksten har tall som ikke står i kildens ord eller i oppskriften: ${[...new Set(unsupported)].map((item) => `«${item}»`).join(", ")}.`,
    };
  }
  return { ok: true, ...(quantity ? { quantity } : {}) };
}

/**
 * Linjen med kildens ord blant kildelinjene, når mengden bygger på dem. Da ser senere kontroller hvorfor
 * mengden ikke er kildelinjens egen. Ren funksjon.
 */
export function withSourceText<Line extends Pick<RecipeIngredient, "sourceLines">>(
  line: Line,
  sourceText: string,
): Line {
  const sourceLines = line.sourceLines ?? [];
  return sourceLines.some((item) => item.includes(sourceText))
    ? line
    : { ...line, sourceLines: [...sourceLines, sourceText] };
}

/**
 * Mengdene som kan ha gitt `displayQuantity` etter avrunding i {@link shareOf}: hele gram og milliliter,
 * ellers kvarte («1,25 ss»).
 */
function quantitiesBeforeShare(displayQuantity: number, factor: number, unit: string): number[] {
  const [step, rounding] = roundsToWhole(unit) ? [1, 0.5] : [0.25, 0.005];
  const first = Math.ceil((displayQuantity - rounding) / factor / step);
  const last = Math.floor((displayQuantity + rounding) / factor / step);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step).filter(
    (quantity) => shareOf(quantity, factor, unit) === displayQuantity,
  );
}

/** Det et registrert avvik sier om linjen: kildens ord, og kildelinjene slik de var før rettingen. */
const RegisteredDeviation = z.object({ sourceText: z.string(), sourceLines: z.array(z.string()) });

/**
 * Er linjens mengde andelen koden regnet ut da et registrert avvik ble løst (#881)? «2 cups» og «half and
 * half» gir 237 ml, som ikke står i noen av kildelinjene. Bare et løst avvik med de samme kildelinjene og
 * ordene gir grunnlag: ellers kunne modellen delt en mengde på egen hånd uten kontroll. Ren funksjon.
 */
export function isResolvedSourceShare(
  line: CorrectableLine,
  issues: readonly Pick<ReviewIssue, "kind" | "status" | "context">[],
): boolean {
  const { displayQuantity, displayUnit } = line;
  if (!displayQuantity || !displayUnit) return false;
  return issues.some(({ kind, status, context }) => {
    const deviation = RegisteredDeviation.safeParse(context);
    if (kind !== "source_deviation" || status !== "resolved" || !deviation.success) return false;
    const { sourceText, sourceLines } = deviation.data;
    const corrected = withSourceText({ sourceLines }, sourceText).sourceLines;
    const share = sourceShare(sourceText);
    return (
      share !== null &&
      JSON.stringify(line.sourceLines) === JSON.stringify(corrected) &&
      quantitiesBeforeShare(displayQuantity, share.factor, displayUnit).some((quantity) =>
        quantityFoundInText(sourceLines, { displayQuantity: quantity, displayUnit }),
      )
    );
  });
}
