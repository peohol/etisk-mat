import { MAX_SERVINGS, QuantityMode } from "@etisk-mat/domain";

/* Matlagingsmodusen skal vise de samme mengdene som oppskriftssiden den ble startet fra. Valgene følger med i
   adressen, så de også gjelder uten konto og etter en ny innlasting. */

export interface CookChoices {
  servings?: number;
  targetKcal?: number;
  quantityMode?: QuantityMode;
}

type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/** Lenken til matlagingsmodusen, med valgene leseren ser på siden. */
export function cookHref(
  slug: string,
  { servings, targetKcal, quantityMode }: CookChoices,
): string {
  const params = new URLSearchParams();
  if (servings !== undefined) params.set("porsjoner", String(servings));
  if (targetKcal !== undefined) params.set("kcal", String(targetKcal));
  if (quantityMode !== undefined) params.set("mengder", quantityMode);
  const query = params.toString();
  return `/oppskrifter/${slug}/cook${query ? `?${query}` : ""}`;
}

/**
 * Porsjonene i matlagingsmodusen. En rett åpnet fra kalenderen lages som planlagt. Ellers gjelder det leseren valgte på
 * oppskriftssiden, også når den samme retten står i kalenderen i dag.
 */
export function cookedServings(
  { servings: chosen }: CookChoices,
  planned: { servings: number | null | undefined; isOpenedFromCalendar: boolean } | null,
  recipeServings: number,
): number {
  const ofTheDay = planned?.servings ?? undefined;
  return (
    (planned?.isOpenedFromCalendar ? ofTheDay : undefined) ?? chosen ?? ofTheDay ?? recipeServings
  );
}

/**
 * Kcal-målet i matlagingsmodusen. Lenken fra oppskriftssiden har alltid porsjonene med, så mangler de, har leseren ikke
 * valgt noe der, og brukerens faste mål gjelder, som på handlelista.
 */
export const cookedTargetKcal = (
  { servings, targetKcal }: CookChoices,
  standard: number | null,
): number | null => targetKcal ?? (servings === undefined ? standard : null);

/** Valgene i adressen. Alt som ikke er gyldig, ses bort fra. */
export function cookChoices(params: SearchParams): CookChoices {
  const numberOf = (name: string, max: number) => {
    const value = Number([params[name]].flat()[0]);
    return value > 0 && value <= max ? value : undefined;
  };
  const servings = numberOf("porsjoner", MAX_SERVINGS);
  const mode = QuantityMode.safeParse([params.mengder].flat()[0]);
  return {
    ...(servings !== undefined && Number.isInteger(servings) ? { servings } : {}),
    targetKcal: numberOf("kcal", 5000),
    quantityMode: mode.success ? mode.data : undefined,
  };
}
