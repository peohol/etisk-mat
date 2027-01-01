/* Visningsformatering av ingrediensmengder. Når porsjoner skaleres opp/ned kan det oppstå stygge
   desimaltall (f.eks. 166,6 g) som er upraktiske å veie og måle. Vi runder derfor visningstallet til
   et fast antall gjeldende siffer (significant figures), så det blir pent og håndterbart. */

import {
  countedUnitText,
  fractionText,
  quantityText,
  type DisplayUnit,
  type IngredientPack,
  type Purchase,
} from "@etisk-mat/domain";
import type { EnvironmentUnit } from "@etisk-mat/scoring";
import type { RecipeIngredientView } from "@/lib/recipe-data";
import type { LineUnitOption } from "@/lib/recipe-line-units";

/**
 * Runder `value` til `digits` gjeldende siffer. Eksempler (2 siffer): 166,6 → 170, 12,4 → 12,
 * 225 → 230, 0,0456 → 0,046. Verdien 0 og ikke-endelige tall returneres uendret.
 *
 * Vi flytter desimaltegnet via eksponent-notasjon i en streng (`9.95e1` → 99.5) før `Math.round`,
 * i stedet for `value.toPrecision`/`Math.round(value * f) / f`. Det gir to fordeler: «halvveis»-
 * tilfeller rundes forutsigbart oppover (9,95 → 10, ikke 9,9, fordi 9,95 lagres binært som
 * 9,9499…), og vi unngår flyttalls-støy som `1600.0000000000002`. Mengder i appen ligger i normalt
 * tallområde (g/ml), så `String(value)` gir aldri eksponentform her.
 */
export function roundToSignificantDigits(value: number, digits = 2): number {
  if (!Number.isFinite(value) || value === 0) return value;
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const power = digits - 1 - magnitude;
  return Number(`${Math.round(Number(`${value}e${power}`))}e${-power}`);
}

/**
 * Formaterer en skalert mengde for visning: rundet til 2 gjeldende siffer og med norsk desimalkomma.
 */
export function fmtQty(value: number): string {
  return String(roundToSignificantDigits(value)).replace(".", ",");
}

/** Vekten på handlelista. En rund vekt fra oppskriften beholdes: 425 g er 425 g, ikke 430. Andre får to siffer. */
export const shoppingWeightText = (grams: number): string => {
  const whole = Math.round(grams);
  return Math.abs(grams - whole) < 1e-6 && whole % 25 === 0 ? String(whole) : fmtQty(grams);
};

/** Enheten en mengde vises i, og om tallet er kildens eget. */
type ShownIn = Pick<LineUnitOption, "unit" | "isExact" | "isPractical">;

/**
 * Runder en mengde til noe man kan måle opp: to gjeldende siffer, og nærmeste 5 ml når den måles i målebeger. En halv
 * kopp er 118 ml, og ⅓ kopp er 79 ml, men ingen måler nøyaktigere enn 120 og 80. Oppgir kilden selv «575 ml»
 * (`isExact`), avrundes også store mengder bare til nærmeste 5. Skjeer og stykker kan være brøker (1⅛ ts).
 */
export function roundDisplayQuantity(
  value: number,
  { unit, isExact, isPractical }: ShownIn,
): number {
  if (isPractical) return value;
  if (unit !== "g" && unit !== "ml" && fractionText(value) !== undefined) return value;
  return (unit === "ml" && value >= 20 && value < 100) || (isExact && value >= 100)
    ? Math.round(value / 5) * 5
    : roundToSignificantDigits(value);
}

/** Formatet for mengdene på ingredienslinjene, med brøk for skjeer og stykker og ellers norsk desimalkomma. */
export const displayQuantityFormat =
  (shown: ShownIn) =>
  (value: number): string => {
    const rounded = roundDisplayQuantity(value, shown);
    const fraction = shown.unit === "g" || shown.unit === "ml" ? undefined : fractionText(rounded);
    return fraction ?? String(rounded).replace(".", ",");
  };

/**
 * Mengden i løpende tekst: «180 ml», «2 fedd», «2–3 stk». Telt som én sier vi bare «1»: «1 løk», ikke «1 stk løk».
 */
export function amountText({
  quantity,
  quantityMin,
  label,
  ...shown
}: Pick<LineUnitOption, "quantity" | "quantityMin" | "label"> & ShownIn): string {
  const amount = quantityText(quantity, quantityMin, displayQuantityFormat(shown));
  return amount === "1" && label === "stk" ? amount : `${amount} ${label}`;
}

/**
 * Vekten tallene er regnet av, når den er en annen enn mengden på linjen: «ca. 260 g uten væske» (#910),
 * «ca. 1 000 g uten bein» (#868) eller «ca. 110 g tørr» (#932). Kokevann som helles av (#1121), er ikke regnet med.
 * Null når mengden gjelder som den står.
 */
export function countedWeightText(
  { edible, dryGrams, pouredOff }: Pick<RecipeIngredientView, "edible" | "dryGrams" | "pouredOff">,
  scale: number,
): string | null {
  if (pouredOff) return "helles av og er ikke regnet med";
  if (edible) return `ca. ${fmtQty(edible.grams * scale)} g ${edible.without}`;
  return dryGrams === undefined ? null : `ca. ${fmtQty(dryGrams * scale)} g tørr`;
}

/** Størrelsen på én pakning: «à 400 g». */
export const packSizeText = ({
  netGrams,
  netMl,
}: Pick<IngredientPack, "netGrams" | "netMl">): string =>
  `à ${netGrams === undefined ? `${netMl} ml` : `${netGrams} g`}`;

/** Så stor del må bli til overs av hele pakninger før lista også sier hva man trenger. */
const NOTABLE_SURPLUS = 1.1;

/**
 * Det man kjøper: «3 bokser à 400 g», «3 stk (ca. 450 g)». Blir en god del til overs, står behovet med, så man ser om
 * det man har hjemme er nok: «1 pose à 500 g (du trenger 300 g)». Behovet regnes på samme måte som vekten på
 * pakningen. Helles væsken av, er det `grams` som gjelder, for det er ikke like mye væske i alle bokser. `grams` er
 * behovet i gram, og utelates når bare antallet skal vises.
 */
export function purchaseText({ units, ratio, isDrained }: Purchase, grams?: number): string {
  const amount = units
    .map(({ count, pack }) =>
      pack ? `${count} ${countedUnitText(pack.unit, count)} ${packSizeText(pack)}` : `${count} stk`,
    )
    .join(" og ");
  if (grams === undefined) return amount;
  if (units.some(({ pack }) => pack === undefined))
    return `${amount} (${approximateAmountText(grams * ratio, "g")})`;
  if (ratio < NOTABLE_SURPLUS) return amount;
  if (isDrained) return `${amount} (du trenger ${shoppingWeightText(grams)} g uten væske)`;
  const unit = units[0]?.pack?.netGrams === undefined ? "ml" : "g";
  const bought = units.reduce(
    (sum, { count, pack }) => sum + count * (pack?.netGrams ?? pack?.netMl ?? 0),
    0,
  );
  return `${amount} (du trenger ${shoppingWeightText(bought / ratio)} ${unit})`;
}

/** En anslått mengde: «ca. 220 g». */
export const approximateAmountText = (quantity: number, unit: DisplayUnit): string =>
  `ca. ${fmtQty(quantity)} ${unit}`;

/**
 * Mengden tallene er regnet med når kilden ikke oppgir noen («regnet med ca. 29 g»). Den er et beregningsanslag, ikke
 * noe man skal måle opp. Null når mengden på linjen er oppskriftens egen.
 */
export function estimateText(
  {
    estimateBasis,
    displayQuantity,
    displayUnit,
  }: Pick<RecipeIngredientView, "estimateBasis" | "displayQuantity" | "displayUnit">,
  scale: number,
): string | null {
  if (estimateBasis === undefined || displayQuantity === undefined || displayUnit === undefined)
    return null;
  const amount = `regnet med ${approximateAmountText(displayQuantity * scale, displayUnit)}`;
  return estimateBasis === "" ? amount : `${amount}, ${estimateBasis}`;
}

const ENVIRONMENT_UNIT_LABEL: Record<EnvironmentUnit, string> = {
  kg_co2e: "kg CO₂e",
  l_water: "l",
  m2_land: "m²",
};

/**
 * Formaterer et miljøtall (per porsjon) for visning. Livsløpstall er grove anslag, så de vises med
 * samme presisjon som næringstallene – to gjeldende siffer – og ikke med faste desimaler som ville
 * sett mer presise ut enn de er (f.eks. «1 234 l» eller «12,35 kg CO₂e»).
 *
 *   formatEnvironmentValue("kg_co2e", 0.374)  → "0,37 kg CO₂e"
 *   formatEnvironmentValue("l_water", 1234)   → "1 200 l"
 */
export function formatEnvironmentValue(unit: EnvironmentUnit, amount: number): string {
  return `${roundToSignificantDigits(amount).toLocaleString("nb-NO")} ${ENVIRONMENT_UNIT_LABEL[unit]}`;
}

/**
 * Formaterer et OMTRENTLIG næringstall (ADR 0059): rundet til 2 gjeldende siffer, norsk
 * desimalkomma, og med tilde-prefiks når tallet er estimert (fordi oppskriften har ingredienser
 * med uspesifisert/uoppløselig mengde der bakgrunnsberegningen bruker sjablongmengder).
 *
 *   formatNutritionValue(284.3, "kcal")            → "~ 280 kcal"
 *   formatNutritionValue(3.49, "g")                → "~ 3,5 g"
 *   formatNutritionValue(284.3, "kcal", false)     → "280 kcal"   (eksakt, ingen tilde)
 */
export function formatNutritionValue(value: number, unit: string, approximate = true): string {
  const number = fmtQty(value);
  return `${approximate ? "~ " : ""}${number} ${unit}`.trim();
}

/**
 * Standard forbehold som vises under et omtrentlig næringspanel (ADR 0059), når minst én
 * ingrediens har uspesifisert/uoppløselig mengde.
 */
export const APPROXIMATE_NUTRITION_DISCLAIMER =
  "Fordi oppskriften inneholder ingredienser med uspesifisert mengde, er tallene over grovt estimert.";
