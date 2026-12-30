import { FAMILIES, FAMILY_IDS } from "./drawings";
import { isSameConfig, type Config, type Spot } from "./settings";
import { SITUATION_IDS, SITUATIONS } from "./situations";

/* Ferdige utgangspunkt. Alt kan endres videre. */

export const PRESET_IDS = ["today", "none", ...FAMILY_IDS, "mine"] as const;
export type PresetId = (typeof PRESET_IDS)[number];
interface Preset {
  mark: string;
  label: string;
  idea: string;
  config: Config;
}

/** Anbefalingen: retning D, og bare der vurderingen sier at tegningen gjør nytte. */
const recommended: Config = {
  all: {},
  spots: Object.fromEntries(
    SITUATION_IDS.filter((id) => !SITUATIONS[id].verdict.use).map((id): [string, Partial<Spot>] => [
      id,
      // Et sted som er best uten, skal se ut akkurat som i dag.
      { show: "today" },
    ]),
  ),
};

export const PRESETS = {
  today: {
    mark: "I dag",
    label: "I dag",
    idea: "Appen slik den er nå, uten illustrasjoner.",
    config: { all: { show: "today" }, spots: {} },
  },
  none: {
    mark: "Uten",
    label: "Uten illustrasjon",
    idea: "Samme oppsett av tekst og knapper som med illustrasjon, men uten tegningen.",
    config: { all: { show: "none" }, spots: {} },
  },
  ...(Object.fromEntries(
    FAMILY_IDS.map((family) => [
      family,
      {
        mark: FAMILIES[family].mark,
        label: FAMILIES[family].label,
        idea: FAMILIES[family].idea,
        config: { all: family === "d" ? {} : { family }, spots: {} },
      },
    ]),
  ) as Record<(typeof FAMILY_IDS)[number], Preset>),
  mine: {
    mark: "★",
    label: "Anbefalt",
    idea: "Retning D på sju steder, og ingen illustrasjon på resten. Hvorfor står under Oversikt.",
    config: recommended,
  },
} satisfies Record<PresetId, Preset>;

/** Et oppsett: utgangspunktet, navnet hvis det er lagret, og alle valgene. */
export interface Setup {
  base: PresetId;
  name: string | null;
  config: Config;
}
export const presetName = (id: PresetId) =>
  id === "today" || id === "none" ? PRESETS[id].label : `${PRESETS[id].mark} ${PRESETS[id].label}`;
export const presetSetup = (base: PresetId): Setup => ({
  base,
  name: null,
  config: PRESETS[base].config,
});
export const isChanged = ({ base, config }: Setup) => !isSameConfig(config, PRESETS[base].config);
export const setupName = (setup: Setup) =>
  setup.name ?? `${presetName(setup.base)}${isChanged(setup) ? ", endret" : ""}`;
