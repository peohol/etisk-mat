// Ren sjekk av redaksjonens regler for hull (ADR 0184). Ingen database her, så den kan enhetstestes.
import { rulesGranting, type Clarification, type IngredientGapDimension } from "@etisk-mat/domain";

/** Ingrediensen en regel vurderes mot: id og slug gjelder begge, kategorien kan avgrense. */
interface RuleSubject {
  ingredientId: string;
  slug: string;
  category: string;
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["assume_water_density"]` på valgt svar) til å regne
 * ingrediensen som vann (1 g/ml) i prisutregningen når ingen godkjent kilde har tettheten? Tettheten er
 * en egenskap ved ingrediensen, ikke ved oppgaven, så målet er prisen uansett oppgavetype.
 */
export function ruleAllowsWaterDensity(
  rules: readonly Clarification[],
  subject: RuleSubject,
): boolean {
  return (
    rulesGranting(rules, "assume_water_density", {
      ingredientKeys: [subject.ingredientId, subject.slug],
      category: subject.category,
      dimension: "price",
    }).length > 0
  );
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["counted_spice_without_weight"]` på valgt svar) til at
 * et helt krydder oppgitt i stykk (laurbærblad, kanelstang) ikke trenger gramvekt for å være
 * publiseringsklar? `wholeSpice` avgjøres av skåringen (`resolveRecipeMassLines`), så alle bruker samme
 * regel. Gjelder bare telte linjer uten kjent vekt per stykk (ADR 0190 pkt. 8).
 */
export function ruleAllowsCountedSpiceWithoutWeight(
  rules: readonly Clarification[],
  subject: RuleSubject & { wholeSpice: boolean },
): boolean {
  // Regelen gjelder hele krydder som tas ut før servering (det repo-eier svarte på), ikke alt i
  // kategorien: telte ferske urter spises og skal fortsatt ha vekt.
  if (!subject.wholeSpice) return false;
  return (
    rulesGranting(rules, "counted_spice_without_weight", {
      ingredientKeys: [subject.ingredientId, subject.slug],
      category: subject.category,
    }).length > 0
  );
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["allow_not_applicable"]` på valgt svar) til å merke
 * hullet «ikke aktuelt» selv om det i prinsippet kan fylles (ADR 0190 pkt. 9)? Målet er hullets dimensjon.
 */
export function ruleAllowsNotApplicable(
  rules: readonly Clarification[],
  subject: RuleSubject & { dimension: IngredientGapDimension },
): boolean {
  return (
    rulesGranting(rules, "allow_not_applicable", {
      ingredientKeys: [subject.ingredientId, subject.slug],
      category: subject.category,
      dimension: subject.dimension,
    }).length > 0
  );
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["drained_fraction"]` på valgt svar) til å prise en vare i
 * lake uten oppgitt avrent vekt med standardens kildebelagte andel (ADR 0191)? Gjelder pris.
 */
export function ruleAllowsDrainedFraction(
  rules: readonly Clarification[],
  subject: RuleSubject,
): boolean {
  return (
    rulesGranting(rules, "drained_fraction", {
      ingredientKeys: [subject.ingredientId, subject.slug],
      category: subject.category,
      dimension: "price",
    }).length > 0
  );
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["foreign_dairy_proxy"]` på det valgte svaret) til at
 * importert meieri får vurderingen for norsk melkeku som stedfortreder (ADR 0190 pkt. 7)? Målet er
 * velferdshullet som `fill_gap`-oppgave. Svarteksten tolkes aldri.
 */
export function ruleAllowsForeignDairyProxy(
  rules: readonly Clarification[],
  subject: RuleSubject,
): boolean {
  return (
    rulesGranting(rules, "foreign_dairy_proxy", {
      ingredientKeys: [subject.ingredientId, subject.slug],
      category: subject.category,
      dimension: "welfare",
      taskKind: "fill_gap",
    }).length > 0
  );
}

/**
 * Gir en avgjort regel eksplisitt lov (`grants: ["fill_environment_hole"]` på det valgte svaret) til at
 * agenter fyller dette ærlige miljøhullet? Målet er hullet som `fill_gap`-oppgave, så en regel avgrenset
 * til andre oppgavetyper gir ingen lov. Svarteksten tolkes aldri.
 */
export function ruleAllowsEnvironmentHole(
  rules: readonly Clarification[],
  gap: RuleSubject,
): boolean {
  return (
    rulesGranting(rules, "fill_environment_hole", {
      ingredientKeys: [gap.ingredientId, gap.slug],
      category: gap.category,
      dimension: "environment",
      taskKind: "fill_gap",
    }).length > 0
  );
}
