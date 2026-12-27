import type { CSSProperties } from "react";
import { BRAND_MARK_DEFAULTS, buildUModule, uModuleMirror } from "./brand-geometry";
import drawings from "./icons/drawings.generated.json";
import sprite from "./icons/icons.svg";

/* Etisk mats egne ikoner. Tegningene og formspråket ligger i design/ikonverksted/. */

export type IconName = keyof typeof drawings;

/** Under dette tegnes ikonet i én farge, som teksten det står ved. */
const MIN_COLOR_SIZE = 15;
/** Under dette brukes den forenklede tegningen, for ikonene som har en. */
const MIN_REGULAR_SIZE = 20;

/** Id-en til tegningen i ikonfila som passer til størrelsen og bruken. */
export function iconDrawing(name: IconName, size: number, tone: "color" | "mono" | "tile") {
  if (tone === "tile") return `${name}-tile`;
  const { simplified, inkOnly } = drawings[name];
  if (!inkOnly && (tone === "mono" || size < MIN_COLOR_SIZE)) return `${name}-mono`;
  return simplified && size < MIN_REGULAR_SIZE ? `${name}-small` : name;
}

interface IconProps {
  name: IconName;
  size?: number;
  /** Tegn i tekstfargen i stedet for ikonets egne farger, for ikoner på fargede knapper. */
  mono?: boolean;
  style?: CSSProperties;
  className?: string;
}

/** Dekorativt ikon: teksten ved siden av, eller navnet på knappen, bærer meningen. */
export function Icon({ name, size = 18, mono = false, style, className }: IconProps) {
  return (
    <Drawing
      id={iconDrawing(name, size, mono ? "mono" : "color")}
      size={size}
      style={style}
      className={className}
    />
  );
}

/** Ikonet på en farget skårrute, i farger på et ark papir i sin egen form. */
export function TileIcon({
  name,
  size,
}: {
  name: "health" | "environment" | "welfare" | "ethics" | "price";
  size: number;
}) {
  return <Drawing id={iconDrawing(name, size, "tile")} size={size} />;
}

function Drawing({
  id,
  size,
  style,
  className,
}: {
  id: string;
  size: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={style}
      className={className}
      aria-hidden="true"
    >
      <use href={`${sprite.src}#${id}`} />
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
