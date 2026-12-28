import type { IngredientCategory } from "@etisk-mat/domain";

/**
 * Versjonen av koblingen under. Økes når en kobling endres, for da endres anslåtte priser. Testen låser
 * innholdet til versjonen, og endringene føres i `docs/scoring/recipe-price-1.2.0.md`.
 */
export const SSB_GROUP_MAPPING_VERSION = "1.2.0";

/**
 * Hvilken varegruppe i SSBs konsumprisindeks (tabell 14700) en gammel butikkpris justeres med. Koblingen er
 * et faglig valg: den nærmeste gruppen for butikkvaren prisen bygger på (frossen spinat følger «Fryste
 * grønnsaker»). Ingredienser som ikke står her, følger gruppen for kategorien sin. Kunnskap har gått
 * gjennom koblingen (#730).
 *
 * Mangler SSB tall for gruppen så langt tilbake som prisen, brukes gruppen over (se `priceIndex.ts`).
 */
export const SSB_GROUP_BY_INGREDIENT: Readonly<Record<string, string>> = {
  // Korn, mel og bakervarer
  "ing-kokt-ris": "01.1.1.1_1", // Ris
  "ing-mvt-bulgurgryn": "01.1.1.1_2", // Korn og gryn
  "ing-mvt-havregryn": "01.1.1.4_1", // Frokostkorn
  "ing-mvt-hvetemel": "01.1.1.2_1", // Mel
  "ing-mvt-loff": "01.1.1.3_1", // Brød
  "ing-mvt-pitabrod": "01.1.1.3_8", // Hamburger-/pølse-/pitabrød
  "ing-mvt-lasagneplater": "01.1.1.5_1", // Pasta og couscos
  "ing-pasta": "01.1.1.5_1",
  // Kjøtt, fisk og skalldyr
  "ing-oksekjott": "01.1.2.2_1", // Storfe- og kalvekjøtt
  "ing-kalvekjott": "01.1.2.2_1",
  "ing-svinekjott": "01.1.2.2_2", // Svinekjøtt
  "ing-svin-char-siu": "01.1.2.2_2",
  "ing-kylling": "01.1.2.2_4", // Fjørfe
  "ing-bacon": "01.1.2.3_2", // Bacon
  "ing-mvt-reker": "01.1.3.4_1", // Fryste skalldyr
  // Meieri og egg
  "ing-mvt-melk": "01.1.4.2_1", // Fersk lettmelk
  "ing-mvt-kremflote": "01.1.4.3_1", // Fløte
  "ing-mvt-matflote": "01.1.4.3_1",
  "ing-mozzarella": "01.1.4.5_1", // Ost og osteprodukter
  "ing-fersk-mozzarella": "01.1.4.5_1", // Som mozzarella (#802)
  "ing-mvt-feta": "01.1.4.5_1",
  "ing-mvt-gulost": "01.1.4.5_1",
  "ing-mvt-parmesan": "01.1.4.5_1",
  "ing-yoghurt": "01.1.4.6_1", // Yoghurt
  "ing-kjernemelk": "01.1.4.6_3", // Syrnet melk og andre melkedrikker
  "ing-mvt-egg": "01.1.4.8_1", // Egg
  // Olje og smør
  "ing-mvt-olivenolje": "01.1.5.1_1", // Vegetabilske oljer
  "ing-mvt-rapsolje": "01.1.5.1_1",
  "ing-mvt-solsikkeolje": "01.1.5.1_1",
  "ing-mvt-smor": "01.1.5.2_1", // Smør
  // Frukt, nøtter og juice
  "ing-mvt-banan": "01.1.6.1_1", // Bananer
  "ing-mvt-avokado": "01.1.6.1_2", // Mango, ananas og andre ferske tropiske frukter
  "ing-mvt-vannmelon": "01.1.6.5_2", // Melon
  "ing-mvt-pekannotter": "01.1.6.8_1", // Nøtter og rene nøtteblandinger
  "ing-limesaft": "01.2.1.0_1", // Juice, nektar
  "ing-mvt-sitronsaft": "01.2.1.0_1",
  // Grønnsaker, poteter og belgfrukter
  "ing-mvt-hodekal": "01.1.7.1_2", // Brokkoli, blomkål og andre kålgrønnsaker
  "ing-pak-choi": "01.1.7.1_2",
  "ing-mvt-agurk": "01.1.7.2_1", // Agurk
  "ing-mvt-tomat": "01.1.7.2_2", // Tomater
  "ing-chili": "01.1.7.2_3", // Paprika og andre fruktbærende ferske grønnsaker
  "ing-mvt-jalape-o": "01.1.7.2_3",
  "ing-mvt-paprika": "01.1.7.2_3",
  "ing-mvt-paprika-gronn": "01.1.7.2_3",
  "ing-mvt-gulrot": "01.1.7.4_1", // Rotgrønnsaker
  "ing-mvt-kalrot": "01.1.7.4_1",
  "ing-mvt-nepe": "01.1.7.4_1",
  "ing-mvt-pastinakk": "01.1.7.4_1",
  "ing-mvt-hvitlok": "01.1.7.4_2", // Andre friske grønnsaker
  "ing-mvt-lok": "01.1.7.4_2",
  "ing-mvt-stangselleri": "01.1.7.4_2",
  "ing-rodlok": "01.1.7.4_2",
  "ing-sopp": "01.1.7.4_2",
  "ing-mvt-potet": "01.1.7.5_1", // Poteter
  "ing-mvt-sotpotet": "01.1.7.5", // Poteter og andre ferske knollvekster
  "ing-mvt-erter": "01.1.7.6_1", // Bønner, linser og andre tørkede belgfrukter
  "ing-mvt-kikerter": "01.1.7.6_1",
  "ing-mvt-rode-linser": "01.1.7.6_1",
  "ing-mvt-mais": "01.1.7.8_1", // Fryste grønnsaker
  "ing-spinat": "01.1.7.8_1",
  "ing-mvt-plantebasert-middagsdeig": "01.1.7.9_3", // Plantebasert kjøtterstatning
  "ing-mvt-hermetiske-tomater": "01.1.7.9_5", // Konserverte tomater
  "ing-mvt-tomatpure": "01.1.7.9_5",
  "ing-mvt-oliven": "01.1.7.9_9", // Andre konserverte grønnsaker
  // Sukker og søtt
  "ing-brunt-sukker": "01.1.8.1_1", // Farin, sukkerbiter og raffinade
  "ing-mvt-sukker": "01.1.8.1_1",
  "ing-lonnesirup": "01.1.8.2_1", // Søtningsmidler og sirup
  "ing-syltetoy": "01.1.8.3_1", // Syltetøy og marmelade
  "ing-mvt-honning": "01.1.8.3_2", // Honning, fruktkompotter/-pureer og gelé
  // Smakstilsetninger, urter og bakevarer
  "ing-mvt-havsalt": "01.1.9.3_1", // Salt
  "ing-mvt-salt": "01.1.9.3_1",
  "ing-mvt-chilisaus": "01.1.9.3_2", // Sauser og kraft
  "ing-mvt-miso": "01.1.9.3_2",
  "ing-mvt-soyasaus": "01.1.9.3_2",
  "ing-dijonsennep": "01.1.9.3_3", // Ketchup, sennep
  "ing-mvt-majones": "01.1.9.3_9", // Dressing, majones og lignende
  "ing-mvt-balsamicoeddik": "01.1.9.3", // Salt, smaksforsterkning, sauser og annet tilbehør
  "ing-mvt-eplecidereddik": "01.1.9.3",
  "ing-vineddik": "01.1.9.3",
  "ing-chiliflak": "01.1.9.4_1", // Krydder, urter og frø
  "ing-italiensk-krydder": "01.1.9.4_1",
  "ing-kajennepepper": "01.1.9.4_1",
  "ing-krydder-til-stekt-ris": "01.1.9.4_1",
  "ing-mvt-basilikum": "01.1.9.4_1",
  "ing-mvt-chilipulver": "01.1.9.4_1",
  "ing-mvt-dill": "01.1.9.4_1",
  "ing-mvt-hvitlokspulver": "01.1.9.4_1",
  "ing-mvt-kanel": "01.1.9.4_1",
  "ing-mvt-koriander": "01.1.9.4_1",
  "ing-mvt-korianderfro": "01.1.9.4_1",
  "ing-mvt-laurbaerblad": "01.1.9.4_1",
  "ing-mvt-muskatnott": "01.1.9.4_1",
  "ing-mvt-pepper": "01.1.9.4_1",
  "ing-mvt-persille": "01.1.9.4_1",
  "ing-mvt-spisskummen": "01.1.9.4_1",
  "ing-vaniljeekstrakt": "01.1.9.4_1",
  "ing-mvt-bakepulver": "01.1.9.9_2", // Tilbehør baking
  "ing-mvt-natron": "01.1.9.9_2",
};

/** Gruppen for ingredienser uten egen kobling. */
export const SSB_GROUP_BY_CATEGORY: Readonly<Record<IngredientCategory, string>> = {
  korn: "01.1.1", // Brød og kornprodukter
  grønnsak: "01.1.7", // Grønnsaker og belgfrukter
  frukt: "01.1.6", // Frukt og nøtter
  belgfrukt: "01.1.7",
  nøtter_frø: "01.1.6.8", // Rå nøtter
  meieri: "01.1.4", // Melk, ost, egg og andre meieriprodukter
  kjøtt: "01.1.2", // Kjøtt
  fisk_skalldyr: "01.1.3", // Fisk og annen sjømat
  egg: "01.1.4.8", // Egg
  fett_olje: "01.1.5", // Oljer og fett
  krydder_urter: "01.1.9.4", // Krydder, urter og frø
  sauser_smakstilsetninger: "01.1.9.3", // Salt, smaksforsterkning, sauser og annet tilbehør
  tørrvarer_bakevarer: "01.1", // Matvarer
  annet: "01.1",
};

/** Gruppen når verken ingrediensen eller kategorien er kjent: matvarer. */
const ALL_FOOD_GROUP = "01.1";

/**
 * Gruppen over i SSBs inndeling: «01.1.7.2_2» → «01.1.7.2» → «01.1.7» → «01.1». Null for de videste
 * gruppene (matvarer og alkoholfrie drikkevarer).
 */
export function parentSsbGroup(code: string): string | null {
  const isWidest = code.split(".").length <= 2;
  return isWidest ? null : code.replace(/[._][^._]+$/, "");
}

/** Varegruppen for en ingrediens. Ukjent ingrediens uten kategori følger alle matvarer. */
export function ssbGroupFor(ingredientId: string, category?: IngredientCategory): string {
  return (
    SSB_GROUP_BY_INGREDIENT[ingredientId] ??
    (category ? SSB_GROUP_BY_CATEGORY[category] : ALL_FOOD_GROUP)
  );
}

/** Alle gruppene vi henter fra SSB: de koblede og gruppene over dem. */
export const SSB_PRICE_GROUP_CODES: readonly string[] = (() => {
  const codes = new Set<string>();
  for (const code of [
    ...Object.values(SSB_GROUP_BY_INGREDIENT),
    ...Object.values(SSB_GROUP_BY_CATEGORY),
  ]) {
    for (let group: string | null = code; group !== null; group = parentSsbGroup(group)) {
      codes.add(group);
    }
  }
  return [...codes].sort();
})();
