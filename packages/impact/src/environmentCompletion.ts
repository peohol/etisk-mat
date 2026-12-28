/**
 * Miljøtallene Poore & Nemecek ikke har: økotoksisitet og avskogingsrisiko (#801).
 *
 * P&N gir fem tall (klima, areal, vann, forsuring, overgjødsling). Skåren bruker også økotoksisitet fra
 * AGRIBALYSE og avskogingsrisiko fra rubrikken. Her velges AGRIBALYSE-raden for ingredienser med P&N-tall;
 * tallet leses fra snapshotet. Risikoen følger av P&N-produktet (`suggestBiodiversityRisk`).
 */

/** AGRIBALYSE-raden økotoksisiteten hentes fra, for en ingrediens med klimatall fra P&N. */
export interface EcotoxSelection {
  readonly ingredientId: string;
  /** «Code AGB» i snapshotet. */
  readonly code: string;
  /** Hvorfor raden er valgt, når den ikke er samme vare. */
  readonly rationale?: string;
  /** Raden er en annen, lignende vare. Tallet lagres da med lavere sikkerhet. */
  readonly standIn?: true;
}

export const ECOTOX_SELECTION: readonly EcotoxSelection[] = [
  { ingredientId: "ing-mvt-agurk", code: "20019" },
  { ingredientId: "ing-mvt-asparges", code: "20279" },
  { ingredientId: "ing-mvt-banan", code: "13005" },
  { ingredientId: "ing-mvt-bringebaer", code: "13015" },
  {
    ingredientId: "ing-mvt-bulgurgryn",
    code: "9681",
    standIn: true,
    rationale: "Tørr couscous, også forkokt durumhvete. AGRIBALYSE har ikke bulgur.",
  },
  { ingredientId: "ing-mvt-egg", code: "22000" },
  { ingredientId: "ing-mvt-erter", code: "20515", rationale: "Tørre erter." },
  { ingredientId: "ing-mvt-feta", code: "12061" },
  { ingredientId: "ing-mvt-hodekal", code: "20116" },
  { ingredientId: "ing-mvt-kalrot", code: "20201" },
  { ingredientId: "ing-mvt-kikerter", code: "20516", rationale: "Tørre kikerter." },
  {
    ingredientId: "ing-mvt-kremflote",
    code: "19410",
    rationale: "Fløte med 30 % fett er den feteste i AGRIBALYSE; kremfløte har 37 %.",
  },
  {
    ingredientId: "ing-mvt-loff",
    code: "7012",
    rationale: "Vanlig fransk hvetebrød, også fint brød av hvetemel, vann, gjær og salt.",
  },
  { ingredientId: "ing-mvt-matflote", code: "19431", rationale: "Fløte med 15–20 % fett." },
  { ingredientId: "ing-mvt-nepe", code: "20064" },
  { ingredientId: "ing-mvt-paprika-gronn", code: "20085" },
  { ingredientId: "ing-mvt-pastinakk", code: "20181" },
  { ingredientId: "ing-mvt-persille", code: "11014" },
  { ingredientId: "ing-mvt-pitabrod", code: "7180" },
  { ingredientId: "ing-mvt-reker", code: "10021" },
  { ingredientId: "ing-mvt-sitronsaft", code: "2028" },
  { ingredientId: "ing-mvt-solsikkeolje", code: "17440" },
  { ingredientId: "ing-mvt-stangselleri", code: "20023" },
  { ingredientId: "ing-mvt-tomat", code: "20047_1" },
  { ingredientId: "ing-mvt-vannmelon", code: "13036" },
  { ingredientId: "ing-yoghurt", code: "19593" },
  // Ingredienser med klimatall fra databasen (se AGENT_FILLED_PRODUCTS).
  { ingredientId: "ing-bonnespirer", code: "20183" },
  { ingredientId: "ing-chili", code: "20151" },
  { ingredientId: "ing-kikerter", code: "20516", rationale: "Tørre kikerter." },
  {
    ingredientId: "ing-kjernemelk",
    code: "19801",
    standIn: true,
    rationale: "Naturell, mager syrnet melk. AGRIBALYSE har ikke kjernemelk.",
  },
  {
    ingredientId: "ing-limesaft",
    code: "2028",
    standIn: true,
    rationale: "Ren sitronsaft. AGRIBALYSE har ikke limesaft.",
  },
  { ingredientId: "ing-mozzarella", code: "19590" },
  { ingredientId: "ing-mvt-basilikum", code: "11033" },
  { ingredientId: "ing-mvt-dill", code: "11093" },
  { ingredientId: "ing-mvt-pekannotter", code: "15026" },
  { ingredientId: "ing-mvt-sotpotet", code: "4101" },
  { ingredientId: "ing-pasta", code: "9810" },
  { ingredientId: "ing-spinat", code: "20059" },
];

/**
 * P&N-produktet agentene valgte i databasen før fyllingen også ga avskogingsrisiko (#801). Nye fyllinger
 * lagrer risikoen selv, så lista skal ikke vokse.
 */
export const AGENT_FILLED_PRODUCTS: Readonly<Record<string, string>> = {
  "ing-bonnespirer": "Other Pulses",
  "ing-chili": "Other Vegetables",
  "ing-kikerter": "Other Pulses",
  "ing-kjernemelk": "Milk",
  "ing-limesaft": "Citrus Fruit",
  "ing-mozzarella": "Cheese",
  "ing-mvt-basilikum": "Other Vegetables",
  "ing-mvt-dill": "Other Vegetables",
  "ing-mvt-pekannotter": "Nuts",
  "ing-mvt-sotpotet": "Root Vegetables",
  "ing-pasta": "Wheat & Rye (Bread)",
  "ing-spinat": "Other Vegetables",
};
