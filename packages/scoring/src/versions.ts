/**
 * Versjonerte skåringsformler.
 *
 * Ikke-forhandlelig: ALLE skåringsformler skal være versjonerte.
 * Suffikset "-placeholder" markerer at formelen ennå ikke er en reell vurdering.
 * `health@0.1.0` er den første HEURISTISKE (ikke-placeholder, men ikke validerte) formelen –
 * se docs/scoring/health-0.1.0.md. Når en formel endres, bump versjonen og dokumentér.
 */
export const FORMULA_VERSIONS = {
  /** Heuristisk ingrediens-helseskår. 0.2.0 la til sukker + mettet fett som negative variabler. */
  health: "health@0.2.0",
  /**
   * Godkjent målmetodikk for ingrediens-helseskår: fem vektede delskårer (30/25/15/10/20).
   * Se docs/scoring/health-1.0.0.md og ADR 0032. To delskårer (næringstetthet, uheldig belastning)
   * har datagrunnlag i dag; de tre øvrige lyser opp når egne bevistyper innføres.
   */
  healthV1: "health@1.0.0",
  /** Massevektet oppskriftsaggregering av `health@0.2.0`. 0.2.1 la til per-porsjon-kontekst. */
  healthRecipe: "health-recipe@0.2.1",
  /**
   * Godkjente oppskriftsskårer (forslag 05, ADR 0037): dimensjonsspesifikk aggregering fra
   * underliggende data, publisert per 100 g (vedtatt grunnlag). Helse fra rettens næringsprofil;
   * miljø fra massevektet intensitet; dyrevelferd massevektet over animalske ingredienser;
   * etikk via vedtatt geometri/caps over rettens delskårer.
   */
  healthRecipeV1: "health-recipe@1.0.0",
  environmentRecipeV1: "environment-recipe@1.0.0",
  welfareRecipeV1: "welfare-recipe@1.0.0",
  ethicsRecipeV1: "ethics-recipe@1.0.0",
  environment: "environment@0.1.0-placeholder",
  /**
   * Godkjent målmetodikk for ingrediens-miljøskår: sju vektede delskårer (25/15/20/10/10/10/10)
   * med scenariohåndtering (konservativt estimat + samsvar i confidence). Se
   * docs/scoring/environment-1.0.0.md og ADR 0033. Tre delskårer (klima, areal, vann) har
   * datagrunnlag i dag; de fire øvrige lyser opp når egne bevistyper innføres.
   */
  environmentV1: "environment@1.0.0",
  welfare: "welfare@0.1.0-placeholder",
  /**
   * Godkjent målmetodikk for dyrevelferd: Welfare Quality-strukturen (15/20/30/20/15), planter =
   * not_applicable, streng lav-antakelse for fisk ved manglende data. Se docs/scoring/welfare-1.0.0.md
   * og ADR 0034.
   */
  welfareV1: "welfare@1.0.0",
  ethics: "ethics@0.1.0-placeholder",
  /**
   * Godkjent målmetodikk for etikk: vektet geometrisk middel av helse/miljø/dyrevelferd med
   * eksponentene 0.30/0.35/0.35 (0.50/0.50 uten dyrevelferd) + cap-/veto-regler. Se
   * docs/scoring/ethics-1.0.0.md og ADR 0035.
   */
  ethicsV1: "ethics@1.0.0",
  recipeAggregate: "recipe-aggregate@0.1.0-placeholder",
} as const;

export type FormulaKey = keyof typeof FORMULA_VERSIONS;

/** Fast tidsstempel for deterministiske eksempel-skårer i v1. */
export const EXAMPLE_COMPUTED_AT = "2026-06-06T00:00:00.000Z";
