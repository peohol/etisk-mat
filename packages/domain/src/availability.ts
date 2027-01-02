import { z } from "zod";
import { Id, IsoDateTime } from "./common";

/**
 * Er varen lett å få i Norge? Et krav for å komme inn i katalogen, ikke en skår (ADR 20270102-vftf).
 * Registeret ligger i `data/availability/ingredients.json` og eies av Kunnskap. Rene regler, ingen oppslag.
 */

export const AvailabilityClass = z.enum([
  "common", // vanlig dagligvare
  "larger_stores", // større dagligvarebutikker
  "vinmonopolet", // vin, sherry og annet som bare selges på Vinmonopolet
  "specialty", // hovedsakelig spesialbutikk, grossist eller restsalg
  "hard_to_find", // svært vanskelig å få
  "unknown", // ikke avklart. Aldri det samme som utilgjengelig.
]);
export type AvailabilityClass = z.infer<typeof AvailabilityClass>;

export const AVAILABILITY_LABELS_NB: Readonly<Record<AvailabilityClass, string>> = {
  common: "vanlig i dagligvarebutikker",
  larger_stores: "å få i større dagligvarebutikker",
  vinmonopolet: "å få på Vinmonopolet",
  specialty: "hovedsakelig å få i spesialbutikker",
  hard_to_find: "svært vanskelig å få i Norge",
  unknown: "ikke avklart",
};

/** Kjedene Kassalapp har. Lavpris betyr at varen er vanlig; fullt utvalg at den finnes i større butikker. */
const LOW_PRICE_CHAINS: ReadonlySet<string> = new Set(["KIWI", "REMA_1000", "BUNNPRIS"]);
const FULL_RANGE_CHAINS: ReadonlySet<string> = new Set(["MENY_NO", "SPAR_NO", "COOP_NO"]);
/** Nettbutikk med eget utvalg: teller som kjede, men er ikke nok alene. */
const OTHER_GROCERY_CHAINS: ReadonlySet<string> = new Set(["JOKER_NO", "ODA_NO"]);
/** Kassalapp følger ikke disse lenger, så et eldre treff sier bare at kjeden har hatt varen. */
const NO_LONGER_FOLLOWED: ReadonlySet<string> = new Set(["KIWI", "REMA_1000", "COOP_NO"]);

/** Så gammel kan en pris være når vi sier at kjeden selger varen nå. */
const SOLD_NOW_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Den nyeste prisen på varen i én kjede. */
export const ChainSighting = z
  .object({
    /** Kassalapps kode for butikken. */
    chain: z.string().min(1),
    lastSeen: IsoDateTime,
    /** Et eksempel på varen, så en annen kan se at det er riktig vare. */
    product: z.string().min(1),
  })
  .strict();
export type ChainSighting = z.infer<typeof ChainSighting>;

/**
 * Klassen funnene i butikkene gir, eller `unknown` når de ikke holder. At en vare er vanskelig å få, kan aldri sluttes av
 * manglende treff alene, så de klassene krever en begrunnelse.
 */
export function classFromChains(
  sightings: readonly ChainSighting[],
  checkedAt: string,
): "common" | "larger_stores" | "unknown" {
  const oldest = Date.parse(checkedAt) - SOLD_NOW_DAYS * DAY_MS;
  const soldNow = new Set(
    sightings.flatMap(({ chain, lastSeen }) => (Date.parse(lastSeen) >= oldest ? [chain] : [])),
  );
  const hasHad = new Set(
    sightings.flatMap(({ chain }) =>
      soldNow.has(chain) || NO_LONGER_FOLLOWED.has(chain) ? [chain] : [],
    ),
  );
  const grocery = [...soldNow].filter(
    (chain) =>
      LOW_PRICE_CHAINS.has(chain) ||
      FULL_RANGE_CHAINS.has(chain) ||
      OTHER_GROCERY_CHAINS.has(chain),
  );
  if (grocery.length >= 2 && [...hasHad].some((chain) => LOW_PRICE_CHAINS.has(chain)))
    return "common";
  return grocery.some((chain) => FULL_RANGE_CHAINS.has(chain)) ? "larger_stores" : "unknown";
}

const Term = z.string().trim().min(2).max(80);
const Note = z.string().trim().min(15).max(500);

const AvailabilityVariant = z
  .object({
    /** Sorten eller formen: «Monterey Jack», «tørkede brune linser». */
    name: Term,
    /** Ord kilden kan bruke, på alle aktuelle språk. Alle ordene i et uttrykk må stå i linjen. */
    terms: z.array(Term).min(1),
    /** Tilstanden i oppskriftens linje som gir denne varianten, for eksempel «tørket». */
    conditions: z.array(Term).default([]),
  })
  .strict();

export const AvailabilityEntry = z
  .object({
    ingredientId: Id,
    /** Utelatt når posten gjelder den vanlige varen. */
    variant: AvailabilityVariant.optional(),
    class: AvailabilityClass,
    basis: z
      .object({
        checkedAt: IsoDateTime,
        sourceId: Id.default("src-kassalapp"),
        searchTerms: z.array(Term).default([]),
        /** Et søk på en nærliggende vare som ga treff samme dag, så et tomt svar ikke er en feil i søket. */
        controlSearch: Term.optional(),
        chains: z.array(ChainSighting).default([]),
        /** Påkrevd når klassen ikke følger av butikkene. */
        note: Note.optional(),
      })
      .strict(),
    /** Det man kan bruke i stedet, når det finnes noe forsvarlig. */
    alternative: z
      .object({ ingredientId: Id.optional(), text: Term, reason: Note })
      .strict()
      .optional(),
    confidence: z.number().min(0).max(1),
  })
  .strict()
  .superRefine(({ class: given, basis }, ctx) => {
    const fail = (path: string[], message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const found = classFromChains(basis.chains, basis.checkedAt);
    if (given !== found && basis.note === undefined)
      fail(
        ["basis", "note"],
        `Butikkene gir klassen «${found}», ikke «${given}». Begrunn det i note.`,
      );
    if (given === "hard_to_find" && (basis.searchTerms.length < 2 || !basis.controlSearch))
      fail(
        ["basis"],
        "«hard_to_find» krever minst to søkeord (searchTerms) og et kontrollsøk (controlSearch).",
      );
  });
export type AvailabilityEntry = z.infer<typeof AvailabilityEntry>;

const entryKey = ({ ingredientId, variant }: Pick<AvailabilityEntry, "ingredientId" | "variant">) =>
  `${ingredientId}|${variant?.name.toLowerCase() ?? ""}`;

export const AvailabilityRegister = z
  .object({ entries: z.array(AvailabilityEntry) })
  .strict()
  .superRefine(({ entries }, ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      const key = entryKey(entry);
      if (seen.has(key))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entries", index],
          message: `${entry.ingredientId}${entry.variant ? ` (${entry.variant.name})` : ""} står to ganger.`,
        });
      seen.add(key);
    });
  });
export type AvailabilityRegister = z.infer<typeof AvailabilityRegister>;

/** Registeret med posten lagt til, eller byttet ut når den finnes. Sortert, så endringer er lette å lese. */
export function withAvailabilityEntry(
  { entries }: AvailabilityRegister,
  entry: AvailabilityEntry,
): AvailabilityRegister {
  return {
    entries: [...entries.filter((old) => entryKey(old) !== entryKey(entry)), entry].sort((a, b) =>
      entryKey(a).localeCompare(entryKey(b), "nb"),
    ),
  };
}

/** Klassene som godkjennes. Vinmonopolet regnes som lett å få (repo-eier 2.1.2027). */
const EASY_TO_GET: ReadonlySet<AvailabilityClass> = new Set([
  "common",
  "larger_stores",
  "vinmonopolet",
]);
const isEasyToGet = (found: AvailabilityClass): boolean => EASY_TO_GET.has(found);

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Står alle ordene i et av uttrykkene i teksten? */
const mentions = (text: string, terms: readonly string[]): boolean => {
  const words = new Set(wordsOf(text));
  return terms.some((term) => wordsOf(term).every((word) => words.has(word)));
};

/**
 * Hvor viktig det er at det er akkurat denne sorten: et eksempel, en anbefaling der den vanlige varen også virker, eller
 * nødvendig for smak, konsistens, funksjon eller hva retten er.
 */
export const RequestedProductRole = z.enum(["example", "recommended", "essential"]);
export type RequestedProductRole = z.infer<typeof RequestedProductRole>;

/** En bestemt vare kilden ber om, lest av hele linjen, merknaden og trinnene. */
export const RequestedProduct = z
  .object({
    /** Kildens ingredienslinje, ordrett. */
    line: z.string().min(1),
    /** Varen med kildens ord: «Monterey Jack cheese». */
    name: z.string().min(1),
    /** Varen på norsk: «Monterey Jack-ost». */
    nameNb: z.string().min(1),
    role: RequestedProductRole,
  })
  .strict();
export type RequestedProduct = z.infer<typeof RequestedProduct>;

const problem = (name: string, entry: AvailabilityEntry | undefined): string => {
  if (!entry || entry.class === "unknown")
    return `«${name}» er ikke vurdert${entry?.basis.note ? ` (${entry.basis.note})` : ""}.`;
  const instead = entry.alternative
    ? ` Forslag: ${entry.alternative.text}. ${entry.alternative.reason}`
    : "";
  return `«${name}» er ${AVAILABILITY_LABELS_NB[entry.class]}, så retten må tilpasses eller forkastes.${instead}`;
};

/**
 * Varene kilden uttrykkelig ber om, som ikke er lette å få eller ikke er vurdert. Et eksempel og en anbefaling stopper
 * ingenting: den vanlige varen brukes, og den kontrolleres når ingrediensene er koblet.
 */
export function requestedProductProblems(
  products: readonly RequestedProduct[],
  { entries }: AvailabilityRegister,
  /** Navnet på ingrediensene, så en vare som ikke er en sort («okra»), finner den vanlige posten. */
  nameById: ReadonlyMap<string, string>,
): string[] {
  const key = (text: string): string => wordsOf(text).join(" ");
  return products
    .filter(({ role }) => role === "essential")
    .flatMap(({ name, nameNb }) => {
      // «Brun ris» er naturris i Matvaretabellen, så ordene varen er slått opp med, teller som navn.
      const matches = entries.filter(({ ingredientId, variant, basis }) =>
        variant
          ? mentions(`${name} ${nameNb}`, [variant.name, ...variant.terms])
          : [nameById.get(ingredientId) ?? "", ...basis.searchTerms].some(
              (known) => key(known) === key(nameNb),
            ),
      );
      const entry = matches.find((found) => !isEasyToGet(found.class)) ?? matches[0];
      return entry && isEasyToGet(entry.class) ? [] : [problem(nameNb, entry)];
    });
}

/** Varen på en linje i oppskriften. `name` er ingrediensens navn. */
export interface AssessedLine {
  ingredientId: string;
  name: string;
  condition?: string;
  optional?: boolean;
}

/** Posten som gjelder linjen: varianten tilstanden gir («tørket»), ellers den vanlige varen. */
export function availabilityOfLine(
  { ingredientId, condition }: Pick<AssessedLine, "ingredientId" | "condition">,
  { entries }: AvailabilityRegister,
): AvailabilityEntry | undefined {
  const own = entries.filter((entry) => entry.ingredientId === ingredientId);
  return (
    own.find(
      ({ variant }) =>
        condition !== undefined && variant && mentions(condition, variant.conditions),
    ) ?? own.find(({ variant }) => variant === undefined)
  );
}

/** Varene i oppskriften som ikke er lette å få eller ikke er vurdert. Valgfrie linjer stopper ingenting. */
export function availabilityProblems(
  lines: readonly AssessedLine[],
  register: AvailabilityRegister,
): string[] {
  return [
    ...new Set(
      lines
        .filter(({ optional }) => !optional)
        .flatMap((line) => {
          const entry = availabilityOfLine(line, register);
          const name = entry?.variant?.name ?? line.name;
          return entry && isEasyToGet(entry.class) ? [] : [problem(name, entry)];
        }),
    ),
  ];
}
