import { z } from "zod";
import { BASE_PARAMS, type ParamKey, type Params } from "./engine/params";
import { FAMILIES, FAMILY_IDS, materialOf, type FamilyId, type MaterialId } from "./materials";

/* Alt som kan velges i verkstedet. Bryterne, koden og beskrivelsen til Claude bygges av dette. */

export interface Range {
  label: string;
  min: number;
  max: number;
  step: number;
  unit: "percent" | "pixels" | "balance" | "degrees" | "number";
  /** Hva de to endene betyr. Vises under bryteren. */
  ends?: readonly [string, string];
}
const amount = (label: string, max = 2): Range => ({
  label,
  min: 0,
  max,
  step: 0.05,
  unit: "percent",
});

export const PARAMS: Record<ParamKey, Range> = {
  strength: amount("Styrke"),
  scale: { ...amount("Størrelse på kornene", 2.5), min: 0.5 },
  relief: amount("Relieff", 2.5),
  particles: amount("Korn og porer", 3),
  fibres: amount("Antall fibre", 2.5),
  fibreLength: { ...amount("Lengde på fibrene", 2), min: 0.4 },
  flecks: amount("Mørke fnugg", 4),
  clouds: amount("Langsomme skyer", 3),
  cloudSize: {
    label: "Bredde på skyene",
    min: 180,
    max: 700,
    step: 20,
    unit: "pixels",
  },
  uneven: amount("Ujevn flate", 3),
  gloss: amount("Glans", 2.5),
  focus: { ...amount("Samlet refleks", 2.5), min: 0.4 },
  rim: amount("Glasurkant", 2.5),
  clump: { ...amount("Klumper", 1) },
  tonal: {
    label: "Hvor kornet synes",
    min: -1,
    max: 1,
    step: 0.1,
    unit: "balance",
    ends: ["Mørke flater", "Lyse flater"],
  },
  chroma: amount("Farge i kornet", 1),
  protect: amount("Hold strekene rene", 1),
  seed: { label: "Mønster", min: 1, max: 999, step: 1, unit: "number" },
};
/** Filmkornets størrelse er en radius i piksler, og trenger en annen skala enn de andre. */
const FILM_SCALE: Range = {
  label: "Størrelse på kornene",
  min: 0.3,
  max: 1.4,
  step: 0.05,
  unit: "pixels",
};
export const rangeFor = (id: MaterialId, key: ParamKey): Range =>
  key === "scale" && id in FAMILIES.film.materials ? FILM_SCALE : PARAMS[key];

export function formatNumber(value: number, unit: Range["unit"]): string {
  if (unit === "percent") return `${Math.round(value * 100)} %`;
  if (unit === "pixels") return `${String(Math.round(value * 100) / 100).replace(".", ",")} px`;
  if (unit === "degrees")
    return value === 0
      ? "Rett ovenfra"
      : `${Math.abs(value)}° fra ${value < 0 ? "venstre" : "høyre"}`;
  if (unit === "balance") {
    const share = Math.round(Math.abs(value) * 100);
    return share === 0 ? "Likt" : `${share} % ${value < 0 ? "mørke" : "lyse"}`;
  }
  return String(value);
}

export const LINES = {
  today: "Som i dag",
  soft: "Dempet",
  carved: "Risset i steinen",
  none: "Ingen",
} as const;
export type LineId = keyof typeof LINES;
export const LIGHT_RANGES = {
  angle: {
    label: "Lyset kommer fra",
    min: -80,
    max: 80,
    step: 5,
    unit: "degrees",
    ends: ["Venstre", "Høyre"],
  },
  shadow: amount("Skygge der arkene ligger"),
} as const satisfies Record<string, Range>;

const within = ({ min, max }: Range) => z.number().min(min).max(max);
const keysOf = <T extends object>(source: T) => Object.keys(source) as [keyof T & string];
const pickOf = <T extends object>(source: T, otherwise: keyof T & string) =>
  z.enum(keysOf(source)).catch(otherwise) as z.ZodType<keyof T & string, z.ZodTypeDef, unknown>;
const share = (otherwise: number) => z.number().min(0).max(1).catch(otherwise);
const on = z.boolean().catch(true);

const tuningSchema = z
  .record(z.string(), z.record(z.string(), z.unknown()))
  .catch({})
  .transform((raw) => {
    // Ukjente materialer, ukjente brytere og verdier utenfor grensene hoppes over, så gamle koder fortsatt virker.
    const kept: Partial<Record<MaterialId, Partial<Params>>> = {};
    for (const family of FAMILY_IDS) {
      for (const id of Object.keys(FAMILIES[family].materials) as MaterialId[]) {
        const values = Object.entries(raw[id] ?? {}).filter(
          ([key, value]) =>
            keysFor(id).includes(key as ParamKey) &&
            within(rangeFor(id, key as ParamKey)).safeParse(value).success,
        );
        if (values.length > 0) kept[id] = Object.fromEntries(values) as Partial<Params>;
      }
    }
    return kept;
  });

export const configSchema = z.object({
  stone: z
    .object({
      on,
      material: pickOf(FAMILIES.stone.materials, "kalkstein"),
      /** Mørk modus kan ha en annen stein. */
      night: pickOf(FAMILIES.stone.materials, "kleberstein"),
      tone: share(1),
    })
    .default({}),
  paper: z
    .object({ on, material: pickOf(FAMILIES.paper.materials, "naturpapir"), tone: share(1) })
    .default({}),
  clay: z
    .object({ on, material: pickOf(FAMILIES.clay.materials, "silkematt"), tone: share(1) })
    .default({}),
  film: z.object({ on, material: pickOf(FAMILIES.film.materials, "finkornet") }).default({}),
  light: z
    .object({
      angle: within(LIGHT_RANGES.angle).catch(-45),
      shadow: within(LIGHT_RANGES.shadow).catch(1),
      lines: pickOf(LINES, "soft"),
    })
    .default({}),
  tuning: tuningSchema,
});
export type Config = z.infer<typeof configSchema>;

export function keysFor(id: MaterialId): readonly ParamKey[] {
  const { main, fine } = materialOf(id);
  return [...main, ...fine];
}
/** Slik materialet er før noen har justert det. */
export const baseParams = (id: MaterialId): Params => ({ ...BASE_PARAMS, ...materialOf(id).own });
export const paramsOf = (config: Config, id: MaterialId): Params => ({
  ...baseParams(id),
  ...config.tuning[id],
});
/** Materialet familien bruker i lys eller mørk modus. */
export const chosenIn = (config: Config, family: FamilyId, dark: boolean): MaterialId =>
  family === "stone" && dark ? config.stone.night : config[family].material;

export function withMaterial(
  config: Config,
  family: FamilyId,
  id: MaterialId,
  dark: boolean,
): Config {
  const key = family === "stone" && dark ? "night" : "material";
  return { ...config, [family]: { ...config[family], [key]: id } };
}
export function withParam(config: Config, id: MaterialId, key: ParamKey, value: number): Config {
  const own: Partial<Params> = { ...config.tuning[id], [key]: value };
  if (value === baseParams(id)[key]) delete own[key];
  const tuning = { ...config.tuning, [id]: own };
  if (Object.keys(own).length === 0) delete tuning[id];
  return { ...config, tuning };
}

/** Samme rekkefølge på alle feltene, så to like valg alltid blir samme tekst. */
export const canonical = (value: unknown): unknown =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, own]) => [key, canonical(own)]),
      )
    : value;
export const isSame = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
