import { z } from "zod";
import {
  isChanged,
  matchingPreset,
  presetName,
  PRESET_IDS,
  PRESETS,
  setupName,
  type Setup,
} from "./presets";
import {
  formatValue,
  GROUP_IDS,
  GROUPS,
  parseConfig,
  SETTING_IDS,
  SETTINGS,
  settingsIn,
  type GroupId,
} from "./settings";

/* Oppsettet som kode, lenke og lesbar tekst. Koden inneholder bare det som skiller seg fra utgangspunktet. */

const CODE = /layout1\.([A-Za-z0-9_-]+)/g;
export const SHARE_PARAM = "oppsett";
export const MAX_NAME = 60;

const nameSchema = z.string().trim().min(1).max(MAX_NAME);
const codeSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: nameSchema.optional(),
  /** `null` betyr «som i dag» der utgangspunktet har satt noe. */
  set: z.record(z.string(), z.unknown()).optional(),
});

export function encodeSetup({ base, name, config }: Setup): string {
  const from = PRESETS[base].config;
  const set = Object.fromEntries(
    SETTING_IDS.filter((id) => config[id] !== from[id]).map((id) => [id, config[id] ?? null]),
  );
  const json = JSON.stringify({
    base,
    ...(name ? { name } : {}),
    ...(Object.keys(set).length > 0 ? { set } : {}),
  });
  const bytes = String.fromCharCode(...new TextEncoder().encode(json));
  return `layout1.${btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
}

function decode(payload: string): Setup | null {
  try {
    const binary = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const { base, name, set } = codeSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    return { base, name: name ?? null, config: parseConfig({ ...PRESETS[base].config, ...set }) };
  } catch {
    return null;
  }
}

/** Finner alle kodene i en kode, en lenke, en fil eller en hel melding. */
export const decodeSetups = (text: string): Setup[] =>
  [...text.matchAll(CODE)].flatMap(([, payload]) => decode(payload ?? "") ?? []);

export const shareUrl = (setup: Setup, origin: string): string =>
  `${origin}/layoutverksted?${SHARE_PARAM}=${encodeSetup(setup)}`;

/** Hvor en gruppe kommer fra, og alle verdiene den har. */
function describeGroup(group: GroupId, { base, config }: Setup): string {
  const source = matchingPreset(config, group, base);
  const facts = settingsIn(group)
    .filter((id) => config[id] !== undefined)
    .map((id) => `${SETTINGS[id].label} = ${formatValue(id, config[id])}`);
  const from = source ? presetName(source) : "justert for hånd";
  return `${GROUPS[group].label} (${from})${facts.length > 0 ? `: ${facts.join("; ")}` : ""}`;
}

/** Teksten repo-eier limer inn i tråden: lesbar for mennesker, med koden til slutt. */
export function describeSetup(setup: Setup): string {
  const name = presetName(setup.base);
  return [
    `Mitt valg av layout: ${setupName(setup)}`,
    isChanged(setup) ? `Bygger på ${name}, med endringer.` : `Uendret ${name}.`,
    "",
    ...GROUP_IDS.map((group) => describeGroup(group, setup)),
    "",
    `Kode: ${encodeSetup(setup)}`,
  ].join("\n");
}

const configSchema = z.unknown().transform(parseConfig);
export const setupSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: z.string().nullable(),
  config: configSchema,
});
const favoriteSchema = z.object({
  id: z.string(),
  base: z.enum(PRESET_IDS),
  name: nameSchema,
  config: configSchema,
});
export type Favorite = z.infer<typeof favoriteSchema>;
export const favoritesSchema = z.array(favoriteSchema);
