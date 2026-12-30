"use client";

import { CLOUD_DENSITY, type SurfaceVariant, type TileOrder } from "./engine/bake";
import type { Params } from "./engine/params";
import { luminance, type Rgb } from "./engine/surface";
import { tile, type ReadyTile } from "./engine/tiles";
import { CLAY, PAPER, STONE } from "./materials";
import { clamp, css, follow, mix, TOKENS, type Mode, type Token } from "./palette";
import { keysFor, paramsOf, type Config, type LineId } from "./settings";

/* Fra oppsett til stil. Alt legges utenpå appens egen CSS i forhåndsvisningen: bakgrunner, skygger og farger. Ingenting
   her endrer mål eller avstander, så siden står helt stille når man bytter. */

export interface Skin {
  css: string;
  urls: readonly string[];
  readings: readonly Reading[];
  tiles: readonly { part: string; tile: ReadyTile }[];
  /** Fargene i bruk, til verkstedets egne prøver. */
  colors: { stone: Rgb; paper: Rgb; ink: Rgb };
}
/** Kontrasten mellom en tekst og det verste stedet på flaten den står på. */
export interface Reading {
  label: string;
  ratio: number;
  needs: number;
}

/** Ingen skjerm viser forskjell på mer enn to piksler per CSS-piksel i så svake mønstre. */
export const MAX_DENSITY = 2;
const WHITE: Rgb = [255, 255, 255];

const contrast = (a: Rgb, b: Rgb): number => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

export interface SkinOptions {
  mode: Mode;
  /** Av gir samme farger, skygger og linjer, men helt glatte flater. */
  textures: boolean;
  density: number;
}

interface Cover {
  /** Fargen under teksturen, og selve teksturen. Uten tekstur er det bare farge. */
  fill: Rgb;
  images: readonly string[];
  sizes: readonly string[];
  /** Snittfargen, slik flaten ser ut på avstand. */
  color: Rgb;
  darkest: Rgb;
  lightest: Rgb;
}

function cover(base: Rgb, tiles: readonly ReadyTile[], textured: boolean): Cover {
  // Flisen er laget for grunnfargen. Uten tekstur brukes snittet, så flaten er like lys som før.
  const [first] = tiles;
  const flat = first?.mean ?? base;
  if (!textured || !first) {
    return { fill: flat, images: [], sizes: [], color: flat, darkest: flat, lightest: flat };
  }
  const add = (key: "darkest" | "lightest") =>
    tiles.reduce<Rgb>((sum, own) => follow(sum, own.mean, own[key]), flat);
  return {
    fill: base,
    images: tiles.map(({ url }) => `url("${url}")`),
    sizes: tiles.map(({ span }) => `${span}px ${span}px`),
    color: flat,
    darkest: add("darkest"),
    lightest: add("lightest"),
  };
}

/** Kontrasten på det stedet av flaten der teksten er vanskeligst å lese. */
const worst = (text: Rgb, { darkest, lightest }: Cover) =>
  Math.min(contrast(text, darkest), contrast(text, lightest));

/** Bakgrunnen i CSS. `lights` er refleksene, som ligger over teksturen og fyller hele flaten. */
const paint = ({ fill, images, sizes }: Cover, lights: readonly string[] = []): string => {
  const layers = [...lights, ...images];
  if (layers.length === 0) return `background:${css(fill)};`;
  const list = (light: string, texture: readonly string[]) =>
    [...lights.map(() => light), ...texture].join(",");
  return [
    `background-color:${css(fill)}`,
    `background-image:${layers.join(",")}`,
    `background-size:${list("100% 100%", sizes)}`,
    `background-repeat:${list(
      "no-repeat",
      images.map(() => "repeat"),
    )};`,
  ].join(";");
};

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
const veil = (color: string, amount: number) =>
  `rgb(${color} / ${Math.round(clamp(amount, 0, 1) * 1000) / 1000})`;

export async function buildSkin(
  config: Config,
  { mode, textures, density }: SkinOptions,
): Promise<Skin> {
  const dark = mode === "dark";
  const today = TOKENS[mode];
  const { light } = config;
  const turn = (light.angle * Math.PI) / 180;
  /** Vei mot lyset på skjermen. */
  const toward = { x: Math.sin(turn), y: -Math.cos(turn) };

  const order = (
    kind: TileOrder["kind"],
    variant: SurfaceVariant,
    base: Rgb,
    relief: number,
    more?: Partial<Params>,
  ) => {
    const params = paramsOf(config, variant);
    // Bare det materialet bruker, tas med, så en uvedkommende endring ikke lager flisen på nytt.
    const used = Object.fromEntries(
      keysFor(variant).map((key) => [key, params[key]]),
    ) as Partial<Params>;
    delete used.gloss;
    delete used.focus;
    delete used.rim;
    return tile({
      kind,
      variant,
      base: base.map(Math.round) as unknown as Rgb,
      params: { ...used, ...more },
      relief,
      angle: kind === "clouds" ? 0 : light.angle,
      density: kind === "clouds" ? CLOUD_DENSITY : density,
    });
  };

  // Naturstein
  const stoneId = dark ? config.stone.night : config.stone.material;
  const stone = STONE[stoneId];
  const stoneBase = mix(today.bg, stone[mode], config.stone.tone);
  // Naturpapir
  const paperId = config.paper.material;
  const paper = PAPER[paperId];
  const paperBase = mix(today.surface, paper[mode], config.paper.tone);
  // Keramikk
  const clayId = config.clay.material;
  const clay = CLAY[clayId];
  const shiftedSunken = follow(today["surface-sunken"], today.bg, stoneBase);
  const glazeBase = mix(today.accent, clay[mode].glaze, config.clay.tone);
  const chosenBase = mix(today["accent-soft"], clay[mode].chosen, config.clay.tone);
  const rawBase = mix(shiftedSunken, clay[mode].raw, config.clay.tone);
  const deepBase = dark ? mix(today.accent, [0, 0, 0], 0.45) : today.ink;

  const paperTile = order("paper", paperId, paperBase, paper.relief);
  const [stoneFine, stoneWide, paperFine, glaze, chosen, raw, deep] = await Promise.all([
    order("stone", stoneId, stoneBase, stone.relief),
    order("clouds", stoneId, stoneBase, 0),
    paperTile,
    order("clay", clayId, glazeBase, clay.relief),
    order("clay", clayId, chosenBase, clay.relief),
    // Leiren uten glasur er alltid matt og sandet, uansett hvilken glasur som er valgt.
    order("clay", "steingods", rawBase, CLAY.steingods.relief * 0.8),
    order("clay", clayId, deepBase, clay.relief),
  ]);

  const stoneTiles = [stoneFine, stoneWide];
  const stoneCover = cover(stoneBase, stoneTiles, textures && config.stone.on);
  const paperCover = cover(paperBase, [paperFine], textures && config.paper.on);
  const fired = textures && config.clay.on;
  const glazeCover = cover(glazeBase, [glaze], fired);
  const chosenCover = cover(chosenBase, [chosen], fired);
  const rawCover = cover(rawBase, [raw], fired);
  const deepCover = cover(deepBase, [deep], fired);

  /* Steinen og papiret er litt mørkere enn flatene i dag. Teksten flyttes så vidt mot blekket til den er lesbar også på
     det verste stedet. Det regnes likt med og uten tekstur, så teksten ikke skifter farge når teksturen slås av. */
  const under = [cover(stoneBase, stoneTiles, true), cover(paperBase, [paperFine], true)];
  const legible = (text: Rgb, needs: number): Rgb => {
    const steps = Array.from({ length: 21 }, (_, i) => mix(text, today.ink, i / 20));
    return steps.find((color) => under.every((flat) => worst(color, flat) >= needs)) ?? today.ink;
  };

  /* Farger som må følge med når steinen eller papiret får en annen tone. */
  const tokens: Record<Token, Rgb> = {
    ...today,
    bg: stoneCover.color,
    surface: paperCover.color,
    "surface-2": mix(paperCover.color, stoneCover.color, 0.55),
    "surface-sunken": shiftedSunken,
    line: follow(today.line, today.bg, stoneBase),
    "line-strong": follow(today["line-strong"], today.bg, stoneBase),
    "ink-2": legible(today["ink-2"], 4.6),
    "ink-3": legible(today["ink-3"], 4.6),
    title: legible(today.title, 3.1),
    accent: glazeCover.color,
    "accent-soft": chosenCover.color,
  };
  const lines = lineRules(light.lines, tokens, dark);
  const rules = [
    `.em-app.em-app{${Object.entries({ ...tokens, ...lines.tokens })
      .map(([name, color]) => `--em-${name}:${css(color)};`)
      .join("")}${dark ? "--em-shadow:0,0,0;color-scheme:dark;" : ""}}`,
    ...(dark ? [DARK_FIXES] : []),
    stoneRules(stoneCover),
    lines.css,
    paperRules(paperCover, paperFine.span, toward, light.shadow, dark),
    clayRules({
      glaze: glazeCover,
      chosen: chosenCover,
      raw: rawCover,
      deep: deepCover,
      span: glaze.span,
      toward,
      dark,
      fired,
      shine: clay.shine * paramsOf(config, clayId).gloss,
      tightness: clay.tightness * paramsOf(config, clayId).focus,
      rim: paramsOf(config, clayId).rim * paramsOf(config, clayId).strength,
      shadow: light.shadow,
    }),
  ].join("\n");

  // Refleksen på knappen er lysest i hjørnet mot lyset. Teksten står i midten, der den er omtrent halvparten.
  const lit = mix(
    glazeCover.lightest,
    WHITE,
    fired ? glow(clay.shine * paramsOf(config, clayId).gloss) * 0.5 : 0,
  );
  const readings: Reading[] = [
    { label: "Vanlig tekst på papir", ratio: worst(tokens.ink, paperCover), needs: 7 },
    { label: "Svak tekst på papir", ratio: worst(tokens["ink-3"], paperCover), needs: 4.5 },
    { label: "Svak tekst på stein", ratio: worst(tokens["ink-3"], stoneCover), needs: 4.5 },
    { label: "Overskrift på stein", ratio: worst(tokens.title, stoneCover), needs: 3 },
    { label: "Tekst på hovedknapp", ratio: contrast(WHITE, lit), needs: 4.5 },
    { label: "Tekst på valgt knapp", ratio: worst(tokens["accent-ink"], chosenCover), needs: 4.5 },
  ];
  const used = [
    { part: "Stein, fin", tile: stoneFine },
    { part: "Stein, skyer", tile: stoneWide },
    { part: "Papir", tile: paperFine },
    { part: "Glasur", tile: glaze },
    { part: "Valgt", tile: chosen },
    { part: "Rå leire", tile: raw },
    { part: "Mørk glasur", tile: deep },
  ];
  return {
    css: rules,
    urls: textures ? used.map(({ tile: { url } }) => url) : [],
    readings,
    tiles: used,
    colors: { stone: stoneCover.color, paper: paperCover.color, ink: tokens.ink },
  };
}

/* ── Naturstein ── */
const stoneRules = (stone: Cover) => `
.em-app.em-app,.em-app :is(.emd-topbar,.emd-adminnav,.emd-cook-screen,[data-mat=stone]){${paint(stone)}}
.em-app .emd-topbar{backdrop-filter:none}`;

function lineRules(id: LineId, tokens: Record<Token, Rgb>, dark: boolean) {
  const softer = (share: number): Partial<Record<Token, Rgb>> => ({
    line: mix(tokens.line, tokens.bg, share),
    "line-strong": mix(tokens["line-strong"], tokens.bg, share * 0.5),
  });
  if (id === "today") return { tokens: {}, css: "" };
  if (id === "soft") return { tokens: softer(0.4), css: "" };
  if (id === "none") {
    return {
      tokens: softer(0.55),
      css: ".em-app .emd-topbar{border-bottom-color:transparent}",
    };
  }
  // Et spor i steinen: skygge på siden nærmest lyset, og en lys kant der lyset treffer.
  return {
    tokens: softer(0.3),
    css: `.em-app .emd-topbar{border-bottom-color:${veil("0 0 0", dark ? 0.5 : 0.2)};box-shadow:0 1px 0 ${veil("255 255 255", dark ? 0.09 : 0.7)}}`,
  };
}

/* ── Naturpapir ── */
/** Arkene i en liste får hvert sitt utsnitt av flisen, så ingen naboer er like. */
const CUTS = [
  [0, 0],
  [0.37, 0.61],
  [0.71, 0.23],
  [0.19, 0.83],
  [0.53, 0.43],
  [0.89, 0.07],
  [0.29, 0.31],
] as const;
const SHEETS =
  ".em-card:not(.em-card--danger,.em-card--added),.em-sheet,.em-searchmenu,.emd-navmenu,.em-tabmenu,.em-tabbar,.emd-cook__stepcard,.em-imagebar,.em-flap[aria-selected=true]";

function paperRules(
  paper: Cover,
  span: number,
  toward: { x: number; y: number },
  shadow: number,
  dark: boolean,
): string {
  // Kortet teller plassen sin i lista. Ligger det alene i en ramme, teller rammen i stedet.
  const cuts = CUTS.map(([x, y], i) => {
    const nth = `:nth-child(${CUTS.length}n+${i + 1})`;
    const place = `{background-position:${px(-x * span)} ${px(-y * span)}}`;
    const wrapped = `.em-app :is(li,article,section,a,div)${nth}>.em-card${place}`;
    return i === 0 ? wrapped : `${wrapped}\n.em-app .em-card.em-card.em-card${nth}${place}`;
  }).join("\n");
  const tone = dark ? "0 0 0" : "52 44 32";
  const deepness = dark ? 2.6 : 1;
  // Arket ligger på steinen: en smal, mørk skygge helt inntil kanten, og en svak og bred rundt den.
  const contact =
    shadow === 0
      ? ""
      : `.em-app .em-card:not(.em-card .em-card),.em-app .emd-cook__stepcard{box-shadow:${px(-toward.x * 0.6)} ${px(-toward.y * 0.8)} 1.2px ${veil(tone, 0.13 * shadow * deepness)},${px(-toward.x * 2.4)} ${px(-toward.y * 3)} 7px -1px ${veil(tone, 0.075 * shadow * deepness)}}`;
  return `.em-app :is(${SHEETS}){${paint(paper)}}\n${cuts}\n${contact}`;
}

/* ── Keramikk ── */
const GLAZED = ".em-btn--primary,.emd-cook__timerbtn:not(.is-disabled),.emd-cook__finish";
const DEEP = ".emd-cook__next";
const RAW =
  ".em-btn--ghost:not(.em-listrow .em-btn--ghost),.em-sheet__close,.emd-stepper__btn,.emd-cook__ctrl:not(.is-on),.em-filterchip:not([aria-pressed=true])";
const CHOSEN = ".em-filterchip[aria-pressed=true],.emd-cook__ctrl.is-on";
const KNOB = ".em-seg button[aria-pressed=true]";
const OFF = ":is(:disabled,[aria-disabled=true],.is-disabled)";

/** Hvor lys refleksen er på det sterkeste. */
const glow = (shine: number) => 0.17 * shine;

function clayRules({
  glaze,
  chosen,
  raw,
  deep,
  span,
  toward,
  dark,
  fired,
  shine,
  tightness,
  rim,
  shadow,
}: {
  glaze: Cover;
  chosen: Cover;
  raw: Cover;
  deep: Cover;
  span: number;
  toward: { x: number; y: number };
  dark: boolean;
  fired: boolean;
  shine: number;
  tightness: number;
  rim: number;
  shadow: number;
}): string {
  /* `--mat-lit` er hvor mye lys flaten fanger (1 i ro), og `--mat-press` er hvor langt ned den er trykket. Begge kan
     animeres, så lyset glir i stedet for å hoppe. Nettlesere uten støtte bytter bare med en gang. */
  const at = `${Math.round(50 + toward.x * 46)}% ${Math.round(50 + toward.y * 58)}%`;
  const wide = Math.round(clamp(95 / Math.sqrt(tightness), 55, 150));
  /** Blank glasur har også en liten, samlet refleks langs kanten. */
  const crisp = tightness >= 1.3;
  const reflections = (strength: number): string[] => {
    if (!fired) return [];
    const peak = Math.round(glow(shine) * strength * 1000) / 1000;
    const white = (amount: string) => `rgb(255 255 255 / calc(${amount} * var(--mat-lit)))`;
    const soft = `radial-gradient(ellipse ${wide}% ${Math.round(wide * 1.15)}% at ${at},${white(`${peak} * (1 - var(--mat-press) * .55)`)},${white(`${peak * 0.32}`)} 46%,transparent 100%)`;
    const band = `radial-gradient(ellipse 34% 26% at ${Math.round(50 + toward.x * 40)}% ${Math.round(50 + toward.y * 44)}%,${white(`${peak * 0.75} * (1 - var(--mat-press))`)},transparent 100%)`;
    return crisp ? [band, soft] : [soft];
  };
  const glazed = (own: Cover, strength: number) => paint(own, reflections(strength));
  const tone = dark ? "0 0 0" : "40 34 24";
  const deepness = dark ? 2.2 : 1;
  const lift = (height: number) =>
    `${px(-toward.x * 0.7 * height)} calc(${px(-toward.y * 1.1 * height)} * (1 - var(--mat-press))) calc(${px(1.6 * height)} * (1 - var(--mat-press) * .7)) ${veil(tone, 0.24 * shadow * deepness)}`;
  // Der glasuren er tynn, i kanten, skinner den lyse leiren gjennom.
  const thin = (amount: number) =>
    fired
      ? `,inset ${px(-toward.x * 0.5)} ${px(-toward.y * 0.7)} 0 .5px ${veil("255 236 205", 0.13 * rim * amount)},inset 0 0 5px -1px ${veil("255 236 205", 0.12 * rim * amount)}`
      : "";
  // Når knappen er nede, ligger kanten nærmest lyset i skygge.
  const hollow = `,inset calc(${px(toward.x * -1.6)} * var(--mat-press)) calc(${px(toward.y * -1.8)} * var(--mat-press)) calc(3px * var(--mat-press)) rgb(0 0 0 / calc(.3 * var(--mat-press)))`;
  /** Deaktiverte knapper glir litt inn i flaten de ligger på. */
  const quiet: Rgb = dark ? [40, 46, 42] : [246, 243, 234];
  const every = [GLAZED, DEEP, RAW, CHOSEN, KNOB].join(",");
  return `
@property --mat-lit{syntax:"<number>";inherits:false;initial-value:1}
@property --mat-press{syntax:"<number>";inherits:false;initial-value:0}
.em-app :is(${every}){--mat-lit:1;--mat-press:0;-webkit-tap-highlight-color:transparent;transition:--mat-lit .28s ease-out,--mat-press .24s cubic-bezier(.3,1.5,.5,1),translate .24s cubic-bezier(.3,1.5,.5,1)}
.em-app :is(${GLAZED}){${glazed(glaze, 1)}color:#fff;box-shadow:${lift(1)}${thin(1)}${hollow}}
.em-app :is(${DEEP}){${glazed(deep, 1)}color:#fff;box-shadow:${lift(1)}${thin(0.7)}${hollow}}
.em-app :is(${RAW}){${paint(raw)}box-shadow:${lift(0.75)}${hollow}}
.em-app .em-filterchip:not([aria-pressed=true]){box-shadow:none}
.em-app :is(${CHOSEN}){${glazed(chosen, dark ? 0.6 : 1.3)}box-shadow:${lift(0.75)}${hollow}}
.em-app .em-seg{background:${css(mix(raw.color, [0, 0, 0], dark ? 0.28 : 0.045))};box-shadow:inset ${px(-toward.x)} ${px(-toward.y)} 2px ${veil(tone, 0.13 * deepness)}}
.em-app ${KNOB}{${glazed(chosen, dark ? 0.6 : 1.3)}color:var(--em-accent-ink);box-shadow:${lift(0.9)}${hollow}}
${[1, 2, 3]
  .map(
    (i) =>
      `.em-app :is(.em-btn,.em-filterchip,.emd-stepper__btn):nth-child(4n+${i}){background-position:${reflections(
        1,
      )
        .map(() => "0 0,")
        .join("")}${px(-span * 0.27 * i)} ${px(-span * 0.41 * i)}}`,
  )
  .join("\n")}
.em-app :is(${RAW}):nth-child(n){background-position:${px(-span * 0.31)} ${px(-span * 0.17)}}
@media (hover:hover){.em-app :is(${every}):hover:not(${OFF}){--mat-lit:1.75;filter:none}
.em-app :is(${RAW}):hover:not(${OFF}){background-color:${css(mix(raw.color, dark ? WHITE : [0, 0, 0], 0.045))}}
.em-app :is(${GLAZED},${DEEP}):hover:not(${OFF}){background-color:${css(mix(glaze.color, WHITE, 0.05))}}}
.em-app ${DEEP}:hover:not(${OFF}){background-color:${css(mix(deep.color, WHITE, 0.06))}}
.em-app :is(${every}):active:not(${OFF}){--mat-press:1;translate:0 1px;transition-duration:.05s}
.em-app.em-app :is(.em-btn,.em-filterchip,.emd-stepper__btn,.emd-cook__timerbtn)${OFF}{background-image:none;background-color:${css(mix(raw.color, quiet, 0.25))};color:var(--em-ink-3);box-shadow:none;border-color:transparent;opacity:1;cursor:default}
.em-app .em-slider::-webkit-slider-thumb{background-image:${fired ? `radial-gradient(circle at ${at},rgb(255 255 255 / ${Math.round(clamp(glow(shine) * 2.4, 0, 0.6) * 100) / 100}),transparent 70%)` : "none"}}
.em-app :is(${every})[data-vis=hover]{--mat-lit:1.75;filter:none}
.em-app :is(${every})[data-vis=press]{--mat-press:1;translate:0 1px}
@media (prefers-reduced-motion:reduce){.em-app :is(${every}){transition:none}.em-app :is(${every}):active{translate:none}}`;
}
/* ── Mørk modus ── */
const DARK_FIXES = `
:where(.em-app) :where(select,textarea,input:not([type=checkbox],[type=radio],[type=range])){background-color:var(--em-surface);color:var(--em-ink)}
.em-app :is(.emd-label,:is(.emd-labels,.emd-photo__labels)>.em-chip){background:rgb(28 33 30 / .82);color:#f1ede2}
.em-app .em-overlay{background:rgb(0 0 0 / .5)}
.em-app img{filter:brightness(.94)}`;
