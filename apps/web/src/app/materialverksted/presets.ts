import type { z } from "zod";
import { configSchema, isSame, type Config } from "./settings";

/* De ferdige kombinasjonene. «I dag» er appen helt urørt, og er med for å sammenligne. */

interface Preset {
  mark: string;
  label: string;
  /** Kort begrunnelse. */
  idea: string;
  config: z.input<typeof configSchema>;
}

export const PRESETS = {
  today: {
    mark: "I dag",
    label: "I dag",
    idea: "Appen slik den er nå, helt uten materialer. Til å sammenligne med.",
    config: {},
  },
  benk: {
    mark: "★ Kjøkkenbenk",
    label: "Kjøkkenbenk",
    idea: "Min anbefaling. Kalkstein og ubleket papir gir ro og varme, og bare det du kan trykke på, er glasert. Fargene er nesten som i dag, så innholdet får fortsatt mest oppmerksomhet.",
    config: {
      stone: { material: "kalkstein", night: "kleberstein", tone: 1 },
      paper: { material: "naturpapir", tone: 0.8 },
      clay: { material: "silkematt", tone: 1 },
      film: { material: "finkornet" },
      light: { angle: -45, shadow: 1, lines: "soft" },
      tuning: {
        kalkstein: { strength: 0.85, clouds: 0.75 },
        naturpapir: { strength: 0.75, flecks: 0.4 },
        finkornet: { strength: 0.7 },
        kleberstein: { strength: 0.8 },
      },
    },
  },
  dagslys: {
    mark: "Dagslys",
    label: "Dagslys",
    idea: "Den mest stillferdige. Papir uten synlige fibre og stein du nesten ikke ser. Prøv å slå teksturene av, så merker du hva som forsvinner.",
    config: {
      stone: { material: "kalkstein", night: "granitt", tone: 0.5 },
      paper: { material: "bomull", tone: 0.5 },
      clay: { material: "silkematt", tone: 0.5 },
      film: { material: "finkornet" },
      light: { angle: -30, shadow: 0.5, lines: "today" },
      tuning: {
        kalkstein: { strength: 0.55, clouds: 0.7 },
        granitt: { strength: 0.45, particles: 0.5 },
        bomull: { strength: 0.5 },
        silkematt: { strength: 0.6, gloss: 0.6, rim: 0.5 },
        finkornet: { strength: 0.45 },
      },
    },
  },
  steinovn: {
    mark: "Steinovn",
    label: "Steinovn",
    idea: "Den varmeste. Sandstein, papir med tydelige trefibre og tørt steingods, som i et bakeri. Fargefilm gjør tegningene litt solvarme.",
    config: {
      stone: { material: "sandstein", night: "sandstein", tone: 0.8 },
      paper: { material: "naturpapir", tone: 1 },
      clay: { material: "steingods", tone: 1 },
      film: { material: "fargefilm" },
      light: { angle: -55, shadow: 1.2, lines: "soft" },
      tuning: {
        sandstein: { strength: 0.8 },
        naturpapir: { strength: 1, fibres: 1.2 },
        fargefilm: { strength: 0.8 },
      },
    },
  },
  svaberg: {
    mark: "Svaberg",
    label: "Svaberg",
    idea: "Den nordiske og mineralske. Granitt med glimmer, hvitt bomullspapir og en dyp, sjøgrønn glasur. Kjøligere og mer presis enn de andre.",
    config: {
      stone: { material: "granitt", night: "granitt", tone: 1 },
      paper: { material: "bomull", tone: 1 },
      clay: { material: "dyp", tone: 1 },
      film: { material: "solv" },
      light: { angle: -45, shadow: 1, lines: "carved" },
      tuning: {
        granitt: { strength: 0.75, particles: 0.7 },
        bomull: { strength: 0.7 },
        solv: { strength: 0.65 },
      },
    },
  },
  teskal: {
    mark: "Teskål",
    label: "Teskål",
    idea: "Det tydeligste håndverket, med japanske trekk. Kleberstein, washi med lange fibre og glasur med jernprikker. Vakrest i mørk modus, men krever mest av siden.",
    config: {
      stone: { material: "kleberstein", night: "kleberstein", tone: 1 },
      paper: { material: "washi", tone: 1 },
      clay: { material: "spettet", tone: 1 },
      film: { material: "fargefilm" },
      light: { angle: -60, shadow: 1.4, lines: "none" },
      tuning: {
        kleberstein: { strength: 1.1 },
        washi: { strength: 1.1 },
        spettet: { strength: 1.1, uneven: 1.4 },
        fargefilm: { strength: 0.9, scale: 0.6 },
      },
    },
  },
} as const satisfies Record<string, Preset>;
export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as [PresetId, ...PresetId[]];
export const RECOMMENDED: PresetId = "benk";

export interface Setup {
  /** Kombinasjonen oppsettet bygger på. «today» er appen helt uten materialer. */
  base: PresetId;
  name: string | null;
  config: Config;
}
const parsed = Object.fromEntries(
  PRESET_IDS.map((id) => [id, configSchema.parse(PRESETS[id].config)]),
) as Record<PresetId, Config>;
export const presetSetup = (base: PresetId): Setup => ({ base, name: null, config: parsed[base] });
export const isToday = (setup: Setup): boolean => setup.base === "today";
export const isChanged = ({ base, config }: Setup): boolean => !isSame(config, parsed[base]);
export const setupName = (setup: Setup): string =>
  setup.name ?? `${PRESETS[setup.base].label}${isChanged(setup) ? " (endret)" : ""}`;
/** Endrer oppsettet. Den som begynner fra «I dag», går over til den anbefalte kombinasjonen. */
export const changed = (setup: Setup, change: (config: Config) => Config): Setup => {
  const from = isToday(setup) ? presetSetup(RECOMMENDED) : setup;
  return { ...from, config: change(from.config) };
};
