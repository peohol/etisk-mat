import { z } from "zod";
import {
  GROUP_IDS,
  GROUPS,
  isSameConfig,
  isSameStyle,
  presetName,
  PRESET_IDS,
  PRESETS,
  setupName,
  typeConfigSchema,
  type GroupId,
  type GroupStyle,
  type Setup,
} from "./config";
import { FONTS } from "./fonts";

/* Oppsettet som kode, lenke og lesbar tekst. Koden inneholder bare det som skiller seg fra utgangspunktet. */

const CODE_PREFIX = "typo1.";
export const SHARE_PARAM = "oppsett";

const codeSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: z.string().trim().min(1).max(60).optional(),
  groups: z.record(z.enum(GROUP_IDS), z.record(z.string(), z.unknown())).optional(),
  tech: z.record(z.string(), z.unknown()).optional(),
  cookingStep: z.string().optional(),
});

function changes<T extends object>(from: T, to: T): Partial<T> | undefined {
  const changed = Object.entries(to).filter(([key, value]) => from[key as keyof T] !== value);
  return changed.length > 0 ? (Object.fromEntries(changed) as Partial<T>) : undefined;
}

export function encodeSetup({ base, name, config }: Setup): string {
  const from = PRESETS[base].config;
  const groups = Object.fromEntries(
    GROUP_IDS.flatMap((id) => {
      const changed = changes(from.groups[id], config.groups[id]);
      return changed ? [[id, changed]] : [];
    }),
  );
  const json = JSON.stringify({
    base,
    ...(name ? { name } : {}),
    ...(Object.keys(groups).length > 0 ? { groups } : {}),
    ...(isSameStyle(from.tech, config.tech) ? {} : { tech: changes(from.tech, config.tech) }),
    ...(from.cookingStep === config.cookingStep ? {} : { cookingStep: config.cookingStep }),
  });
  const bytes = String.fromCharCode(...new TextEncoder().encode(json));
  return CODE_PREFIX + btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Finner koden i en kode, en lenke eller en hel melding. `null` når det ikke er noe gyldig oppsett der. */
export function decodeSetup(text: string): Setup | null {
  const match = /typo1\.([A-Za-z0-9_-]+)/.exec(text);
  if (!match?.[1]) return null;
  try {
    const binary = atob(match[1].replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const code = codeSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    const from = PRESETS[code.base].config;
    const config = typeConfigSchema.parse({
      groups: Object.fromEntries(
        GROUP_IDS.map((id) => [id, { ...from.groups[id], ...code.groups?.[id] }]),
      ),
      tech: { ...from.tech, ...code.tech },
      cookingStep: code.cookingStep ?? from.cookingStep,
    });
    return { base: code.base, name: code.name ?? null, config };
  } catch {
    return null;
  }
}

export function shareUrl(setup: Setup, origin: string): string {
  return `${origin}/typografiverksted?${SHARE_PARAM}=${encodeSetup(setup)}`;
}

const decimal = (value: number, digits: number) =>
  value.toLocaleString("nb-NO", { maximumFractionDigits: digits });

export const formatSize = (group: GroupId, size: number): string =>
  `${decimal(GROUPS[group].sample.size * size, 1)} px`;
export const formatLeading = (group: GroupId, leading: number): string =>
  decimal(GROUPS[group].sample.leading * leading, 2);
export const formatTracking = (tracking: number): string => `${decimal(tracking / 10, 1)} %`;

function describeGroup(id: GroupId, style: GroupStyle): string {
  const facts = [
    FONTS[style.font].label,
    `${formatSize(id, style.size)} (${Math.round(style.size * 100)} % av dagens)`,
    style.weight === null ? "tykkelse som i dag" : `tykkelse ${style.weight}`,
    style.strong === null ? null : `uthevet ${style.strong}`,
    style.tracking === null ? null : `bokstavavstand ${formatTracking(style.tracking)}`,
    `linjeavstand ${formatLeading(id, style.leading)}`,
    style.color === null ? "farge som i dag" : `farge ${style.color}`,
    style.opticalSize === null ? null : `optisk størrelse ${style.opticalSize}`,
    style.softness > 0 ? `mykhet ${style.softness}` : null,
    style.wonky ? "skjeve former" : null,
    style.digits === "default"
      ? null
      : style.digits === "lining"
        ? "jevnhøye siffer"
        : "gammeldagse siffer",
  ];
  return `${GROUPS[id].label}: ${facts.filter(Boolean).join(", ")}`;
}

/** Teksten repo-eier limer inn i tråden: lesbar for mennesker, med koden til slutt. */
export function describeSetup(setup: Setup): string {
  const { base, config } = setup;
  const changed = !isSameConfig(config, PRESETS[base].config);
  return [
    `Mitt valg av typografi: ${setupName(setup)}`,
    changed ? `Bygger på ${presetName(base)}, med endringer.` : `Uendret ${presetName(base)}.`,
    "",
    ...GROUP_IDS.map((id) => describeGroup(id, config.groups[id])),
    `Mengder og tekniske tall: ${FONTS[config.tech.font].label}, ${Math.round(config.tech.size * 100)} % av dagens`,
    `Steg i matlagingsmodus: ${config.cookingStep === "body" ? "som brødtekst" : "som overskrift"}`,
    "",
    `Kode: ${encodeSetup(setup)}`,
  ].join("\n");
}

const favoriteSchema = z.object({
  id: z.string(),
  base: z.enum(PRESET_IDS),
  name: z.string().min(1).max(60),
  config: typeConfigSchema,
});
export type Favorite = z.infer<typeof favoriteSchema>;
export const favoritesSchema = z.array(favoriteSchema);

export const setupSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: z.string().nullable(),
  config: typeConfigSchema,
});
