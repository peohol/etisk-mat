import { z } from "zod";
import {
  CLAY,
  FAMILIES,
  FAMILY_IDS,
  PAPER,
  STONE,
  type FamilyId,
  type MaterialId,
} from "./materials";
import { css } from "./palette";
import { isChanged, isToday, PRESET_IDS, PRESETS, setupName, type Setup } from "./presets";
import { WORKSHOP_PATH } from "./screens";
import {
  configSchema,
  formatNumber,
  keysFor,
  LIGHT_RANGES,
  LINES,
  paramsOf,
  rangeFor,
  type Config,
} from "./settings";

/* Oppsettet som kode, lenke og lesbar tekst. Teksten har alle verdiene, så den kan bygges uten skjermbilder. */

const CODE = /mat1\.([A-Za-z0-9_-]+)/g;
export const SHARE_PARAM = "oppsett";
export const MAX_NAME = 60;

export const nameSchema = z.string().trim().min(1).max(MAX_NAME);
export const setupSchema = z.object({
  base: z.enum(PRESET_IDS),
  name: nameSchema.nullable().default(null),
  config: configSchema,
});

export function encodeSetup(setup: Setup): string {
  const bytes = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(setup)));
  return `mat1.${btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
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

/** Grunnfargene materialet har når det bruker sin egen farge helt ut. */
function colorsOf(family: FamilyId, id: MaterialId, mode: "light" | "dark"): string {
  if (family === "stone") return css(STONE[id as keyof typeof STONE][mode]);
  if (family === "paper") return css(PAPER[id as keyof typeof PAPER][mode]);
  if (family === "film") return "";
  const { glaze, chosen, raw } = CLAY[id as keyof typeof CLAY][mode];
  return `glasur ${css(glaze)}, valgt ${css(chosen)}, leire ${css(raw)}`;
}

function describeMaterial(config: Config, family: FamilyId, id: MaterialId, when = ""): string {
  const { label, place, materials, toneLabel } = FAMILIES[family];
  const params = paramsOf(config, id);
  const values = keysFor(id).map((key) => {
    const range = rangeFor(id, key);
    return `${range.label.toLowerCase()} ${formatNumber(params[key], range.unit)}`;
  });
  const own = config[family];
  if ("tone" in own && toneLabel) {
    const light = colorsOf(family, id, when ? "dark" : "light");
    values.unshift(`${toneLabel.toLowerCase()} ${formatNumber(own.tone, "percent")} (${light})`);
  }
  const material = (materials as Record<string, { label: string }>)[id]!.label;
  const off = own.on ? "" : " Teksturen er slått av.";
  return `- ${label}${when} (${place.toLowerCase()}): ${material}, ${values.join(", ")}.${off}`;
}

/** Teksten repo-eier limer inn i tråden: lesbar for mennesker, med koden til slutt. */
export function describeSetup(setup: Setup): string {
  const { config } = setup;
  const head = `Mitt valg av materialer: ${setupName(setup)}`;
  const code = `Kode: ${encodeSetup(setup)}`;
  if (isToday(setup)) return [head, "Appen som i dag, uten materialer.", "", code].join("\n");
  const { angle, shadow, lines } = config.light;
  return [
    head,
    isChanged(setup)
      ? `Bygger på ${PRESETS[setup.base].label}, med endringer.`
      : `Uendret ${PRESETS[setup.base].label}.`,
    "",
    ...FAMILY_IDS.flatMap((family) => [
      describeMaterial(config, family, config[family].material),
      ...(family === "stone"
        ? [describeMaterial(config, family, config.stone.night, " i mørk modus")]
        : []),
    ]),
    `- Lys og linjer: lyset ${formatNumber(angle, "degrees").toLowerCase()}, ${LIGHT_RANGES.shadow.label.toLowerCase()} ${formatNumber(shadow, "percent")}, linjer ${LINES[lines].toLowerCase()}.`,
    "",
    code,
  ].join("\n");
}
