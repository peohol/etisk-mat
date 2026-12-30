import { z } from "zod";
import { FAMILIES, familyWith, MOTIFS } from "./drawings";
import { isChanged, presetName, PRESET_IDS, setupName, type Setup } from "./presets";
import {
  familyLook,
  formatValue,
  layoutKeysFor,
  LOOK_KEYS,
  parseConfig,
  resolveSpot,
  SETTINGS,
  type Look,
} from "./settings";
import { SITUATION_IDS, SITUATIONS, type SituationId } from "./situations";

/* Oppsettet som kode, lenke og lesbar tekst. Teksten har alle verdiene, så den kan bygges uten skjermbilder. */

const CODE = /ill1\.([A-Za-z0-9_-]+)/g;
export const SHARE_PARAM = "oppsett";
export const MAX_NAME = 60;
export const WORKSHOP_PATH = "/illustrasjonsverksted";

export const nameSchema = z.string().trim().min(1).max(MAX_NAME);
export const configSchema = z.unknown().transform(parseConfig);
export const setupSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: nameSchema.nullable().default(null),
  config: configSchema,
});

export function encodeSetup(setup: Setup): string {
  const bytes = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(setup)));
  return `ill1.${btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
}
function decode(payload: string): Setup | null {
  try {
    const binary = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return setupSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
/** Finner alle kodene i en kode, en lenke, en fil eller en hel melding. */
export const decodeSetups = (text: string): Setup[] =>
  [...text.matchAll(CODE)].flatMap(([, payload]) => decode(payload ?? "") ?? []);
export const shareUrl = (setup: Setup, origin: string): string =>
  `${origin}${WORKSHOP_PATH}?${SHARE_PARAM}=${encodeSetup(setup)}`;

const facts = <Key extends keyof typeof SETTINGS>(
  keys: readonly Key[],
  values: { [K in Key]: string | number },
) =>
  keys
    .map((key) => `${SETTINGS[key].label.toLowerCase()} ${formatValue(key, values[key] as never)}`)
    .join(", ");

const STYLE_KEYS = LOOK_KEYS.filter((key) => key !== "show" && key !== "family");
const describeLook = (look: Look) => facts(STYLE_KEYS, look);

function describeSituation(id: SituationId, setup: Setup): string {
  const spot = resolveSpot(setup.config, id);
  const { label } = SITUATIONS[id];
  if (spot.show === "today") return `- ${label}: ingen illustrasjon, som i dag`;
  if (spot.show === "none") return `- ${label}: ingen illustrasjon, men ny overskrift og knapp`;
  const family = familyWith(spot.family, spot.motif);
  const layout = layoutKeysFor(id, spot).filter((key) => key !== "motif");
  const own = Object.keys(setup.config.spots[id] ?? {});
  const look = STYLE_KEYS.some((key) => own.includes(key))
    ? `. Eget utseende: ${describeLook(spot)}`
    : "";
  return `- ${label}: ${FAMILIES[family].mark} «${MOTIFS[spot.motif].label}», ${facts(layout, spot)}${look}`;
}

/** Teksten repo-eier limer inn i tråden: lesbar for mennesker, med koden til slutt. */
export function describeSetup(setup: Setup): string {
  const look = familyLook(setup.config);
  const name = presetName(setup.base);
  return [
    `Mitt valg av illustrasjoner: ${setupName(setup)}`,
    isChanged(setup) ? `Bygger på ${name}, med endringer.` : `Uendret ${name}.`,
    "",
    `Felles: retning ${FAMILIES[look.family].mark} ${FAMILIES[look.family].label}, ${describeLook(look)}`,
    ...SITUATION_IDS.map((id) => describeSituation(id, setup)),
    "",
    `Kode: ${encodeSetup(setup)}`,
  ].join("\n");
}
