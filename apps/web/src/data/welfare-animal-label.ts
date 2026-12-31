import { WelfareSourceAnimal } from "@etisk-mat/domain";

/**
 * Dagligdagse etiketter for kildedyr (ADR 0136/0137/0141). Nøklet på hele `WelfareSourceAnimal`, så en ny
 * enum-verdi gir kompileringsfeil her og aldri en tom etikett.
 */
const WELFARE_ANIMAL_LABELS: Record<WelfareSourceAnimal, string> = {
  melkeku: "ku (kumelk)",
  verpehøne: "høne (egg)",
  oppdrettslaks: "oppdrettslaks",
  sau: "sau",
  lam: "lam",
  geit: "geit",
  gris: "gris",
  slaktekylling: "kylling",
  kalkun: "kalkun",
  and: "and",
  storfe: "storfe (kjøtt)",
  villfisk: "villfanget fisk",
};

/** Etiketten for et kildedyr, eller `undefined` når nøkkelen ikke er et kjent kildedyr. */
export function welfareAnimalLabel(key: string): string | undefined {
  const animal = WelfareSourceAnimal.safeParse(key);
  return animal.success ? WELFARE_ANIMAL_LABELS[animal.data] : undefined;
}
