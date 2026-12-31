/**
 * Klientrygg, ren modell for INTERAKTIV enhetsveksling i oppskriftens ingredientliste (Fase 6).
 *
 * Forener de to tidligere, overlappende delene – volum-veksleren (ml↔ts↔ss) og det komplementære
 * masse↔volum-hintet – i ÉN «syklus»-modell bygget på domenets `displayUnitOptions` (ADR 0119). En
 * linje kan nå klikk-veksle gjennom ALLE gyldige visningsenheter (g↔ml↔ts↔ss↔stk) ut fra linjens
 * tetthet/standardvekt, mens 60 ml-regelen og delenhets-semantikken (ADR 0099) bevares.
 *
 * Bevisst i en EGEN modul uten server-avhengigheter: `recipe-data.ts` trekker inn Node-moduler via
 * snapshot-hashen, så en `client`-komponent kan bare TYPE-importere derfra. `@etisk-mat/domain` er
 * ren Zod uten Node-avhengigheter, så denne modulen er klientrygg.
 */

import {
  countedUnitText,
  displayUnitOptions,
  scaledCanonical,
  type DisplayUnit,
  type DisplayUnitOption,
  type IngredientPack,
  type QuantityLine,
} from "@etisk-mat/domain";

/** Minimal linjeform veksleren trenger (strukturell delmengde av `RecipeIngredientView`). */
export type CycleLine = QuantityLine;

/** Grov enhetstype, brukt til å finne det komplementære målet (masse↔volum). */
export type UnitKind = "mass" | "volume" | "count";

/** Én valgbar visning av en ingredienslinje, skalert med porsjonene. */
export interface LineUnitOption {
  unit: DisplayUnit;
  /**
   * Stabil nøkkel for vekslesyklusen: enhet + ev. delenhet («g», «ml», «stk», «stk:fedd»). En ingrediens
   * med BÅDE hel-vare-vekt og delenhet-vekt gir to strukturelt-`stk`-alternativer (ADR 0123); de skilles
   * på `countedUnit`, så vekslingen ikke kan forveksle «stk» (hel vare) og «fedd» (delenhet).
   */
  key: string;
  /** Telt delenhet-etikett (fedd/skive/båt) når denne visningen er en delenhet; ellers utelatt. */
  countedUnit?: string;
  /** Etikett som vises (countedUnit for delenheter, ellers selve enheten). */
  label: string;
  /** Skalert mengde i denne enheten (UAVRUNDET – visningslaget avrunder). */
  quantity: number;
  /** Nedre verdi i samme enhet, når kilden oppgir et intervall. Skaleres likt. */
  quantityMin?: number;
  /** Avhenger av ingrediensdata (tetthet/standardvekt) ⇒ vises som anslag («~»). */
  derived: boolean;
  /** Kildens eget metriske mål, som ikke avrundes slik en omregnet mengde gjør. */
  isExact?: true;
  /** Mengden er alt valgt av motoren for praktiske mengder (#998), og avrundes ikke en gang til. */
  isPractical?: true;
  /** Hele pakninger mengden består av. */
  pack?: IngredientPack;
  kind: UnitKind;
}

/** Stabil nøkkel for en visning: enhet alene, eller «enhet:delenhet» for en telt delenhet. */
export function lineUnitKey(unit: DisplayUnit, countedUnit?: string): string {
  return countedUnit != null ? `${unit}:${countedUnit}` : unit;
}

function kindOf(unit: DisplayUnit): UnitKind {
  if (unit === "stk") return "count";
  if (unit === "g") return "mass";
  return "volume";
}

/** Flytter den oppgitte (authored) enheten først i lista, så standardvisningen matcher kilden. */
function authoredFirst(options: DisplayUnitOption[], authored: DisplayUnit): DisplayUnitOption[] {
  const index = options.findIndex((option) => option.unit === authored);
  const authoredOption = index > 0 ? options[index] : undefined;
  if (authoredOption === undefined) return options; // ikke til stede (f.eks. ss skalert ≥ 60 ml ⇒ ml) eller alt først
  return [authoredOption, ...options.slice(0, index), ...options.slice(index + 1)];
}

/**
 * Vekslesekvensen for en ingredienslinje ved gjeldende skala: en ordnet liste over alle gyldige
 * visningsenheter (med skalert mengde), startende på linjens oppgitte enhet. Klikk på enheten går til
 * neste i lista (`nextLineUnit`); lengde 1 ⇒ ingen veksling.
 *
 * Reglene følger domenets `displayUnitOptions` (ADR 0119): masse↔volum ved tetthet, ts/ss kun for små
 * volum (< 60 ml ved gjeldende skala – så «1 ss» × 4 = «60 ml», ikke «4 ss»), stk↔g ved standardvekt. Skriver kilden
 * selv «4 ss», blir det stående til mengden skaleres opp.
 * `stk`-linjer beholder sin egen telling/delenhet-etikett først (vi sender derfor IKKE `gramPerPiece`
 * til domenet for dem – det ville gitt en konkurrerende stk-opsjon med feil delenhet, ADR 0099).
 *
 * Tom liste ⇒ uspesifisert mengde (linjen skaleres/veksles ikke).
 */
export function buildLineUnitCycle(line: CycleLine, scale: number): LineUnitOption[] {
  if (line.displayQuantity == null || line.displayUnit == null) return [];
  const authoredUnit = line.displayUnit;
  const scaledQuantity = line.displayQuantity * scale;
  // Nedre verdi er samme andel av høyeste verdi i alle enheter.
  const minimumShare =
    line.displayQuantityMin != null ? line.displayQuantityMin / line.displayQuantity : null;
  const minimumOf = (quantity: number) =>
    minimumShare === null ? {} : { quantityMin: quantity * minimumShare };

  const toOption = (option: DisplayUnitOption): LineUnitOption => ({
    unit: option.unit,
    key: lineUnitKey(option.unit, option.countedUnit),
    countedUnit: option.countedUnit,
    label: countedUnitText(option.countedUnit, option.quantity) ?? option.unit,
    quantity: option.quantity,
    ...minimumOf(option.quantity),
    derived: option.derived,
    kind: kindOf(option.unit),
  });

  if (authoredUnit === "stk") {
    const authored: LineUnitOption = {
      unit: "stk",
      key: lineUnitKey("stk", line.countedUnit),
      countedUnit: line.countedUnit,
      label: countedUnitText(line.countedUnit, scaledQuantity) ?? "stk",
      quantity: scaledQuantity,
      ...minimumOf(scaledQuantity),
      derived: false,
      kind: "count",
    };
    const canonical = scaledCanonical(line, scale);
    if (canonical == null) return [authored];
    const options = displayUnitOptions(canonical, { densityGramPerMl: line.densityGramPerMl });
    return [authored, ...options.filter((option) => option.unit !== "stk").map(toOption)];
  }

  // Masse-/volum-skrevet linje: send også delenhet-standardvektene (ADR 0123), så en linje skrevet i
  // gram («6 g» hvitløk) får «fedd»-alternativet ved siden av g. De to strukturelt-`stk`-visningene –
  // hel vare (`gramPerPiece`) og delenhet (`gramPerCountedUnit`) – skilles nå på `countedUnit`-nøkkelen.
  const canonical = scaledCanonical(line, scale)!;
  const options = displayUnitOptions(canonical, {
    densityGramPerMl: line.densityGramPerMl,
    gramPerPiece: line.gramPerPiece,
    gramPerCountedUnit: line.gramPerCountedUnit,
  });
  const isSourceSpoon =
    (authoredUnit === "ts" || authoredUnit === "ss") &&
    scale <= 1 &&
    !options.some((option) => option.unit === authoredUnit);
  const cycle = [
    ...(isSourceSpoon
      ? [{ unit: authoredUnit, quantity: scaledQuantity, primary: false, derived: false }]
      : []),
    ...authoredFirst(options, authoredUnit),
  ].map((option): LineUnitOption => ({
    ...toOption(option),
    ...(line.isMetricInSource && option.unit === authoredUnit ? { isExact: true } : {}),
  }));
  const practical = line.practicalMeasure;
  if (practical === undefined) return cycle;
  const quantity = practical.quantity * scale;
  return [
    toOption({ unit: practical.unit, quantity, derived: false, primary: true }),
    ...cycle.filter((option) => option.unit !== practical.unit),
  ];
}

/**
 * Neste visning i vekslesekvensen (sirkulært), nøklet på (enhet + delenhet) – ikke bare `DisplayUnit` –
 * så to strukturelt-`stk`-alternativer (hel vare vs. delenhet, ADR 0123) ikke kollapser til ett.
 * Ukjent gjeldende nøkkel ⇒ start på første. Returnerer nøkkelen (`lineUnitKey`).
 */
export function nextLineUnit(options: LineUnitOption[], currentKey: string): string {
  if (options.length === 0) return currentKey;
  const index = options.findIndex((option) => option.key === currentKey);
  const next = options[(index + 1) % options.length];
  return next ? next.key : currentKey;
}

/** Finn den valgte opsjonen på nøkkel (eller første som reserve når valget ikke lenger er gyldig). */
export function selectedLineOption(
  options: LineUnitOption[],
  selectedKey: string | undefined,
): LineUnitOption | null {
  return options.find((option) => option.key === selectedKey) ?? options[0] ?? null;
}

/** Det komplementære målet for ingredienslista: vis BÅDE masse og volum (visjon-problem 5). */
export interface ComplementaryAside {
  value: number;
  /** Nedre verdi når kilden oppgir et intervall. */
  minimum?: number;
  unit: "g" | "ml";
}

function asideOf(option: LineUnitOption, unit: ComplementaryAside["unit"]): ComplementaryAside {
  return {
    value: option.quantity,
    ...(option.quantityMin !== undefined ? { minimum: option.quantityMin } : {}),
    unit,
  };
}

/**
 * Det KOMPLEMENTÆRE målet ved siden av en linje, relativt til enheten som vises NÅ: en masse-/telt-
 * visning får sitt volum (ml), en volum-visning får sin masse (g) – begge fra vekslesekvensen, så hint
 * og veksling alltid er i synk. `null` når komplementet ikke finnes (mangler tetthet o.l.).
 */
export function lineComplementaryAside(
  options: LineUnitOption[],
  currentKey: string,
): ComplementaryAside | null {
  const current = selectedLineOption(options, currentKey);
  if (current == null) return null;
  if (current.kind === "volume") {
    const mass = options.find((option) => option.unit === "g");
    return mass ? asideOf(mass, "g") : null;
  }
  // Masse (g) eller telt (stk): vis det komplementære volumet for masse, og massen for et telt stykke.
  if (current.kind === "count") {
    const mass = options.find((option) => option.unit === "g");
    return mass ? asideOf(mass, "g") : null;
  }
  const volume = options.find((option) => option.unit === "ml");
  return volume ? asideOf(volume, "ml") : null;
}
