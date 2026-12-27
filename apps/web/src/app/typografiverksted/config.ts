import { z } from "zod";
import { FONT_IDS, FONTS, type FontId } from "./fonts";

/* Et typografisk oppsett: fem grupper tekst, og hva som gjelder for hver. `null` betyr «som i appen i dag». */

export const GROUP_IDS = ["display", "heading", "body", "ui", "meta"] as const;
export type GroupId = (typeof GROUP_IDS)[number];

export interface GroupInfo {
  label: string;
  /** Hvor i appen teksten står. */
  where: string;
  /** Et typisk sted i appen, så tallene i panelet kan vises i piksler og vanlig linjeavstand. */
  sample: { size: number; leading: number; weight: number; tracking: number };
}

export const GROUPS: Record<GroupId, GroupInfo> = {
  display: {
    label: "Hovedoverskrifter",
    where: "Tittelen øverst på hver side",
    sample: { size: 30, leading: 1.1, weight: 400, tracking: -10 },
  },
  heading: {
    label: "Seksjoner og kort",
    where: "Seksjonsoverskrifter og oppskriftstitler på kort",
    sample: { size: 18.5, leading: 1.12, weight: 600, tracking: -10 },
  },
  body: {
    label: "Brødtekst",
    where: "Beskrivelser, ingredienser, fremgangsmåte og forklaringer",
    sample: { size: 14, leading: 1.5, weight: 500, tracking: 0 },
  },
  ui: {
    label: "Menyer og knapper",
    where: "Navigasjon, knapper, søk og filtre",
    sample: { size: 14, leading: 1.5, weight: 600, tracking: 0 },
  },
  meta: {
    label: "Metadata og tekniske tall",
    where: "Tid, pris, merkelapper, kilder og mengder",
    sample: { size: 12, leading: 1.5, weight: 500, tracking: 0 },
  },
};

const groupStyleSchema = z.object({
  font: z.enum(FONT_IDS),
  /** Forhold til dagens størrelse. Behold forholdet mellom nivåene og tilpasningen til skjermen. */
  size: z.number().min(0.6).max(1.8),
  weight: z.number().min(100).max(1000).nullable(),
  /** Tyngden på uthevet tekst i gruppa. */
  strong: z.number().min(100).max(1000).nullable(),
  /** Tusendels em. */
  tracking: z.number().min(-60).max(120).nullable(),
  /** Forhold til dagens linjeavstand. */
  leading: z.number().min(0.7).max(1.6),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
  /** `null` = nettleseren velger ut fra størrelsen. */
  opticalSize: z.number().min(5).max(144).nullable(),
  softness: z.number().min(0).max(100),
  wonky: z.boolean(),
  digits: z.enum(["default", "lining", "oldstyle"]),
});
export type GroupStyle = z.infer<typeof groupStyleSchema>;

export const typeConfigSchema = z.object({
  groups: z.object({
    display: groupStyleSchema,
    heading: groupStyleSchema,
    body: groupStyleSchema,
    ui: groupStyleSchema,
    meta: groupStyleSchema,
  }),
  /** Mengder, enheter, næringstall og klokker. */
  tech: z.object({ font: z.enum(FONT_IDS), size: z.number().min(0.6).max(1.6) }),
  /** Den store teksten i matlagingsmodus kan leses som brødtekst eller settes som en overskrift. */
  cookingStep: z.enum(["body", "heading"]),
});
export type TypeConfig = z.infer<typeof typeConfigSchema>;

function style(font: FontId, overrides: Partial<GroupStyle> = {}): GroupStyle {
  return {
    font,
    size: 1,
    weight: null,
    strong: null,
    tracking: null,
    leading: 1,
    color: null,
    opticalSize: null,
    softness: 0,
    wonky: false,
    digits: "default",
    ...overrides,
  };
}

export const PRESET_IDS = ["today", "a", "b", "c", "d", "e", "f"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export interface Preset {
  /** Kort merke på knappen. */
  mark: string;
  label: string;
  fonts: string;
  idea: string;
  config: TypeConfig;
}

const PLEX: TypeConfig["tech"] = { font: "ibm-plex-mono", size: 1 };

export const PRESETS: Record<PresetId, Preset> = {
  today: {
    mark: "I dag",
    label: "Dagens",
    fonts: "Quicksand",
    idea: "Appen slik den er nå, uten endringer.",
    config: {
      groups: {
        display: style("quicksand"),
        heading: style("quicksand"),
        body: style("quicksand"),
        ui: style("quicksand"),
        meta: style("quicksand"),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  a: {
    mark: "A",
    label: "Nordisk kokebok",
    fonts: "Fraunces og DM Sans",
    idea: "Myke, litt skjeve bokstaver med tydelig kontrast, som tittelen på en kokebok.",
    config: {
      groups: {
        display: style("fraunces", { size: 1.04, weight: 460, tracking: -14, softness: 60 }),
        heading: style("fraunces", { size: 1.02, weight: 560, tracking: -6, softness: 60 }),
        body: style("dm-sans", { weight: 420, strong: 620 }),
        ui: style("dm-sans", { weight: 560 }),
        meta: style("dm-sans", { weight: 450, strong: 600 }),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  b: {
    mark: "B",
    label: "Naturhåndbok",
    fonts: "Literata og Source Sans 3",
    idea: "Bokskrift laget for lang lesing, med en smal og saklig skrift til resten.",
    config: {
      groups: {
        display: style("literata", { weight: 480, tracking: -16 }),
        heading: style("literata", { size: 0.98, weight: 580, tracking: -8, leading: 1.04 }),
        body: style("source-sans-3", { size: 1.09, weight: 420, strong: 640, leading: 0.97 }),
        ui: style("source-sans-3", { size: 1.08, weight: 600 }),
        meta: style("source-sans-3", { size: 1.08, weight: 460, strong: 640 }),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  c: {
    mark: "C",
    label: "Moderne gastronomi",
    fonts: "Lora og DM Sans",
    idea: "Jevn, elegant skrift med børstede buer, som en god restaurantmeny.",
    config: {
      groups: {
        display: style("lora", { size: 1.02, weight: 470, tracking: -12 }),
        heading: style("lora", { weight: 590, tracking: -6, leading: 1.04 }),
        body: style("dm-sans", { weight: 420, strong: 620 }),
        ui: style("dm-sans", { weight: 560 }),
        meta: style("dm-sans", { weight: 450, strong: 600 }),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  d: {
    mark: "D",
    label: "Forsiktig revisjon",
    fonts: "Fraunces og Quicksand",
    idea: "Bare overskriftene endres. Resten av appen beholder Quicksand.",
    config: {
      groups: {
        display: style("fraunces", { size: 1.04, weight: 420, tracking: -14, softness: 100 }),
        heading: style("fraunces", { size: 1.02, weight: 540, tracking: -6, softness: 100 }),
        body: style("quicksand"),
        ui: style("quicksand"),
        meta: style("quicksand"),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  e: {
    mark: "E",
    label: "Feltnotat",
    fonts: "Alegreya og Alegreya Sans",
    idea: "Mitt forslag. Begge er tegnet med samme brede penn, slik ikonene er.",
    config: {
      groups: {
        display: style("alegreya", { size: 1.16, weight: 520, tracking: -8, digits: "lining" }),
        heading: style("alegreya", { size: 1.14, weight: 640, tracking: -2, digits: "lining" }),
        body: style("alegreya-sans", {
          size: 1.13,
          weight: 500,
          strong: 700,
          leading: 0.95,
          digits: "lining",
        }),
        ui: style("alegreya-sans", { size: 1.12, weight: 700, digits: "lining" }),
        meta: style("alegreya-sans", { size: 1.12, weight: 500, strong: 700, digits: "lining" }),
      },
      tech: PLEX,
      cookingStep: "heading",
    },
  },
  f: {
    mark: "F",
    label: "Skandinavisk grotesk",
    fonts: "Schibsted Grotesk",
    idea: "Mitt forslag uten seriffer. Én norsk skrift til alt, som i avisene.",
    config: {
      groups: {
        display: style("schibsted-grotesk", { size: 0.96, weight: 560, tracking: -26 }),
        heading: style("schibsted-grotesk", { size: 0.95, weight: 640, tracking: -14 }),
        body: style("schibsted-grotesk", { size: 0.98, weight: 420, strong: 620 }),
        ui: style("schibsted-grotesk", { size: 0.98, weight: 560 }),
        meta: style("schibsted-grotesk", { size: 0.98, weight: 460, strong: 620 }),
      },
      tech: PLEX,
      cookingStep: "body",
    },
  },
};

export const presetName = (id: PresetId): string =>
  id === "today" ? PRESETS.today.label : `${PRESETS[id].mark} ${PRESETS[id].label}`;

/** Et oppsett: hvor det startet, og hvordan det er nå. */
export interface Setup {
  base: PresetId;
  /** Navnet på favoritten oppsettet kommer fra. */
  name: string | null;
  config: TypeConfig;
}

export const presetSetup = (base: PresetId): Setup => ({
  base,
  name: null,
  config: PRESETS[base].config,
});

export const setupName = ({ base, name }: Setup): string => name ?? presetName(base);

export function isSameStyle<T extends object>(a: T, b: T): boolean {
  return Object.entries(a).every(([key, value]) => b[key as keyof T] === value);
}

export function isSameConfig(a: TypeConfig, b: TypeConfig): boolean {
  return (
    a.cookingStep === b.cookingStep &&
    isSameStyle(a.tech, b.tech) &&
    GROUP_IDS.every((id) => isSameStyle(a.groups[id], b.groups[id]))
  );
}

/** Bytter skrift og nullstiller det den nye skriften ikke har. */
export function withFont(current: GroupStyle, font: FontId): GroupStyle {
  const { weights, opticalSize, softness, wonky, digitStyles } = FONTS[font];
  const clamp = (weight: number | null) =>
    weight === null ? null : Math.min(weights[1], Math.max(weights[0], weight));
  return {
    ...current,
    font,
    weight: clamp(current.weight),
    strong: clamp(current.strong),
    opticalSize: opticalSize ? current.opticalSize : null,
    softness: softness ? current.softness : 0,
    wonky: wonky ? current.wonky : false,
    digits: digitStyles ? current.digits : "default",
  };
}
