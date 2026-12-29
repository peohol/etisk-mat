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
  displayUnitOptions,
  ML_PER_SS,
  ML_PER_TS,
  type CanonicalQuantity,
  type DisplayUnit,
  type DisplayUnitOption,
  type PracticalMeasure,
} from "@etisk-mat/domain";

/** Minimal linjeform veksleren trenger (strukturell delmengde av `RecipeIngredientView`). */
export interface CycleLine {
  displayUnit?: DisplayUnit;
  displayQuantity?: number;
  /** Nedre verdi når kilden oppgir et intervall («2–3 skiver»). */
  displayQuantityMin?: number;
  /** Telt delenhet, f.eks. «fedd»/«skive»/«båt» (ADR 0099). Vises i stedet for «stk». */
  countedUnit?: string;
  /** Linjens egen kanoniske masse i gram (oppgitt direkte, canonicalUnit «g»). */
  canonicalGrams?: number;
  /** Linjens egen kanoniske VOLUM i ml (oppgitt direkte, canonicalUnit «ml»). */
  canonicalMl?: number;
  /** Standardvekt per HEL vare (ingrediensnivå). */
  gramPerPiece?: number;
  /** Kildebelagte standardvekter per telt delenhet (g per fedd/skive/båt, ADR 0123). */
  gramPerCountedUnit?: Record<string, number>;
  /** Tetthet (g/ml) på ingrediensnivå – muliggjør masse↔volum-veksling. */
  densityGramPerMl?: number;
  /** Et mål som er lettere å bruke enn vekten, når kilden oppgir det (`practicalMeasure`). Vises først. */
  practicalMeasure?: PracticalMeasure;
  /** Mengden er kildens egen, i metriske mål (`isMetricInSource`). */
  isMetricInSource?: boolean;
}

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

/** Kanonisk mengde for en ikke-`stk`-linje (g beholdes; ts/ss → ml). */
function nonStkCanonical(
  unit: Exclude<DisplayUnit, "stk">,
  scaledQuantity: number,
): CanonicalQuantity {
  switch (unit) {
    case "g":
      return { quantity: scaledQuantity, unit: "g" };
    case "ml":
      return { quantity: scaledQuantity, unit: "ml" };
    case "ts":
      return { quantity: scaledQuantity * ML_PER_TS, unit: "ml" };
    case "ss":
      return { quantity: scaledQuantity * ML_PER_SS, unit: "ml" };
  }
}

/**
 * Kanonisk mengde for en `stk`-linje, skalert med porsjonene. Følger SAMME prioritering som skåringen
 * (`mass.ts`): linjens egen kanoniske mengde (gram ELLER volum, oppgitt direkte) går FORAN standardvekt
 * per HEL vare (`gramPerPiece`) – ellers ville en stk-linje med kanonisk volum og en urelatert hel-
 * vare-vekt vist/avrundet mot feil masse (Codex P2). `gramPerPiece` gjelder KUN hele stykker, aldri en
 * telt delenhet (`countedUnit`) uten eksplisitt mengde (ADR 0099). `null` ⇒ ingen mengde kjent.
 */
function stkCanonical(line: CycleLine, scale: number): CanonicalQuantity | null {
  if (line.canonicalGrams != null) return { quantity: line.canonicalGrams * scale, unit: "g" };
  if (line.canonicalMl != null) return { quantity: line.canonicalMl * scale, unit: "ml" };
  if (line.countedUnit == null && line.gramPerPiece != null && line.displayQuantity != null) {
    return { quantity: line.displayQuantity * scale * line.gramPerPiece, unit: "g" };
  }
  // Telt delenhet (ADR 0099/0123): kildebelagt standardvekt PER DELENHET (aldri hel-vare-vekten). Speiler
  // masselagets delenhet-gren, så «2 fedd» veksler til «6 g» (2 × 3 g/fedd) ved gjeldende skala.
  if (line.countedUnit != null && line.displayQuantity != null) {
    const gramsPerCountedUnit = line.gramPerCountedUnit?.[line.countedUnit];
    if (gramsPerCountedUnit != null && gramsPerCountedUnit > 0) {
      return { quantity: line.displayQuantity * scale * gramsPerCountedUnit, unit: "g" };
    }
  }
  return null;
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
    label: option.countedUnit ?? option.unit,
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
      label: line.countedUnit ?? "stk",
      quantity: scaledQuantity,
      ...minimumOf(scaledQuantity),
      derived: false,
      kind: "count",
    };
    const canonical = stkCanonical(line, scale);
    if (canonical == null) return [authored];
    const options = displayUnitOptions(canonical, { densityGramPerMl: line.densityGramPerMl });
    return [authored, ...options.filter((option) => option.unit !== "stk").map(toOption)];
  }

  // Masse-/volum-skrevet linje: send også delenhet-standardvektene (ADR 0123), så en linje skrevet i
  // gram («6 g» hvitløk) får «fedd»-alternativet ved siden av g. De to strukturelt-`stk`-visningene –
  // hel vare (`gramPerPiece`) og delenhet (`gramPerCountedUnit`) – skilles nå på `countedUnit`-nøkkelen.
  const canonical = nonStkCanonical(authoredUnit, scaledQuantity);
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
