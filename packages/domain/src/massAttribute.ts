import type { Ingredient } from "./ingredient";

/**
 * Vektene om en ingrediens som vises med kilde og kan lånes fra en lignende matvare (ADR 0184 pkt. 15):
 * tettheten, vekten av et helt stykke og vekten av en skive (#922). Navnene er de samme som i
 * `AttributeProvenance`.
 */
export const MASS_ATTRIBUTES = [
  "densityGramPerMl",
  "gramPerPiece",
  "gramPerCountedUnit.skive",
] as const;
export type MassAttribute = (typeof MASS_ATTRIBUTES)[number];

/** Feltene på ingrediensen vektene står i. */
export type MassFields = Pick<
  Ingredient,
  "densityGramPerMl" | "gramPerPiece" | "gramPerCountedUnit"
>;

export const isMassAttribute = (attribute: string): attribute is MassAttribute =>
  (MASS_ATTRIBUTES as readonly string[]).includes(attribute);

/** Verdien ingrediensen har for vekten, eller `undefined`. */
export function massValueOf(facts: MassFields, attribute: MassAttribute): number | undefined {
  return attribute === "gramPerCountedUnit.skive"
    ? facts.gramPerCountedUnit?.skive
    : facts[attribute];
}

/** Vekten i feltet den hører til. */
export function massFieldsOf(attribute: MassAttribute, value: number): MassFields {
  return attribute === "gramPerCountedUnit.skive"
    ? { gramPerCountedUnit: { skive: value } }
    : { [attribute]: value };
}
