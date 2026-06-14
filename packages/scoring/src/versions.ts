/**
 * Versjonerte skåringsformler.
 *
 * Ikke-forhandlelig: ALLE skåringsformler skal være versjonerte. Når en formel endres, bump
 * versjonen og dokumentér i docs/scoring/. Pensjonerte versjoner (placeholderne og de heuristiske
 * health@0.x/health-recipe@0.x) er fjernet fra koden, men dokumentasjonen deres beholdes som
 * historikk i docs/scoring/.
 */
export const FORMULA_VERSIONS = {
  /**
   * Godkjent målmetodikk for ingrediens-helseskår: fem vektede delskårer (30/25/15/10/20).
   * Se docs/scoring/health-1.0.0.md og ADR 0032. To delskårer (næringstetthet, uheldig belastning)
   * har datagrunnlag i dag; de tre øvrige lyser opp når egne bevistyper innføres.
   */
  healthV1: "health@1.0.0",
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
  /**
   * Godkjent velferdsrubrikk: avbilder rådata (sjøfasedødelighet m.m.) → `wq_*`-delskårer for
   * oppdrettsfisk. Konservativ (streng fiskemodell). Se docs/scoring/welfare-rubric-0.1.0.md og
   * ADR 0038. Mater `welfare@1.0.0`.
   */
  welfareRubric: "welfare-rubric@0.1.0",
  /**
   * Velferdsrubrikk for verpehøns (egg): avbilder norske, kildebelagte velferdsfakta (bur-forbud,
   * DVP, fjørfehelse) til wq_*-delskårene. Foreløpig/konservativ – kvalitativt forankret (Animalia
   * beregner ikke verpehøne-dødelighet). Se ADR 0041. Mater `welfare@1.0.0`.
   */
  welfareRubricHen: "welfare-rubric-hen@0.1.0",
  /**
   * Velferdsrubrikk for melkeku (meieri): avbilder norske, kildebelagte velferdsfakta (løsdriftskrav,
   * beite-/mosjonskrav, dyrevelferdsprogram storfe, svært god dyrehelse/lavt legemiddelforbruk) til
   * wq_*-delskårene. Foreløpig/konservativ – kvalitativt forankret (ingen ren dødelighetsanker, som
   * verpehøns). Tidlig ku-/kalv-separasjon er en kjent melkebruksvelferd-bekymring som trekker ned.
   * Se ADR 0075. Mater `welfare@1.0.0`.
   */
  welfareRubricCattle: "welfare-rubric-cattle@0.1.0",
  /**
   * Avskogings-/biodiversitetsrubrikk: avbilder en råvares DeDuCE-dokumenterte avskogingsrisiko til en
   * biodiversitets-delskårverdi [0,100]. Risikoflagg, ikke per-kg-mål. Se ADR 0044. Mater
   * `environment@1.0.0`.
   */
  deforestationRisk: "deforestation-risk@0.1.0",
  /**
   * Godkjent målmetodikk for ingrediens-miljøskår: sju vektede delskårer (25/15/20/10/10/10/10)
   * med scenariohåndtering (konservativt estimat + samsvar i confidence). Se
   * docs/scoring/environment-1.0.0.md og ADR 0033. Tre delskårer (klima, areal, vann) har
   * datagrunnlag i dag; de fire øvrige lyser opp når egne bevistyper innføres.
   */
  environmentV1: "environment@1.0.0",
  /**
   * Godkjent målmetodikk for dyrevelferd: Welfare Quality-strukturen (15/20/30/20/15), planter =
   * not_applicable, streng lav-antakelse for fisk ved manglende data. Se docs/scoring/welfare-1.0.0.md
   * og ADR 0034.
   */
  welfareV1: "welfare@1.0.0",
  /**
   * Godkjent målmetodikk for etikk: vektet geometrisk middel av helse/miljø/dyrevelferd med
   * eksponentene 0.30/0.35/0.35 (0.50/0.50 uten dyrevelferd) + cap-/veto-regler. Se
   * docs/scoring/ethics-1.0.0.md og ADR 0035.
   */
  ethicsV1: "ethics@1.0.0",
} as const;

export type FormulaKey = keyof typeof FORMULA_VERSIONS;
