/**
 * Versjonerte skåringsformler.
 *
 * Ikke-forhandlelig: ALLE skåringsformler skal være versjonerte.
 * Suffikset "-placeholder" markerer at formelen ennå ikke er en reell vurdering.
 * Når en reell formel innføres, bump versjonen (f.eks. "health@1.0.0") og
 * dokumentér endringen i docs/scoring/.
 */
export const FORMULA_VERSIONS = {
  health: "health@0.1.0-placeholder",
  environment: "environment@0.1.0-placeholder",
  welfare: "welfare@0.1.0-placeholder",
  ethics: "ethics@0.1.0-placeholder",
  hedonism: "hedonism@0.1.0-placeholder",
  recipeAggregate: "recipe-aggregate@0.1.0-placeholder",
} as const;

export type FormulaKey = keyof typeof FORMULA_VERSIONS;

/** Fast tidsstempel for deterministiske eksempel-skårer i v1. */
export const EXAMPLE_COMPUTED_AT = "2026-06-06T00:00:00.000Z";
