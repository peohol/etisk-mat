import { z } from "zod";
import { Id, isHttpUrl } from "./common";
import { MeasuredAs } from "./cookedForm";
import { IngredientCategory } from "./ingredient";
import { DisplayUnit } from "./units";

/**
 * Dokumenterte tilpasninger av kilden (ADR 20270102-vftf): en vare som er vanskelig å få i Norge, byttes, tas ut eller
 * legges til, med grunn og kildens ord bevart. Tilpasningen ligger i `data/pipeline/adaptations/`, gjennomgås i en PR, og
 * legges inn av koden. Den tilpassede retten er oppskriften: alt regnes av de nye linjene.
 */

const ShortText = z.string().trim().min(1).max(200);
const Reason = z.string().trim().min(15).max(500);
const Url = z.string().url().refine(isHttpUrl, "Adressen må være en http(s)-adresse.");

/** En ingredienslinje slik den skal stå i den tilpassede oppskriften. */
export const AdaptedLine = z
  .object({
    ingredientId: Id,
    /** Navnet på varen i butikken, med liten forbokstav («gulost»). */
    name: ShortText,
    quantity: z.number().positive().optional(),
    unit: DisplayUnit.optional(),
    /** Delen som telles når enheten er `stk` («skive», «fedd»). */
    countedUnit: ShortText.optional(),
    form: ShortText.optional(),
    condition: ShortText.optional(),
    /** Påkrevd uten mengde («etter smak»). */
    note: ShortText.optional(),
    section: ShortText.optional(),
    optional: z.boolean().optional(),
    /** Om mengden er målt før eller etter koking. Påkrevd for varer koden regner om, som ris og pasta. */
    measuredAs: MeasuredAs.optional(),
  })
  .strict()
  .refine(({ quantity, unit }) => (quantity === undefined) === (unit === undefined), {
    message: "Oppgi både quantity og unit, eller ingen av dem.",
  })
  .refine(({ quantity, note }) => quantity !== undefined || note !== undefined, {
    message: "En linje uten mengde må ha en note, for eksempel «etter smak».",
    path: ["note"],
  })
  .refine(({ countedUnit, unit }) => countedUnit === undefined || unit === "stk", {
    message: 'countedUnit kan bare brukes når unit er "stk".',
    path: ["countedUnit"],
  })
  .refine(
    ({ note, condition }) =>
      condition !== undefined || !/(?<!\p{L})(?:boks|hermeti|væske|lake)/iu.test(note ?? ""),
    { message: "Skriv condition, for eksempel «hermetisert».", path: ["condition"] },
  );
export type AdaptedLine = z.infer<typeof AdaptedLine>;

/** En linje oppskriften har uten at den står i kildens ingrediensliste, for eksempel vann fra stegene. */
const OwnLine = z
  .object({ ingredientId: Id, name: ShortText, note: ShortText.optional() })
  .strict();

/** Bare `lines`: linjer kilden ikke har. Bare `sourceLines`: linjer som utgår. Begge: linjer som byttes eller endres. */
export const AdaptationChange = z
  .object({
    /** Kildens linjer, ordrett. */
    sourceLines: z.array(z.string().trim().min(1)).default([]),
    /** Linjer uten kildelinje i en ferdig oppskrift. `note` må være den linjen har. */
    ownLines: z.array(OwnLine).default([]),
    lines: z.array(AdaptedLine).default([]),
    /** Hvorfor, slik leseren skal se det. */
    reason: Reason,
    /** Kilden som støtter endringen, når det er en annen enn oppskriftens egen. */
    sourceUrl: Url.optional(),
  })
  .strict()
  .refine(
    ({ sourceLines, ownLines, lines }) => sourceLines.length + ownLines.length + lines.length > 0,
    {
      message: "Endringen må ha sourceLines, ownLines eller lines.",
    },
  );
export type AdaptationChange = z.infer<typeof AdaptationChange>;

const AdaptedTitle = z.object({ text: ShortText, reason: Reason }).strict();

/** Det som følger oppskriften, så leseren kan se hva som er endret. */
export const AppliedAdaptation = z
  .object({
    /** Navnet kilden bruker. */
    sourceTitle: z.string().min(1),
    title: AdaptedTitle.optional(),
    changes: z.array(AdaptationChange),
    /** Oppskriften denne erstatter. Den skjules når denne blir synlig. */
    replaces: Id.optional(),
  })
  .strict();
export type AppliedAdaptation = z.infer<typeof AppliedAdaptation>;

/** Én fil i `data/pipeline/adaptations/`. Gjelder både en side som ikke er hentet ennå, og en ferdig oppskrift. */
export const RecipeAdaptation = z
  .object({
    /** Oppskriftens kilde. Den knytter fila til oppskriften. */
    sourceUrl: Url,
    title: AdaptedTitle.optional(),
    description: z.string().trim().min(10).max(500).optional(),
    changes: z.array(AdaptationChange).default([]),
    /**
     * Id-en til en oppskrift vi har på den samme retten, som denne skal erstatte. Duplikatkontrollen ser bort fra den, og
     * den står synlig til denne blir det.
     */
    replaces: Id.optional(),
    /** Hele fremgangsmåten for den tilpassede retten, på norsk. Kjøringen bruker teksten ordrett. */
    steps: z.array(z.string().trim().min(5).max(1000)).min(1).max(40).optional(),
    /** Hvorfor en tid eller temperatur er en annen enn i kilden. Tallene må stå her. */
    stepsReason: Reason.optional(),
    /** Hvorfor et råd om trygg mat ikke lenger trengs. Uten den kan ikke stegene miste rådet. */
    safetyReason: Reason.optional(),
    /** Ingredienser vi ikke har fra før. Næring, pris, miljø og dyrevelferd fylles i agentkøen. */
    newIngredients: z
      .array(z.object({ id: Id, name: ShortText, category: IngredientCategory }).strict())
      .default([]),
  })
  .strict()
  .refine(
    ({ title, changes, replaces }) =>
      title !== undefined || changes.length > 0 || replaces !== undefined,
    { message: "Tilpasningen endrer ingenting." },
  );
export type RecipeAdaptation = z.infer<typeof RecipeAdaptation>;

export const numberNb = new Intl.NumberFormat("nb-NO", {
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** Linjen som tekst: «40 g gulost, revet». Står i stedet for kildelinjen, så kontrollene sammenligner med den. */
export function adaptedLineText({
  name,
  quantity,
  unit,
  countedUnit,
  form,
  condition,
  note,
  optional,
}: AdaptedLine): string {
  const amount =
    quantity === undefined ? [] : [numberNb.format(quantity), countedUnit ?? unit ?? ""];
  const details = [condition, form, note, optional ? "valgfritt" : undefined];
  return [[...amount, name].join(" "), ...details.filter((text) => text !== undefined)].join(", ");
}

/** Alt tilpasningen selv sier. Et tall i oppskriften må stå i kilden eller her. */
export const adaptationText = ({
  title,
  changes,
  steps = [],
  stepsReason = "",
}: RecipeAdaptation): string =>
  [
    title?.text ?? "",
    title?.reason ?? "",
    ...changes.flatMap(({ lines, reason }) => [...lines.map(adaptedLineText), reason]),
    ...steps,
    stepsReason,
  ].join("\n");

export interface AdaptationNote {
  text: string;
  sourceUrl?: string;
}

/** Tilpasningen som setninger: hva kilden har, hva vi bruker, og hvorfor. */
export function describeAdaptation({
  sourceTitle,
  title,
  changes,
}: AppliedAdaptation): AdaptationNote[] {
  const quoted = (texts: readonly string[]) => texts.map((text) => `«${text}»`).join(" og ");
  return [
    ...(title ? [{ text: `Kilden kaller retten «${sourceTitle}». ${title.reason}` }] : []),
    ...changes.map(({ sourceLines, ownLines, lines, reason, sourceUrl }) => {
      const texts = lines.map(adaptedLineText).join(" og ");
      const before = quoted([
        ...sourceLines,
        ...ownLines.map(({ name, note }) => (note ? `${name}, ${note}` : name)),
      ]);
      const what =
        before === ""
          ? `Lagt til: ${texts}.`
          : lines.length === 0
            ? `Tatt ut: ${before}.`
            : `${before} er byttet med ${texts}.`;
      return { text: `${what} ${reason}`, ...(sourceUrl ? { sourceUrl } : {}) };
    }),
  ];
}
