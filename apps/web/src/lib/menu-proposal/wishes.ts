import { z } from "zod";
import { RecipeDiet, type MenuRequirement } from "@etisk-mat/domain";
import type { Relaxation } from "@etisk-mat/menu-engine";

/* Det brukeren kan be om når appen foreslår middager. Det man unngår, hentes fra matprofilen og velges ikke her. */

export const PRIORITIES = ["balansert", "helse", "miljo", "dyrevelferd", "pris"] as const;
export const Priority = z.enum(PRIORITIES);
export type Priority = z.infer<typeof Priority>;

/** Flest dager man kan få forslag til på én gang. */
export const MAX_PROPOSED_DAYS = 7;

export const MenuWishes = z
  .object({
    priority: Priority.default("balansert"),
    /** Høyeste samlede tid i minutter, prøvd mot den lengste tiden i anslaget. Null er ingen grense. */
    maxMinutes: z.number().int().positive().max(1440).nullable().default(null),
    /** Kostholdet alle de foreslåtte middagene skal passe til. Starter som det faste filteret brukeren har lagret. */
    diet: RecipeDiet.nullable().default(null),
    /** Minst så mange av de foreslåtte middagene skal være vegetariske. Brukes når `diet` ikke er valgt. */
    vegetarian: z.number().int().min(0).max(MAX_PROPOSED_DAYS).default(0),
    /** Minst så mange av de foreslåtte middagene skal være bygget rundt fisk eller skalldyr. Brukes når `diet` ikke er valgt. */
    fish: z.number().int().min(0).max(MAX_PROPOSED_DAYS).default(0),
    /** Høyeste pris per person i snitt for middagene som foreslås, prøvd mot det høyeste i prisanslaget. Null er ingen grense. */
    maxPrice: z.number().positive().max(1000).nullable().default(null),
    /** Samme rett kan komme flere ganger. */
    repeats: z.boolean().default(false),
  })
  .strict();
export type MenuWishes = z.infer<typeof MenuWishes>;
export const NO_WISHES: MenuWishes = MenuWishes.parse({});

/** Et høyere beløp rundes opp til nærmeste tier, så forslaget fortsatt går opp. */
const PRICE_STEP = 10;

export interface WishRequirement {
  requirement: MenuRequirement;
  /** Ønskene når kravet lettes til dette, eller faller bort. Utelatt når vi aldri foreslår å gi slipp på det. */
  eased?: (becomes: MenuRequirement | undefined) => MenuWishes;
}

/** Ønskene som krav. `dinners` er hvor mange middager som skal foreslås, for beløpet gjelder snittet av dem. */
export function wishRequirements(wishes: MenuWishes, dinners: number): WishRequirement[] {
  const { maxMinutes, diet, vegetarian, fish, maxPrice, repeats } = wishes;
  return [
    ...(maxMinutes === null
      ? []
      : [
          {
            requirement: { kind: "total_time", level: "krav", maxMinutes } as const,
            eased: (becomes?: MenuRequirement) => ({
              ...wishes,
              maxMinutes: becomes?.kind === "total_time" ? becomes.maxMinutes : null,
            }),
          },
        ]),
    ...(diet === null ? [] : [{ requirement: { kind: "diet", level: "krav", diet } as const }]),
    ...(vegetarian === 0 || diet !== null
      ? []
      : [
          {
            requirement: {
              kind: "diet",
              level: "krav",
              diet: "vegetarisk",
              min: vegetarian,
            } as const,
            eased: (becomes?: MenuRequirement) => ({
              ...wishes,
              vegetarian: (becomes?.kind === "diet" && becomes.min) || 0,
            }),
          },
        ]),
    ...(fish === 0 || diet !== null
      ? []
      : [
          {
            requirement: {
              kind: "main_ingredient",
              level: "krav",
              ingredientCategory: "fisk_skalldyr",
              min: fish,
            } as const,
            eased: (becomes?: MenuRequirement) => ({
              ...wishes,
              fish: (becomes?.kind === "main_ingredient" && becomes.min) || 0,
            }),
          },
        ]),
    ...(maxPrice === null
      ? []
      : [
          {
            requirement: { kind: "max_price", level: "krav", nok: maxPrice * dinners } as const,
            eased: (becomes?: MenuRequirement) => ({
              ...wishes,
              maxPrice:
                becomes?.kind === "max_price"
                  ? Math.ceil(becomes.nok / dinners / PRICE_STEP) * PRICE_STEP
                  : null,
            }),
          },
        ]),
    ...(repeats
      ? []
      : [
          {
            requirement: { kind: "no_repeats", level: "krav" } as const,
            eased: () => ({ ...wishes, repeats: true }),
          },
        ]),
  ];
}

/** «Øk tiden til 45 minutter»: endringen som gjør at det går, og ønskene den gir. */
export interface EasedWishes {
  label: string;
  wishes: MenuWishes;
}

const fewerLabel = (kind: "vegetar" | "fiske", count: number): string =>
  count === 0
    ? `Fjern kravet om ${kind}middager`
    : `Nøy deg med ${count} ${kind}${count === 1 ? "middag" : "middager"}`;

function easedLabel(from: MenuWishes, to: MenuWishes): string {
  if (from.maxMinutes !== to.maxMinutes)
    return to.maxMinutes === null ? "Fjern tidsgrensen" : `Øk tiden til ${to.maxMinutes} minutter`;
  if (from.vegetarian !== to.vegetarian) return fewerLabel("vegetar", to.vegetarian);
  if (from.fish !== to.fish) return fewerLabel("fiske", to.fish);
  if (from.maxPrice !== to.maxPrice)
    return to.maxPrice === null ? "Fjern prisgrensen" : `Øk prisen til ${to.maxPrice} kr`;
  return "La samme rett komme flere ganger";
}

/** Lettelsene motoren har prøvd, som brukeren kan velge. `offset` er kravene som står foran ønskene. */
export function easedWishes(
  own: readonly WishRequirement[],
  wishes: MenuWishes,
  relaxations: readonly Relaxation[],
  offset: number,
): EasedWishes[] {
  return relaxations.flatMap(({ requirement, becomes }) => {
    const wish = own[requirement - offset];
    if (!wish?.eased) return [];
    const eased = wish.eased(becomes);
    return [{ label: easedLabel(wishes, eased), wishes: eased }];
  });
}
