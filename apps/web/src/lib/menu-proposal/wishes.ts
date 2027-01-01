import { z } from "zod";
import type { MenuRequirement } from "@etisk-mat/domain";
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
    /** Minst så mange av de foreslåtte middagene skal være vegetariske. */
    vegetarian: z.number().int().min(0).max(MAX_PROPOSED_DAYS).default(0),
    /** Samme rett kan komme flere ganger. */
    repeats: z.boolean().default(false),
  })
  .strict();
export type MenuWishes = z.infer<typeof MenuWishes>;
export const NO_WISHES: MenuWishes = MenuWishes.parse({});

interface WishRequirement {
  requirement: MenuRequirement;
  /** Ønskene når kravet lettes til dette, eller faller bort. */
  eased: (becomes: MenuRequirement | undefined) => MenuWishes;
}

export function wishRequirements(wishes: MenuWishes): WishRequirement[] {
  const { maxMinutes, vegetarian, repeats } = wishes;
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
    ...(vegetarian === 0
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

const easedLabel = (from: MenuWishes, to: MenuWishes): string =>
  from.maxMinutes !== to.maxMinutes
    ? to.maxMinutes === null
      ? "Fjern tidsgrensen"
      : `Øk tiden til ${to.maxMinutes} minutter`
    : from.vegetarian !== to.vegetarian
      ? to.vegetarian === 0
        ? "Fjern kravet om vegetarmiddager"
        : `Nøy deg med ${to.vegetarian} vegetar${to.vegetarian === 1 ? "middag" : "middager"}`
      : "La samme rett komme flere ganger";

/** Lettelsene motoren har prøvd, som brukeren kan velge. `offset` er kravene som står foran ønskene. */
export function easedWishes(
  wishes: MenuWishes,
  relaxations: readonly Relaxation[],
  offset: number,
): EasedWishes[] {
  const own = wishRequirements(wishes);
  return relaxations.flatMap(({ requirement, becomes }) => {
    const wish = own[requirement - offset];
    if (!wish) return [];
    const eased = wish.eased(becomes);
    return [{ label: easedLabel(wishes, eased), wishes: eased }];
  });
}
