import type { CSSProperties, ReactNode } from "react";
import { BRAND_MARK_DEFAULTS, Icon } from "@etisk-mat/ui";
import type { ScoreDimension } from "@etisk-mat/domain";
import type { SurfaceDesign } from "../settings";
import type { Design } from "./design";
import { BAND_STARTS, BANDS, type Reading } from "./reading";
import styles from "./viz.module.css";

/* Grafikken i hver retning. Alt tegnes av det avrundede tallet, og lengden er alltid proporsjonal med det: 0 er tomt og
 * 100 er fullt. Manglende skår har stiplet omriss og ingen fylling, så den aldri kan leses som 0. */

const TRACKS: Record<SurfaceDesign["track"], (soft: string) => string> = {
  sand: () => "var(--em-surface-sunken)",
  line: () => "var(--em-line-strong)",
  soft: (soft) => soft,
  outline: () => "transparent",
  none: () => "transparent",
};
const MUTED = "var(--em-ink-2)";
const MISSING = "var(--em-line-strong)";

interface GraphicProps {
  reading: Reading;
  design: Design;
}

/** Fargene grafikken får av «Hva som har skårfarge» og «Den tomme delen». */
function paint({ reading, design: { look } }: GraphicProps) {
  const colored = look.tint === "graphic" || look.tint === "both" || look.tint === "field";
  return {
    fill: colored ? reading.colors.solid : MUTED,
    track: TRACKS[look.track](reading.colors.soft),
    outlined: look.track === "outline",
  };
}

const isTextured = ({ reading, design }: GraphicProps) =>
  design.quality.style === "texture" && reading.flagged;
const hatch = (color: string) =>
  `repeating-linear-gradient(135deg, ${color} 0 2px, color-mix(in srgb, ${color} 22%, var(--em-surface)) 2px 5px)`;

const TICKS: Record<SurfaceDesign["ticks"], readonly number[]> = {
  none: [],
  ends: [0, 100],
  bands: BAND_STARTS,
  tens: Array.from({ length: 11 }, (_, index) => index * 10),
};
export function ScaleTicks({ look }: { look: SurfaceDesign }) {
  const ticks = TICKS[look.ticks];
  return ticks.length > 0 ? (
    <span className={styles.ticks}>
      {ticks.map((at) => (
        <i key={at} style={{ left: `${at}%` }} />
      ))}
    </span>
  ) : null;
}
export function ScaleText({ look, current }: { look: SurfaceDesign; current?: string }) {
  if (look.tickText === "none") return null;
  return (
    <span className={styles.ticktext} data-kind={look.tickText}>
      {look.tickText === "numbers"
        ? [0, ...BAND_STARTS, 100].map((at) => (
            <i key={at} style={{ left: `${at}%` }}>
              {at}
            </i>
          ))
        : BANDS.map(({ from, to, label }) => (
            <i
              key={from}
              data-current={label === current || undefined}
              style={{ left: `${(from + to) / 2}%` }}
            >
              {label}
            </i>
          ))}
    </span>
  );
}

/** Merkene og ordene under skalaen, i samme bredde som skalaen selv. */
function WithScale({
  reading,
  design: { look },
  children,
  inset,
}: GraphicProps & { children: ReactNode; inset?: string }) {
  return (
    <span className={styles.scaled} style={inset ? { marginLeft: inset } : undefined}>
      {children}
      <ScaleTicks look={look} />
      <ScaleText
        look={look}
        current={reading.state.kind === "scored" ? reading.state.bandLabel : undefined}
      />
    </span>
  );
}

function Bar(props: GraphicProps) {
  const { reading, design } = props;
  const { look } = design;
  const { fill, track, outlined } = paint(props);
  const missing = reading.value === null;
  return (
    <WithScale {...props}>
      <span
        className={styles.bar}
        data-missing={missing || undefined}
        data-outlined={outlined || undefined}
        style={{
          height: look.thickness,
          borderRadius: (look.thickness / 2) * (look.radius / 100),
          background: missing ? undefined : track,
        }}
      >
        {missing ? null : (
          <span
            className={styles.fill}
            style={{
              width: `${reading.value}%`,
              background: isTextured(props) ? hatch(fill) : fill,
            }}
          />
        )}
      </span>
    </WithScale>
  );
}

/* ── Monogram ─────────────────────────────────────────────────────────────────
   Logoens parallelle streker med runde ender. Hver strek er like mye av skalaen, og den siste fylles bare så langt som
   tallet rekker. Slik er grafikken trinnløs selv om den består av streker. */

function Strokes(props: GraphicProps) {
  const { reading, design } = props;
  const { look } = design;
  const { fill, track, outlined } = paint(props);
  const { segments, thickness, gap, height } = look;
  const angle = (look.slant * Math.PI) / 180;
  const rise = Math.max(0.01, height - thickness);
  const lean = rise * Math.tan(angle);
  const pitch = (thickness + gap) / Math.cos(angle);
  const width = lean + (segments - 1) * pitch + thickness;
  const missing = reading.value === null;
  const filled = ((reading.value ?? 0) / 100) * segments;
  const textured = isTextured(props);
  const lines = Array.from({ length: segments }, (_, index) => {
    const x = thickness / 2 + index * pitch;
    const share = Math.min(1, Math.max(0, filled - index));
    const line = (to: number) => ({
      x1: x,
      y1: height - thickness / 2,
      x2: x + lean * to,
      y2: height - thickness / 2 - rise * to,
    });
    return { index, share, full: line(1), part: line(share) };
  });
  return (
    <span className={styles.natural} style={{ width, maxWidth: "100%" }}>
      <WithScale {...props}>
        <svg viewBox={`0 0 ${width} ${height}`} className={styles.svg} strokeLinecap="round">
          {lines.map(({ index, share, full, part }) => (
            <g key={index} strokeWidth={thickness}>
              {missing ? (
                <line {...full} stroke={MISSING} strokeWidth={1} strokeDasharray="0.5 2.5" />
              ) : outlined ? (
                <>
                  <line {...full} stroke={MISSING} />
                  <line {...full} stroke="var(--em-surface)" strokeWidth={thickness - 1.6} />
                </>
              ) : (
                <line {...full} stroke={track} />
              )}
              {share > 0 ? <line {...part} stroke={fill} /> : null}
              {share > 0 && textured ? (
                <line {...part} stroke="var(--em-surface)" strokeWidth={thickness * 0.4} />
              ) : null}
            </g>
          ))}
        </svg>
      </WithScale>
    </span>
  );
}

/** Tre linjer og to svinger med logoens mål, lagt på skrå som i logoen. Fylles fra venstre. */
const LOGO = BRAND_MARK_DEFAULTS;
const RIBBON = (() => {
  const step = LOGO.turnDiameter - LOGO.thickness;
  const length = LOGO.lineLength;
  const r = step / 2;
  const lines = 5;
  let d = `M 0 0`;
  for (let line = 0; line < lines; line++) {
    const toRight = line % 2 === 0;
    d += ` H ${toRight ? length : 0}`;
    if (line < lines - 1) d += ` a ${r} ${r} 0 0 ${toRight ? 1 : 0} 0 ${step}`;
  }
  // Ramma rundt tegningen etter rotasjonen, med plass til de runde endene.
  const reach = LOGO.turnDiameter / 2;
  const corners = [
    [-reach, -LOGO.thickness / 2],
    [length + reach, -LOGO.thickness / 2],
    [-reach, step * (lines - 1) + LOGO.thickness / 2],
    [length + reach, step * (lines - 1) + LOGO.thickness / 2],
  ].map(([x, y]) => [(x! + y!) * Math.SQRT1_2, (y! - x!) * Math.SQRT1_2] as const);
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { d, x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
})();
const RIBBON_SCALE = 2.4;

function Ribbon(props: GraphicProps) {
  const { reading, design } = props;
  const { fill, track, outlined } = paint(props);
  const missing = reading.value === null;
  const height = design.look.height * RIBBON_SCALE;
  const common = {
    d: RIBBON.d,
    fill: "none",
    strokeWidth: LOGO.thickness,
    pathLength: 100,
    strokeLinecap: "round" as const,
  };
  return (
    <svg
      viewBox={`${RIBBON.x} ${RIBBON.y} ${RIBBON.width} ${RIBBON.height}`}
      style={{ height, width: (height * RIBBON.width) / RIBBON.height, flexShrink: 0 }}
    >
      <g transform="rotate(-45)">
        <path
          {...common}
          stroke={missing || outlined ? MISSING : track}
          {...(missing ? { strokeWidth: LOGO.thickness * 0.2, strokeDasharray: "0.2 2.4" } : {})}
        />
        {outlined && !missing ? (
          <path {...common} stroke="var(--em-surface)" strokeWidth={LOGO.thickness * 0.55} />
        ) : null}
        {reading.value ? (
          <path {...common} stroke={fill} strokeDasharray={`${reading.value} 200`} />
        ) : null}
        {reading.value && isTextured(props) ? (
          <path
            {...common}
            stroke="var(--em-surface)"
            strokeWidth={LOGO.thickness * 0.4}
            strokeDasharray={`${reading.value} 200`}
          />
        ) : null}
      </g>
    </svg>
  );
}

/* ── Måleskala ────────────────────────────────────────────────────────────── */

function Scale(props: GraphicProps & { number?: ReactNode }) {
  const { reading, design, number } = props;
  const { look } = design;
  const { fill, track, outlined } = paint(props);
  const { value } = reading;
  const missing = value === null;
  const hollow = isTextured(props);
  return (
    <span
      className={styles.scale}
      style={{
        paddingInline: look.markerSize / 2,
        paddingTop: number ? look.numberSize * 1.25 : 0,
      }}
    >
      <WithScale {...props}>
        <span
          className={styles.scaleBody}
          style={
            {
              height: Math.max(look.markerSize, look.height),
              "--tick": `${look.height}px`,
            } as CSSProperties
          }
        >
          <span
            className={styles.baseline}
            data-missing={missing || undefined}
            style={{
              height: look.thickness,
              background: missing ? undefined : outlined ? MISSING : track,
            }}
          />
          {look.trail === "yes" && value ? (
            <span
              className={styles.baseline}
              style={{
                width: `${value}%`,
                height: look.thickness * 2,
                background: hollow ? hatch(fill) : fill,
              }}
            />
          ) : null}
          {value === null ? null : (
            <span className={styles.marker} style={{ left: `${value}%` }}>
              <Marker shape={look.marker} size={look.markerSize} color={fill} hollow={hollow} />
              {number ? (
                <span
                  className={styles.atmarker}
                  data-edge={value > 88 ? "end" : value < 8 ? "start" : undefined}
                >
                  {number}
                </span>
              ) : null}
            </span>
          )}
        </span>
      </WithScale>
    </span>
  );
}

export function Marker({
  shape,
  size,
  color,
  hollow,
}: {
  shape: SurfaceDesign["marker"];
  size: number;
  color: string;
  hollow?: boolean;
}) {
  const look = {
    fill: hollow ? "var(--em-surface)" : color,
    stroke: hollow ? color : "var(--em-surface)",
    strokeWidth: hollow ? 2 : 1,
  };
  const half = size / 2;
  const needle = Math.max(4.5, size * 0.3);
  return (
    <svg width={size} height={size} overflow="visible">
      {shape === "needle" ? (
        <rect x={half - needle / 2} width={needle} height={size} rx={needle / 2} {...look} />
      ) : shape === "dot" ? (
        <circle cx={half} cy={half} r={half * 0.8} {...look} />
      ) : shape === "diamond" ? (
        <path
          d={`M ${half} 0 L ${size} ${half} L ${half} ${size} L 0 ${half} Z`}
          {...look}
          strokeLinejoin="round"
        />
      ) : (
        <path
          d={`M ${half} ${half} L ${size * 0.92} ${-size * 0.1} H ${size * 0.08} Z`}
          {...look}
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/* ── Termometer ───────────────────────────────────────────────────────────────
   Ikonet står i kula. Skalaen begynner der røret kommer ut av kula, så 0 er et tomt rør. */

function Thermo(props: GraphicProps) {
  const { reading, design } = props;
  const { look } = design;
  const { fill, track, outlined } = paint(props);
  const { value, dimension } = reading;
  const missing = value === null;
  const vertical = look.orient === "vertical" && design.surface !== "detail";
  const inside = look.icon !== "none" && look.iconPlace === "inside";
  const bulb = inside ? look.iconSize + Math.max(8, look.thickness * 0.7) : look.thickness * 1.9;
  const radius = (look.thickness / 2) * (look.radius / 100);
  const length = vertical ? look.height : undefined;
  const border = 1.5;
  return (
    <span
      className={styles.thermo}
      data-vertical={vertical || undefined}
      data-missing={missing || undefined}
      style={
        {
          "--bulb": `${bulb}px`,
          "--line": missing ? MISSING : outlined ? MUTED : fill,
          "--edge": `${border}px`,
        } as CSSProperties
      }
    >
      <span
        className={styles.bulb}
        style={{ background: missing ? "var(--em-surface)" : inside ? reading.colors.soft : fill }}
      >
        {inside ? (
          <Icon name={dimension} size={look.iconSize} mono={missing || look.icon === "mono"} />
        ) : null}
      </span>
      <WithScale {...props}>
        <span
          className={styles.tube}
          style={{
            [vertical ? "width" : "height"]: look.thickness,
            ...(length ? { height: length } : {}),
            background: missing ? "var(--em-surface)" : outlined ? "var(--em-surface)" : track,
            borderRadius: vertical ? `${radius}px ${radius}px 0 0` : `0 ${radius}px ${radius}px 0`,
          }}
        >
          {missing ? null : (
            <span
              className={styles.mercury}
              style={{
                [vertical ? "height" : "width"]: `${value}%`,
                background: isTextured(props) ? hatch(fill) : fill,
              }}
            />
          )}
        </span>
      </WithScale>
    </span>
  );
}

/* ── Ring ─────────────────────────────────────────────────────────────────── */

export function Ring(props: GraphicProps) {
  const { reading, design } = props;
  const { look } = design;
  const { fill, track, outlined } = paint(props);
  const { value, dimension } = reading;
  const missing = value === null;
  const inside = look.icon !== "none" && look.iconPlace === "inside";
  const size = (inside ? look.iconSize : look.numberSize * 1.6) + look.thickness * 2 + 8;
  const r = (size - look.thickness) / 2;
  const sweep = 360 - look.opening;
  const start = 90 + look.opening / 2;
  const common = {
    cx: size / 2,
    cy: size / 2,
    r,
    fill: "none",
    strokeWidth: look.thickness,
    pathLength: 360,
    strokeLinecap: "round" as const,
    transform: `rotate(${start} ${size / 2} ${size / 2})`,
  };
  const arc = ((value ?? 0) / 100) * sweep;
  return (
    <span className={styles.ring} style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle
          {...common}
          stroke={missing || outlined ? MISSING : track}
          strokeWidth={missing ? 1.5 : outlined ? 1.5 : look.thickness}
          strokeDasharray={missing ? "9 9" : `${sweep} 360`}
        />
        {arc > 0 ? <circle {...common} stroke={fill} strokeDasharray={`${arc} 720`} /> : null}
        {arc > 0 && isTextured(props) ? (
          <circle
            {...common}
            stroke="var(--em-surface)"
            strokeWidth={look.thickness * 0.4}
            strokeDasharray={`${arc} 720`}
          />
        ) : null}
      </svg>
      {inside ? (
        <Icon name={dimension} size={look.iconSize} mono={missing || look.icon === "mono"} />
      ) : null}
    </span>
  );
}

/* ── Typografisk ──────────────────────────────────────────────────────────── */

function Rule(props: GraphicProps) {
  const { reading, design } = props;
  const { look } = design;
  const { fill } = paint(props);
  const { value } = reading;
  if (look.rule === "none") return null;
  if (look.rule === "length") {
    return (
      <span
        className={styles.rule}
        data-missing={value === null || undefined}
        style={{ height: look.thickness }}
      >
        {value === null ? null : (
          <span
            style={{
              width: `${value}%`,
              height: look.thickness,
              background: isTextured(props) ? hatch(fill) : fill,
            }}
          />
        )}
      </span>
    );
  }
  const dot = look.rule === "dot";
  const size = dot ? look.thickness * 3.5 : look.thickness;
  return (
    <span
      className={styles.mark}
      data-missing={value === null || undefined}
      style={{
        width: dot ? size : undefined,
        height: size,
        borderRadius: size,
        ...(value === null
          ? {}
          : isTextured(props)
            ? { boxShadow: `inset 0 0 0 1.5px ${fill}` }
            : { background: fill }),
      }}
    />
  );
}

/** Grafikken i retningen som er valgt. */
export function Graphic({ number, ...props }: GraphicProps & { number?: ReactNode }) {
  const { look } = props.design;
  switch (look.form) {
    case "refined":
      return <Bar {...props} />;
    case "monogram":
      return look.mark === "ribbon" ? <Ribbon {...props} /> : <Strokes {...props} />;
    case "scale":
      return <Scale {...props} number={number} />;
    case "thermo":
      return <Thermo {...props} />;
    case "type":
      return <Rule {...props} />;
    case "ring":
      return <Ring {...props} />;
    default:
      return null;
  }
}

/* ── Én felles linje ──────────────────────────────────────────────────────── */

/** Legger hvert merke i den laveste raden der det ikke dekker et annet. */
export function lanes(values: readonly (number | null)[], width: number): number[] {
  const placed: { at: number; lane: number }[] = [];
  return values.map((at) => {
    if (at === null) return 0;
    let lane = 0;
    while (placed.some((other) => other.lane === lane && Math.abs(other.at - at) < width)) lane++;
    placed.push({ at, lane });
    return lane;
  });
}

export function CommonLine({ readings, design }: { readings: readonly Reading[]; design: Design }) {
  const { look } = design;
  const scored = readings.filter((reading) => reading.value !== null);
  const missing = readings.filter((reading) => reading.value === null);
  const row = look.iconSize + 6;
  const share = design.surface === "page" ? 7 : 11;
  const lane = lanes(
    scored.map(({ value }) => value),
    share,
  );
  const top = (Math.max(0, ...lane) + 1) * row;
  return (
    <span className={styles.line} style={{ paddingInline: look.iconSize / 2 + 2 }}>
      <span className={styles.lineBody} style={{ height: top + 10 }}>
        <span className={styles.lineAxis} style={{ height: look.thickness }} />
        <span className={styles.lineTicks}>
          <ScaleTicks look={look} />
        </span>
        {scored.map((reading, index) => {
          const { fill } = paint({ reading, design });
          const bottom = 8 + lane[index]! * row;
          return (
            <span
              key={reading.dimension}
              className={styles.pin}
              style={{ left: `${reading.value}%` }}
            >
              <i style={{ height: bottom, background: fill }} />
              <span
                style={{
                  bottom,
                  borderColor: fill,
                  borderStyle: reading.flagged ? "dotted" : "solid",
                }}
              >
                <Icon
                  name={reading.dimension}
                  size={look.iconSize - 6}
                  mono={look.icon === "mono"}
                />
              </span>
            </span>
          );
        })}
      </span>
      {missing.length > 0 ? (
        <span className={styles.lineMissing}>
          Ikke vurdert:{" "}
          {missing.map((reading) => (
            <Icon key={reading.dimension} name={reading.dimension} size={16} mono />
          ))}
        </span>
      ) : null}
    </span>
  );
}

export const isDimensionIconInside = ({ look }: Design) =>
  look.icon !== "none" &&
  look.iconPlace === "inside" &&
  (look.form === "thermo" || look.form === "ring");

export function DimensionIcon({
  dimension,
  design,
  muted,
}: {
  dimension: ScoreDimension;
  design: Design;
  muted: boolean;
}) {
  const { look } = design;
  if (look.icon === "none") return null;
  return <Icon name={dimension} size={look.iconSize} mono={muted || look.icon === "mono"} />;
}
