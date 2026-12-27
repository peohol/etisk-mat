import { type GroupId, type GroupStyle, type TypeConfig } from "./config";
import { FONTS, fontStack } from "./fonts";

/* Legger et typografisk oppsett oppå de ekte sidene i appen, uten å endre dem.
 *
 * Reglene i appens stilark skrives ut på nytt med samme selektor og en variabel i verdien, for eksempel
 * `font-size: calc(13px * var(--t-size, 1))`. Hver gruppe tekst setter sine variabler, og de arves nedover. En
 * variabel som ikke er satt, faller tilbake til verdien appen har i dag. Å dra i en glider endrer bare variablene. */

/* Hvilken tekst som hører til hvilken gruppe. Senere grupper vinner når et element passer i flere. */
const BODY = [
  ".em-app",
  ".emd-gather__item",
  ".emd-cook__prev",
  ".emd-cook__next",
  ".em-tooltip",
] as const;
const UI = [
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  ".em-btn",
  ".em-linkbtn",
  ".emd-topbar",
  ".em-tabbar",
  ".em-tabmenu",
  ".em-search",
  ".em-searchmenu",
  ".emd-back",
  ".emd-cook__exit",
  ".em-scorerow__label",
] as const;
const META = [
  ".em-faint",
  ".em-eyebrow",
  ".em-ingsection",
  ".em-equip__title",
  ".em-categoryline",
  ".em-chip",
  ".em-conf",
  ".em-scorerow__band",
  ".em-srcrow__meta",
  ".em-searchmenu__label",
  ".em-searchmenu__itemsub",
  ".em-filterchip .count",
  ".emd-cook__nexteyebrow",
  ".em-navbadge",
] as const;
/* Overskrifter som i appen er satt som små etiketter, regnes som metadata. */
const HEADING = [
  ":is(h2,h3,h4):not(.em-eyebrow,.em-ingsection,.em-equip__title)",
  ".em-display:not(h1,.emd-cook__steptext)",
  ".em-cardtitle",
] as const;
const DISPLAY = ["h1"] as const;

const ROOTS: Record<GroupId, readonly string[]> = {
  body: BODY,
  ui: UI,
  meta: META,
  heading: HEADING,
  display: DISPLAY,
};
const ORDER: readonly GroupId[] = ["body", "ui", "meta", "heading", "display"];

/** Navnet ved siden av logoen er en del av den, og skal aldri endres. */
const BRAND = [".emd-brand__name", ".em-mtopbar__title"] as const;
const COOKING_STEP = ".emd-cook__steptext";
/** Enhetene man kan trykke på, er knapper og følger knappene, også i dag. */
const TECH = ".em-mono:not(button)";
/** Lys tekst på mørk bunn skal ikke få fargen som er valgt for vanlig tekst. */
const ON_DARK = ".emd-cook__next, .emd-cook__next *, .em-tooltip";

/** `:where` gir ingen vekt, så appens egne regler alltid vinner der de sier noe. */
const inApp = (selectors: readonly string[]) =>
  `:where(${selectors.map((selector) => (selector === ".em-app" ? selector : `.em-app ${selector}`)).join(",")})`;

/* ── Den faste delen: appens regler med variabler ─────────────────────────────────────────────────────── */

const isStrong = (weight: string) =>
  weight === "bolder" || weight === "bold" || Number(weight) >= 600;
const weightValue = (weight: string) =>
  `var(${isStrong(weight) ? "--t-strong" : "--t-weight"}, ${weight})`;

const NEUTRAL_INK = /^var\(\s*--em-(ink|ink-2|ink-3|title)\s*\)$/;
const ABSOLUTE_SIZE = /^(?:[\d.]+(?:px|rem)|var\(--em-text-[a-z0-9]+\))$/;

function overridesFor(style: CSSStyleDeclaration): string {
  const out: string[] = [];
  const add = (property: string, value: string) => {
    const priority = style.getPropertyPriority(property) ? " !important" : "";
    out.push(`${property}:${value}${priority}`);
  };
  const size = style.fontSize;
  if (ABSOLUTE_SIZE.test(size)) add("font-size", `calc(${size} * var(--t-size, 1))`);
  if (style.fontWeight) add("font-weight", weightValue(style.fontWeight));
  const leading = style.lineHeight;
  if (Number(leading) > 1) add("line-height", `calc(${leading} * var(--t-leading, 1))`);
  const tracking = style.letterSpacing;
  // Sperret tekst, som små versaler, beholder sperringen i tillegg til valget.
  if (parseFloat(tracking) > 0) {
    add("letter-spacing", `calc(${tracking} + var(--t-tracking, 0em))`);
  } else if (tracking) {
    add("letter-spacing", `var(--t-tracking, ${tracking})`);
  }
  if (NEUTRAL_INK.test(style.color)) add("color", `var(--t-color, ${style.color})`);
  return out.join(";");
}

function rewriteRules(rules: CSSRuleList): string {
  let css = "";
  for (const rule of rules) {
    if (rule.constructor.name === "CSSStyleRule") {
      const { selectorText, style } = rule as CSSStyleRule;
      if (BRAND.some((brand) => selectorText.includes(brand))) continue;
      const overrides = overridesFor(style);
      if (overrides) css += `${selectorText}{${overrides}}\n`;
    } else if (rule.constructor.name === "CSSMediaRule") {
      const { conditionText, cssRules } = rule as CSSMediaRule;
      const inner = rewriteRules(cssRules);
      if (inner) css += `@media ${conditionText}{${inner}}\n`;
    }
  }
  return css;
}

/* Mange størrelser står rett på elementet. De treffes på verdien, med og uten mellomrom etter kolon. */
function inlineSelector(property: string, value: string): string {
  return [`${property}:${value}`, `${property}: ${value}`]
    .flatMap((text) => [`.em-app [style*="${text};"]`, `.em-app [style$="${text}"]`])
    .join(",");
}

function rewriteInline(): string {
  const css: string[] = [];
  for (let size = 10; size <= 50; size += 0.5) {
    css.push(
      `${inlineSelector("font-size", `${size}px`)}{font-size:calc(${size}px * var(--t-size, 1)) !important}`,
    );
  }
  for (const weight of ["400", "500", "600", "700"]) {
    css.push(
      `${inlineSelector("font-weight", weight)}{font-weight:${weightValue(weight)} !important}`,
    );
  }
  for (const leading of [
    "1.12",
    "1.15",
    "1.2",
    "1.3",
    "1.35",
    "1.4",
    "1.45",
    "1.5",
    "1.55",
    "1.6",
  ]) {
    css.push(
      `${inlineSelector("line-height", leading)}{line-height:calc(${leading} * var(--t-leading, 1)) !important}`,
    );
  }
  return css.join("\n");
}

const EVERYTHING = `
:where(.em-app, .em-app *) { letter-spacing: var(--t-tracking, inherit); font-variant-numeric: var(--t-digits, inherit); }
.em-app, .em-app *:not(svg, svg *) {
  font-family: var(--t-family) !important;
  font-variation-settings: var(--t-axes, normal) !important;
}
${ORDER.map(
  (group) => `${inApp(ROOTS[group])} {
  font-weight: var(--t-weight, inherit);
  line-height: var(--t-root-leading, inherit);
  color: var(--t-color, inherit);
}`,
).join("\n")}
:where(.em-app ${TECH}) { font-size: calc(1em * var(--t-size, 1)); }
`;

/** Skriver om stilarkene på en side. Gjøres én gang per side, ikke for hver justering. */
export function rewriteStylesheets(doc: Document): string {
  let rewritten = "";
  for (const sheet of doc.styleSheets) {
    if ((sheet.ownerNode as Element | null)?.hasAttribute("data-typografi")) continue;
    try {
      rewritten += rewriteRules(sheet.cssRules);
    } catch {
      // Stilark fra andre nettsteder (Google Fonts) kan ikke leses, og har bare skriftfiler.
    }
  }
  return `${EVERYTHING}\n${rewritten}\n${rewriteInline()}`;
}

/* ── Den delen som endres når man justerer ────────────────────────────────────────────────────────────── */

/** `initial` på en variabel betyr «ikke satt», så dagens verdi gjelder. */
const orToday = (value: string | number | null) => value ?? "initial";

function axes({ font, opticalSize, softness, wonky }: GroupStyle): string {
  const info = FONTS[font];
  const settings = [
    info.opticalSize && opticalSize !== null ? `"opsz" ${opticalSize}` : null,
    info.softness ? `"SOFT" ${softness}` : null,
    info.wonky ? `"WONK" ${wonky ? 1 : 0}` : null,
  ].filter(Boolean);
  return settings.length > 0 ? settings.join(", ") : "normal";
}

const DIGITS = { default: "initial", lining: "lining-nums", oldstyle: "oldstyle-nums" } as const;

function variables(group: GroupId, style: GroupStyle): string {
  const tracking = style.tracking === null ? null : `${style.tracking / 1000}em`;
  // Knappetekst er halvfet i dag, så det er den tyngden glideren styrer. I overskrifter er alt like tungt.
  const uniform = group === "display" || group === "heading";
  const weight = group === "ui" ? null : style.weight;
  const strong = group === "ui" || uniform ? style.weight : style.strong;
  return [
    `--t-family:${fontStack(style.font)}`,
    `--t-axes:${axes(style)}`,
    `--t-digits:${DIGITS[style.digits]}`,
    `--t-size:${style.size}`,
    `--t-weight:${orToday(weight)}`,
    `--t-strong:${orToday(strong)}`,
    `--t-tracking:${orToday(tracking)}`,
    `--t-leading:${style.leading}`,
    `--t-root-leading:${style.leading === 1 ? "initial" : 1.5 * style.leading}`,
    `--t-color:${orToday(style.color)}`,
  ].join(";");
}

export function configCss({ groups, tech, cookingStep }: TypeConfig): string {
  const { body, heading } = groups;
  // Lange steg leses på avstand. Som overskrift lånes skriften, men tyngden holdes rolig.
  const step: GroupStyle =
    cookingStep === "body"
      ? body
      : {
          ...heading,
          weight: heading.weight === null ? null : Math.min(heading.weight, 450),
          color: heading.color ?? body.color,
        };
  return [
    ...ORDER.map((group) => `${inApp(ROOTS[group])}{${variables(group, groups[group])}}`),
    `${inApp([COOKING_STEP])}{${variables("body", step)}}`,
    `${inApp([TECH])}{--t-family:${fontStack(tech.font)};--t-axes:normal;--t-size:${tech.size};--t-tracking:0em;--t-digits:initial}`,
    `:where(${ON_DARK}){--t-color:initial}`,
    `${inApp(BRAND)}{${variables("body", {
      font: "quicksand",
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
    })}}`,
  ].join("\n");
}

/** Markerer kort hvilken tekst en gruppe gjelder. */
export function highlightCss(group: GroupId): string {
  const selectors =
    group === "body"
      ? [
          "p:not(.em-faint)",
          ".em-muted",
          ".em-step__t",
          ".em-ingline__n",
          ".em-factor",
          COOKING_STEP,
        ]
      : group === "meta"
        ? [...META, TECH]
        : ROOTS[group];
  return `${inApp(selectors)}{outline:2px solid #de963b !important;outline-offset:2px;border-radius:4px}`;
}
