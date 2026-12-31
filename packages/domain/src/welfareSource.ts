import { z } from "zod";
import { Id } from "./common";

/**
 * Kildedyr-styrt dyrevelferd (ADR 0136).
 *
 * Dyrevelferd er en egenskap ved KILDEDYRET, ikke ved prosesseringen. Alle produkter fra samme dyr
 * deler derfor samme velferdsskår: all KUMELK (melk, fløte, smør, ost, rømme, yoghurt …) får melkeku-
 * velferden; eggeplomme/eggehvite får verpehøne-velferden; kyllingkjøttdeig/-bryst/-vinger får
 * slaktekylling-velferden. Skåren beregnes fortsatt DETERMINISTISK fra den dyrespesifikke rubrikken
 * (prinsipp 9) – kildedyret bestemmer bare HVILKEN rubrikk som gjelder.
 *
 * VIKTIG (repo-eier 2026-06-30): dette MÅ avgjøres PER INGREDIENS, ikke per kategori. Kategorien
 * `meieri` kan være ku-, geite- ELLER sauemelk (f.eks. brunost/halloumi), så en blank kategori-regel
 * ville feilattribuert kuverdier. En ingrediens uten en entydig kildedyr-vurdering (eller der vi ennå
 * mangler en rubrikk for dyret, f.eks. geit/sau) får INGEN kildedyr-velferd og forblir «Ikke vurdert»
 * (ADR 0135) – aldri en feil kuverdi.
 */

/**
 * Kildedyr vi i dag har en kildebelagt velferdsrubrikk for. Listen utvides når flere rubrikker kommer.
 * En ingrediens fra et dyr UTEN rubrikk klassifiseres bevisst ikke her – den forblir «Ikke vurdert»
 * heller enn å arve feil dyrs velferd.
 *
 * `sau` og `lam` deler velferdsrubrikken `welfare-rubric-sheep@0.1.0` (samme driftssystem; lam er
 * ungdyr), men holdes som distinkte klassifiseringer fordi de er ulike INGREDIENSER (lammekjøtt vs.
 * fårekjøtt/sauekjøtt). `geit` bruker `welfare-rubric-goat@0.1.0`. Se ADR 0137. `gris` bruker
 * `welfare-rubric-pig@0.1.0` og `slaktekylling` bruker `welfare-rubric-broiler@0.1.0`. Se ADR 0141.
 * `kalkun` bruker `welfare-rubric-turkey@0.1.0` og `and` bruker `welfare-rubric-duck@0.1.0`. Se ADR 0151.
 * `storfe` gjelder bare kjøtt og bruker `welfare-rubric-beef@0.1.0`; melk og meieri fra ku bruker `melkeku`.
 * Se ADR 20261226-rch8. `villfisk` er all villfanget fisk og bruker `welfare-rubric-wild-fish@0.1.0`; oppdrettsfisk,
 * skalldyr og bløtdyr hører ikke til der (`welfareAnimalRejection`).
 */
export const WelfareSourceAnimal = z.enum([
  "melkeku",
  "verpehøne",
  "oppdrettslaks",
  "sau",
  "lam",
  "geit",
  "gris",
  "slaktekylling",
  "kalkun",
  "and",
  "storfe",
  "villfisk",
]);
export type WelfareSourceAnimal = z.infer<typeof WelfareSourceAnimal>;

/**
 * Klassifisering av ÉN ingrediens' kildedyr (deklarativt, per ingrediens). Speiler datalån-modellen
 * (ADR 0130/0131): et kuratert seed-register i kode i dag, klart for DB/admin-redigering og
 * agent-forslag senere. `rationale` dokumenterer vurderingen for sporbarhet (f.eks. «matfløte er et
 * kumelkprodukt»).
 */
export const IngredientWelfareSource = z.object({
  /** Ingrediensen som klassifiseres (korpus- eller pipeline-utkast-id). */
  ingredientId: Id,
  /** Kildedyret ingrediensen stammer fra – avgjør hvilken velferdsrubrikk som brukes. */
  sourceAnimal: WelfareSourceAnimal,
  /** Kort begrunnelse for kildedyr-vurderingen (vises/loggføres for sporbarhet). */
  rationale: z.string().min(1),
  /**
   * Valgfri kobling til agent-kjøringen (`welfare_source_classification`) som FORESLO klassifiseringen
   * (ADR 0138). Additivt: kode-seedede/manuelle oppføringer har ingen run, mens en auto-innhentet
   * klassifisering er sporbar tilbake til agent-kjøringen.
   */
  provenanceRunId: Id.optional(),
});
export type IngredientWelfareSource = z.infer<typeof IngredientWelfareSource>;

/**
 * Union-er kode-seedede kildedyr-klassifiseringer med klassifiseringer fra en redigerbar kilde (DB),
 * der KILDEN VINNER per ingrediens («DB vinner, seed som fallback», som datalån ADR 0131). Ren funksjon
 * – delt av web og worker når DB-laget kobles på (senere slice). Siste forekomst per ingrediens vinner.
 */
export function unionIngredientWelfareSources(
  seed: readonly IngredientWelfareSource[],
  fromDb: readonly IngredientWelfareSource[],
): IngredientWelfareSource[] {
  const byId = new Map<string, IngredientWelfareSource>();
  for (const entry of seed) byId.set(entry.ingredientId, entry);
  for (const entry of fromDb) byId.set(entry.ingredientId, entry);
  return [...byId.values()];
}
