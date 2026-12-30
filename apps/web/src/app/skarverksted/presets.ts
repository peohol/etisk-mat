import {
  formsFor,
  isSameConfig,
  SURFACE_IDS,
  type Form,
  type GroupId,
  type ScoreConfig,
} from "./settings";

/* Retningene. Hver av dem velger en form på hver flate og noen få felles verdier, så alt kan blandes og justeres. */

export const PRESET_IDS = ["today", "a", "b", "c", "d", "e", "f", "g", "best", "mine"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export interface Preset {
  mark: string;
  label: string;
  idea: string;
  config: ScoreConfig;
}

/** Samme form overalt. Der den ikke passer, brukes `fallback`. */
const everywhere = (form: Form, fallback: Form = "refined"): ScoreConfig =>
  Object.fromEntries(
    SURFACE_IDS.map((surface) => [
      `${surface}_form`,
      formsFor(surface).includes(form) ? form : fallback,
    ]),
  );

export const PRESETS: Record<PresetId, Preset> = {
  today: {
    mark: "0",
    label: "I dag",
    idea: "Slik appen er nå. Fargede ruter på kortene, og stolper med fargeovergang på siden til retten.",
    config: {},
  },
  a: {
    mark: "A",
    label: "Raffinert",
    idea: "Dagens stolper, tegnet på nytt: tall på kortene, én ren farge i stolpen, og svakt grunnlag vises bare når det trengs.",
    config: { ...everywhere("refined"), color_palette: "deep" },
  },
  b: {
    mark: "B",
    label: "Monogram",
    idea: "Logoens skrå, parallelle streker. Tjue små streker er hele skalaen, og den siste fylles bare så langt som tallet rekker.",
    config: { ...everywhere("monogram"), color_palette: "deep", quality_style: "texture" },
  },
  c: {
    mark: "C",
    label: "Måleskala",
    idea: "En tynn linjal med en nål. Man ser hvor på skalaen retten ligger, og hvor nær den er neste nivå.",
    config: { ...everywhere("scale"), color_palette: "deep", quality_style: "meter" },
  },
  d: {
    mark: "D",
    label: "Termometer",
    idea: "Ikonet står i kula, og røret fylles etter skåren. Stående på kortene, liggende på siden til retten.",
    config: { ...everywhere("thermo"), color_palette: "deep", quality_style: "texture" },
  },
  e: {
    mark: "E",
    label: "Typografisk",
    idea: "Tallet er hele poenget, satt i overskriftsskriften med en tynn strek under. Roligst av alle.",
    config: { ...everywhere("type"), color_palette: "deep", color_steps: "bands" },
  },
  f: {
    mark: "F",
    label: "Ring",
    idea: "Skåren går som en åpen ring rundt ikonet, så ikon og skår blir ett merke.",
    config: { ...everywhere("ring"), color_palette: "sea" },
  },
  g: {
    mark: "G",
    label: "Felles linje",
    idea: "Alle ikonene står på den samme skalaen, så profilen til retten leses i ett blikk.",
    config: { ...everywhere("line", "scale"), color_palette: "deep", quality_style: "text" },
  },
  best: {
    mark: "★",
    label: "Anbefalt",
    idea: "Stolpen fra A, tallene fra E og grensemerkene fra C. Svakt grunnlag vises med «~» foran tallet og forklares der det er plass.",
    config: {
      ...everywhere("refined"),
      color_palette: "deep",
      card_numberFont: "serif",
      card_numberSize: 18,
      card_numberWeight: 560,
      card_iconSize: 18,
      card_spacing: 12,
      list_numberFont: "serif",
      list_numberSize: 16,
      list_numberWeight: 560,
      page_numberFont: "serif",
      page_numberSize: 28,
      page_numberWeight: 520,
      page_ticks: "bands",
      detail_numberFont: "serif",
      detail_numberSize: 36,
      detail_numberWeight: 520,
    },
  },
  mine: {
    mark: "♥",
    label: "Din blanding",
    idea: "Ring overalt, «~» foran tallet når grunnlaget er svakt, og dagens filter med farge som følger grensen.",
    config: { ...everywhere("ring", "today"), color_palette: "sea" },
  },
};

/** Et oppsett er en retning med egne endringer, eventuelt med et navn. */
export interface Setup {
  base: PresetId;
  name: string | null;
  config: ScoreConfig;
}

export const presetSetup = (base: PresetId): Setup => ({
  base,
  name: null,
  config: PRESETS[base].config,
});
export const presetName = (id: PresetId) =>
  id === "today" ? PRESETS[id].label : `${PRESETS[id].mark} ${PRESETS[id].label}`;
export const isChanged = ({ base, config }: Setup) => !isSameConfig(config, PRESETS[base].config);
export const setupName = (setup: Setup) =>
  setup.name ?? `${presetName(setup.base)}${isChanged(setup) ? ", endret" : ""}`;

/** Hvilken retning en gruppe er lik, eller `null` når den er justert for hånd. */
export function matchingPreset(
  config: ScoreConfig,
  group: GroupId,
  preferred: PresetId,
): PresetId | null {
  const order = [preferred, ...PRESET_IDS.filter((id) => id !== preferred)];
  return order.find((id) => isSameConfig(config, PRESETS[id].config, [group])) ?? null;
}
