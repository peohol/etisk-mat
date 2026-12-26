import type { CSSProperties, ReactNode } from "react";
import { BRAND_MARK_DEFAULTS, buildUModule, uModuleMirror } from "./brand-geometry";

/* Etisk Mat — linje-ikoner (currentColor). Tro port av design/app/icons.jsx. */

export type IconName =
  // dimensjoner
  | "health"
  | "environment"
  | "price"
  | "ethics"
  | "welfare"
  // ui
  | "search"
  | "back"
  | "chevron"
  | "chevronDown"
  | "close"
  | "info"
  | "alert"
  | "check"
  | "filter"
  | "sort"
  | "clock"
  | "portions"
  | "book"
  | "list"
  | "ingredient"
  | "method"
  | "home"
  | "user"
  | "sourced"
  | "link"
  | "missing"
  | "plus"
  | "minus"
  | "external"
  | "leaf"
  | "flask"
  | "swap"
  | "allergen"
  | "heart"
  | "spark"
  | "play"
  | "sound"
  | "monitor"
  | "pot"
  | "cart"
  | "star"
  | "ban"
  | "help"
  | "gear"
  | "camera"
  | "restart"
  // utstyrskategorier (EQUIPMENT_CATEGORIES i packages/domain); gryte = pot over
  | "knife"
  | "utensils"
  | "measuringJug"
  | "bowl"
  | "bakingTin"
  | "blender"
  | "more";

const PATHS: Record<IconName, ReactNode> = {
  health: (
    <g>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M7.6 12.4c0-2.6 2-4.3 4.4-4.3s4.4 1.7 4.4 4.3" />
      <path d="M9.4 11.6L9.9 20M14.6 11.6L14.1 20" />
    </g>
  ),
  environment: (
    <g>
      <path d="M12 2.6L15.4 8.4L13.9 8.4L17.4 14L15.5 14L19 19.4L5 19.4L8.5 14L6.6 14L10.1 8.4L8.6 8.4Z" />
      <path d="M12 19.4V22" />
    </g>
  ),
  price: (
    <g>
      <rect x="2.75" y="5.5" width="18.5" height="13" rx="2" />
      <path d="M2.75 9.75h18.5" />
      <path d="M6.25 14.75h4.5" />
    </g>
  ),
  ethics: <path d="M12 20s-7-4.6-7-9.2A3.8 3.8 0 0112 8a3.8 3.8 0 017 2.8C19 15.4 12 20 12 20z" />,
  // Favoritt-hjertet (samme form som etikk-hjertet; fylles via style={{ fill: "currentColor" }}).
  heart: <path d="M12 20s-7-4.6-7-9.2A3.8 3.8 0 0112 8a3.8 3.8 0 017 2.8C19 15.4 12 20 12 20z" />,
  welfare: (
    <g>
      <circle cx="7" cy="10" r="1.7" />
      <circle cx="12" cy="8" r="1.7" />
      <circle cx="17" cy="10" r="1.7" />
      <path d="M8.5 16.5c0-2.2 1.6-3.8 3.5-3.8s3.5 1.6 3.5 3.8c0 1.6-1.4 2.3-3.5 2.3s-3.5-.7-3.5-2.3z" />
    </g>
  ),
  search: (
    <g>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </g>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  chevronDown: <path d="M5 9l7 7 7-7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <circle cx="12" cy="7.8" r="0.4" fill="currentColor" />
    </g>
  ),
  alert: (
    <g>
      <path d="M12 4l9 15.5H3z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.5" r="0.4" fill="currentColor" />
    </g>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  filter: (
    <g>
      <path d="M4 7h16M7 12h10M10 17h4" />
    </g>
  ),
  sort: (
    <g>
      <path d="M7 5v14M7 19l-3-3M7 5l3 3M17 19V5M17 5l-3 3M17 19l3-3" />
    </g>
  ),
  clock: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </g>
  ),
  portions: (
    <g>
      <path d="M4 13h16a8 8 0 01-16 0z" />
      <path d="M9 9c0-1 .8-1.6.8-2.6S9 4.5 9 4.5M13 9c0-1 .8-1.6.8-2.6S13 4.5 13 4.5" />
    </g>
  ),
  book: (
    <g>
      <path d="M5 4h11a2 2 0 012 2v14H7a2 2 0 01-2-2z" />
      <path d="M5 17h11" />
    </g>
  ),
  list: (
    <g>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="5" cy="6" r="1" fill="currentColor" />
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="5" cy="18" r="1" fill="currentColor" />
    </g>
  ),
  ingredient: (
    <g>
      <path d="M17 4c-2 0-3.5 1.5-3.5 1.5C9 9 5 14 4 19c5-1 10-5 13.5-9.5C17.5 9.5 19 8 19 6a2 2 0 00-2-2z" />
      <path d="M14 6l3 3" />
    </g>
  ),
  method: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.5 9.5L11 11l-1.5 3.5L13 13z" />
    </g>
  ),
  home: <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" />,
  user: (
    <g>
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5.3 19.6a6.9 6.9 0 0113.4 0" />
    </g>
  ),
  sourced: (
    <g>
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
      <path d="M9 11.5l2 2 4-4" />
    </g>
  ),
  link: (
    <g>
      <path d="M9 14a3.5 3.5 0 010-5l2-2a3.5 3.5 0 015 5l-1 1" />
      <path d="M15 10a3.5 3.5 0 010 5l-2 2a3.5 3.5 0 01-5-5l1-1" />
    </g>
  ),
  missing: <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  external: (
    <g>
      <path d="M14 5h5v5" />
      <path d="M19 5l-8 8" />
      <path d="M18 13v5a1 1 0 01-1 1H6a1 1 0 01-1-1V7a1 1 0 011-1h5" />
    </g>
  ),
  leaf: <path d="M6 18C6 10 12 5 19 5c0 8-5 13-13 13zM6 18c0-3 1.6-5.6 4-7.4" />,
  flask: (
    <g>
      <path d="M9 3h6M10 3v6l-5 8a2 2 0 002 3h10a2 2 0 002-3l-5-8V3" />
      <path d="M7.5 15h9" />
    </g>
  ),
  swap: (
    <g>
      <path d="M4 8h13M14 5l3 3-3 3" />
      <path d="M20 16H7M10 13l-3 3 3 3" />
    </g>
  ),
  allergen: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v5" />
      <circle cx="12" cy="16" r="0.4" fill="currentColor" />
    </g>
  ),
  spark: <path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z" />,
  play: <path d="M7 5l12 7-12 7z" />,
  sound: (
    <g>
      <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z" />
      <path d="M16 9a4 4 0 010 6" />
      <path d="M18.5 6.5a7 7 0 010 11" />
    </g>
  ),
  monitor: (
    <g>
      <rect x="2.5" y="3.5" width="19" height="13" rx="2" />
      <path d="M7 13.5V11M12 13.5V9M17 13.5V6.5" />
      <path d="M12 16.5V20M8.5 20H15.5" />
    </g>
  ),
  pot: (
    <g>
      <path d="M4.5 10H19.5V14.5A3 3 0 0 1 16.5 17.5H7.5A3 3 0 0 1 4.5 14.5Z" />
      <path d="M3 10H21" />
      <path d="M12 10V8" />
      <path d="M10.3 7.7H13.7" />
      <path d="M4.5 12.2H2.7M19.5 12.2H21.3" />
    </g>
  ),
  // Handlekurv – kurvtralle med hjul (linje-ikon for handlelista).
  cart: (
    <g>
      <path d="M3 4h2l2.4 11.5a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.2L20.7 8H6" />
      <circle cx="9.5" cy="19.5" r="1.2" />
      <circle cx="17.5" cy="19.5" r="1.2" />
    </g>
  ),
  // Femtakket stjerne (linje) – brukervurderinger.
  star: (
    <path d="M12 2l2.95 5.98 6.6.96-4.78 4.66 1.13 6.57L12 17.77l-5.9 3.1 1.13-6.57L2.45 8.94l6.6-.96z" />
  ),
  // Forbudt-symbol: sirkel med diagonal strek – allergener/ingredienser å unngå.
  ban: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6l12 12" />
    </g>
  ),
  // Spørsmålstegn i en sirkel – hjelp/forklaring (hover-tooltip).
  help: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.2a2.4 2.4 0 014.7.6c0 1.6-2.3 2-2.3 3.6" />
      <circle cx="12" cy="16.6" r="0.4" fill="currentColor" />
    </g>
  ),
  // Kamera – bilder (admin-bildemodulen). Kamerahus med utstikkende søker og linse.
  camera: (
    <g>
      <path d="M3.5 8.5a2 2 0 012-2h2.2l1.4-2h5.8l1.4 2h2.2a2 2 0 012 2v8a2 2 0 01-2 2h-13a2 2 0 01-2-2z" />
      <circle cx="12" cy="12.3" r="3.2" />
    </g>
  ),
  // Pil rundt – begynn på nytt.
  restart: (
    <g>
      <path d="M4.6 12a7.4 7.4 0 0112.7-5.1" />
      <path d="M17.6 4v3.4h-3.4" />
      <path d="M19.4 12a7.4 7.4 0 01-12.7 5.1" />
      <path d="M6.4 20v-3.4h3.4" />
    </g>
  ),
  // Kokkekniv på skrå.
  knife: (
    <g>
      <path d="M20.5 3.5L9.6 14.4l2.6 2.6C16.8 13.6 20.2 9 20.5 3.5z" />
      <path d="M9.6 14.4l-5.4 5.4a1.2 1.2 0 001.7 1.7l5.4-5.4" />
    </g>
  ),
  // Sleiv og stekespade side om side.
  utensils: (
    <g>
      <ellipse cx="7" cy="6.8" rx="2.9" ry="3.8" />
      <path d="M7 10.6V21" />
      <path d="M14 3h6v6.2a1.4 1.4 0 01-1.4 1.4h-3.2A1.4 1.4 0 0114 9.2z" />
      <path d="M16 5.6v2.4M18 5.6v2.4M17 10.6V21" />
    </g>
  ),
  // Målebeger med tut, hank og målestreker.
  measuringJug: (
    <g>
      <path d="M3.5 4H17v14.5a1.5 1.5 0 01-1.5 1.5h-8A1.5 1.5 0 016 18.5V7.5z" />
      <path d="M17 7.5h1.5a2 2 0 012 2v4a2 2 0 01-2 2H17" />
      <path d="M13.5 8.5H17M14.8 12H17M13.5 15.5H17" />
    </g>
  ),
  // Bakebolle på fot.
  bowl: (
    <g>
      <path d="M2.5 8.5h19" />
      <path d="M4 8.5c0 5 3 9 8 9s8-4 8-9" />
      <path d="M8.5 20.5h7M9.5 17.2l-1 3.3M14.5 17.2l1 3.3" />
    </g>
  ),
  // Kakeform med riflet kant.
  bakingTin: (
    <g>
      <path d="M2.5 7.5h19" />
      <path d="M4 7.5l2 9.8a1.5 1.5 0 001.5 1.2h9a1.5 1.5 0 001.5-1.2l2-9.8" />
      <path d="M8.3 11l.7 4.5M12 11v4.5M15.7 11l-.7 4.5" />
    </g>
  ),
  // Hurtigmikser: kanne på motorfot med bryter.
  blender: (
    <g>
      <path d="M10 2.8h4M7 5h10l-1.4 9H8.4z" />
      <path d="M8.4 14L7 21h10l-1.4-7" />
      <circle cx="12" cy="17.6" r="0.9" />
    </g>
  ),
  // Tre prikker i en sirkel – annet.
  more: (
    <g>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="8.2" cy="12" r="0.5" fill="currentColor" />
      <circle cx="12" cy="12" r="0.5" fill="currentColor" />
      <circle cx="15.8" cy="12" r="0.5" fill="currentColor" />
    </g>
  ),
  // Tannhjul – admin/innstillinger. Åtte tenner (flate topper) rundt et nav med senterhull.
  gear: (
    <g>
      <path d="M9.93 5.63L10.39 2.84L13.61 2.84L14.07 5.63L15.04 6.03L17.33 4.38L19.62 6.67L17.97 8.96L18.37 9.93L21.16 10.39L21.16 13.61L18.37 14.07L17.97 15.04L19.62 17.33L17.33 19.62L15.04 17.97L14.07 18.37L13.61 21.16L10.39 21.16L9.93 18.37L8.96 17.97L6.67 19.62L4.38 17.33L6.03 15.04L5.63 14.07L2.84 13.61L2.84 10.39L5.63 9.93L6.03 8.96L4.38 6.67L6.67 4.38L8.96 6.03Z" />
      <circle cx="12" cy="12" r="3" />
    </g>
  ),
};

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.7,
  style,
  className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      className={className}
      aria-hidden="true"
    >
      {PATHS[name] ?? PATHS.info}
    </svg>
  );
}

/* ── Brandmerke (parametrisk EM-monogram). Arver farge fra konteksten. ───────── */
function UModule() {
  // Bygges fra den delte parametriske geometrien (standardtykkelse) – samme kilde som
  // den animerte lasteindikatoren, slik at formen defineres ett sted.
  const { paths, rects, circles } = buildUModule({ thickness: BRAND_MARK_DEFAULTS.thickness });
  return (
    <g>
      {paths.map((d, i) => (
        <path key={`p${i}`} d={d} fillRule="evenodd" />
      ))}
      {rects.map((r, i) => (
        <rect key={`r${i}`} x={r.x} y={r.y} width={r.width} height={r.height} />
      ))}
      {circles.map((c, i) => (
        <circle key={`c${i}`} cx={c.cx} cy={c.cy} r={c.r} />
      ))}
    </g>
  );
}

/* Tett beholder rundt symbolet (jf. design/logo.html); bredde:høyde ≈ 1,54:1. */
const BRAND_MARK_VIEWBOX = "-47.97 -132.07 732.33 476.27";
const BRAND_MARK_RATIO = 732.33 / 476.27;

export function BrandMark({
  size = 22,
  style,
  className,
}: {
  /** Merkets bredde i piksler; høyden følger av merkets faste proporsjon. */
  size?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={Number((size / BRAND_MARK_RATIO).toFixed(2))}
      viewBox={BRAND_MARK_VIEWBOX}
      fill="currentColor"
      style={style}
      className={className}
      aria-hidden="true"
    >
      <g transform="rotate(-45)">
        <UModule />
        <g transform={uModuleMirror({ thickness: BRAND_MARK_DEFAULTS.thickness })}>
          <UModule />
        </g>
      </g>
    </svg>
  );
}
