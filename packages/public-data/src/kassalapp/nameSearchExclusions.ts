/**
 * Markører (lowercase delstrenger) for Kassalapp-produkter som ikke er en representativ råvarepris:
 * økologisk/premium-ytterpunkter (repo-eier-valg), tydelig bearbeidede/sammensatte former, og
 * barnemat/snacks. De holder varer utenfor «typisk spenn» i batch-innhentingen og flagger kandidatene
 * agenten velger blant. De avgjør aldri alene hvilken vare en pris hentes fra: «babyspinat» og
 * «snackstomater» er legitime råvarer, og ingen navneregel kan avgjøre om en vare er ingrediensen.
 */
export const KASSALAPP_NONREPRESENTATIVE_MARKERS: readonly string[] = [
  "økologisk",
  "organic",
  "øko ",
  "demeter",
  "biodynamisk",
  "premium",
  "luksus",
  "gourmet",
  "stappe",
  "mos",
  "puré av",
  "suppe",
  "grøt",
  "smoothie",
  "puffs",
  "puffer",
  "snack",
  "baby",
  "ellas",
  "semper",
  "nestle",
  "nestlé",
  "lillego",
];
