/* Organisk, flytende bevegelse for logoens parametre via myk gaussisk støy.
 *
 * Hver parameter – de tre formparametrene (linjetykkelse, rektangellengde, svingdiameter) og
 * den overordnede størrelsen (logo-appens «bredde») – styres av sin egen, uavhengige dempede
 * oscillator (et 2. ordens lineært system) drevet av gaussisk hvit støy:
 *
 *     ẍ = −k·x − c·ẋ + støy
 *
 * Egenskaper dette gir oss:
 *  - Gaussisk fordeling sentrert på standardverdien → standardverdiene er de mest sannsynlige.
 *  - Moderat, styrt varians (via `std`) → bevegelsene blir ikke ekstreme.
 *  - Jevn, flytende bevegelse: posisjonen er integralet av en myk hastighet, så svingningene blir
 *    aldri brå/hakkete – litt underdempet gir et mykt «bølgeskvulp». Ulik periode per parameter
 *    gjør at de tre driver uavhengig av hverandre.
 *  - Ny `Math.random`-strøm hver gang (ingen fast seed) → nye bevegelser ved hver visning.
 */

import { BRAND_MARK_DEFAULTS } from "@etisk-mat/ui";

export type LogoParams = {
  thickness: number;
  lineLength: number;
  turnDiameter: number;
  /** Overordnet størrelse (logo-appens «bredde») som en multiplikativ skala rundt 1.0. */
  widthScale: number;
};

export type ChannelConfig = {
  /** Standardverdien – sentrum i fordelingen og dermed mest sannsynlig. */
  center: number;
  /** Standardavvik for utslaget (moderat varians). */
  std: number;
  /** Karakteristisk svingeperiode i sekunder (setter tempoet). */
  period: number;
  /** Dempingsforhold (~0,7 = lett underdempet, mykt bølgende). */
  damping: number;
  /** Harde grenser som sikkerhetsnett mot degenerert geometri (binder svært sjelden). */
  min: number;
  max: number;
};

// Ulike perioder gjør at kanalene beveger seg uavhengig av hverandre.
export const CHANNELS: Record<keyof LogoParams, ChannelConfig> = {
  thickness: {
    center: BRAND_MARK_DEFAULTS.thickness,
    std: 13,
    period: 1.9,
    damping: 0.7,
    min: 12,
    max: 96,
  },
  lineLength: {
    center: BRAND_MARK_DEFAULTS.lineLength,
    std: 36,
    period: 2.3,
    damping: 0.7,
    min: 46,
    max: 266,
  },
  turnDiameter: {
    center: BRAND_MARK_DEFAULTS.turnDiameter,
    std: 32,
    period: 2.7,
    damping: 0.7,
    min: 110,
    max: 300,
  },
  // Overordnet størrelse: multiplikativ skala rundt 1.0 (logoen «puster» i størrelse).
  widthScale: { center: 1, std: 0.14, period: 2.1, damping: 0.7, min: 0.72, max: 1.3 },
};

// Demp store tidssprang (f.eks. når en bakgrunnsfane våkner) så integratoren forblir stabil.
const MAX_DT = 0.05;

/** Box-Muller: standard normalfordelt støy fra en uniform kilde. */
export function makeGaussian(random: () => number): () => number {
  return () => {
    let u = 0;
    let v = 0;
    while (u === 0) u = random();
    while (v === 0) v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

/**
 * Én parameter som en dempet, gaussisk-drevet oscillator. Posisjonen `x` (utslaget fra `center`)
 * er integralet av hastigheten `v`, så bevegelsen blir jevn. Støynivået velges slik at den
 * stasjonære fordelingen blir N(0, std²): Var(x) = forceStd² / (2·c·k).
 */
class OscillatorChannel {
  private x = 0;
  private v = 0;
  private readonly k: number;
  private readonly c: number;
  private readonly forceStd: number;

  constructor(
    private readonly cfg: ChannelConfig,
    private readonly gaussian: () => number,
  ) {
    const omega = (2 * Math.PI) / cfg.period;
    this.k = omega * omega;
    this.c = 2 * cfg.damping * omega;
    this.forceStd = cfg.std * Math.sqrt(2 * this.c * this.k);
  }

  step(dt: number): number {
    // Semi-implisitt Euler (oppdater hastighet før posisjon) – stabil for et oscillerende system.
    this.v +=
      (-this.k * this.x - this.c * this.v) * dt + this.forceStd * Math.sqrt(dt) * this.gaussian();
    this.x += this.v * dt;
    const value = this.cfg.center + this.x;
    return Math.min(this.cfg.max, Math.max(this.cfg.min, value));
  }
}

/**
 * Lager en stegfunksjon for den organiske bevegelsen. Hvert kall stegger de tre uavhengige
 * kanalene fram `dt` sekunder og returnerer parameterne. `random` er `Math.random` som standard
 * (ny bevegelse hver gang); tester kan injisere en deterministisk kilde.
 */
export function createOrganicMotion(
  random: () => number = Math.random,
): (dt: number) => LogoParams {
  const gaussian = makeGaussian(random);
  const thickness = new OscillatorChannel(CHANNELS.thickness, gaussian);
  const lineLength = new OscillatorChannel(CHANNELS.lineLength, gaussian);
  const turnDiameter = new OscillatorChannel(CHANNELS.turnDiameter, gaussian);
  const widthScale = new OscillatorChannel(CHANNELS.widthScale, gaussian);

  return (dt: number) => {
    const step = Math.min(MAX_DT, Math.max(0, dt));
    return {
      thickness: thickness.step(step),
      lineLength: lineLength.step(step),
      turnDiameter: turnDiameter.step(step),
      widthScale: widthScale.step(step),
    };
  };
}

/**
 * Én enkelt dempet, gaussisk-drevet skalar (samme oscillator-mekanisme som logoparameterne).
 * Brukes f.eks. til ballongens størrelse, som puster sakte fra veldig liten til veldig stor.
 */
export function createScalarMotion(
  config: ChannelConfig,
  random: () => number = Math.random,
): (dt: number) => number {
  const channel = new OscillatorChannel(config, makeGaussian(random));
  return (dt: number) => channel.step(Math.min(MAX_DT, Math.max(0, dt)));
}

// ── Sirkelens bevegelse ──────────────────────────────────────────────────────
// Sirkelen tegnes som en kubisk bézier-approksimasjon med fire ankerpunkter. Vi legger myk
// gaussisk støy (samme oscillator-mekanisme og relative variasjon som symbolet) på hvert ankers
// posisjon og på kontrollhåndtakenes lengde og rotasjon, så sirkelen også puster og flyter.

export type CircleAnchorNoise = {
  /** Forskyvning av ankeret, som brøkdel av radius. */
  dx: number;
  dy: number;
  /** Skala på kontrollhåndtakenes lengde (rundt 1.0). */
  lenScale: number;
  /** Rotasjon av kontrollhåndtakene, i radianer. */
  rot: number;
};

type PartialConfig = Omit<ChannelConfig, "period">;

const CIRCLE_OFFSET: PartialConfig = { center: 0, std: 0.09, damping: 0.7, min: -0.25, max: 0.25 };
const CIRCLE_LEN: PartialConfig = { center: 1, std: 0.14, damping: 0.7, min: 0.55, max: 1.45 };
const CIRCLE_ROT: PartialConfig = { center: 0, std: 0.14, damping: 0.7, min: -0.5, max: 0.5 };
const CIRCLE_PERIODS = { offset: 2.4, len: 2.2, rot: 2.6 };

/**
 * Lager en stegfunksjon for sirkelens fire ankre. Hvert anker har myk gaussisk støy på posisjon
 * (dx, dy) og på kontrollhåndtakenes lengde (lenScale) og rotasjon (rot). Litt ulik periode per
 * anker gjør at de ikke svinger i takt. Ny `Math.random`-strøm hver gang som standard.
 */
export function createCircleMotion(
  random: () => number = Math.random,
): (dt: number) => CircleAnchorNoise[] {
  const gaussian = makeGaussian(random);
  const anchors = Array.from({ length: 4 }, (_, i) => {
    const spread = 1 + 0.13 * i;
    return {
      dx: new OscillatorChannel(
        { ...CIRCLE_OFFSET, period: CIRCLE_PERIODS.offset * spread },
        gaussian,
      ),
      dy: new OscillatorChannel(
        { ...CIRCLE_OFFSET, period: CIRCLE_PERIODS.offset * spread * 1.08 },
        gaussian,
      ),
      lenScale: new OscillatorChannel(
        { ...CIRCLE_LEN, period: CIRCLE_PERIODS.len * spread },
        gaussian,
      ),
      rot: new OscillatorChannel({ ...CIRCLE_ROT, period: CIRCLE_PERIODS.rot * spread }, gaussian),
    };
  });
  return (dt: number) => {
    const step = Math.min(MAX_DT, Math.max(0, dt));
    return anchors.map((a) => ({
      dx: a.dx.step(step),
      dy: a.dy.step(step),
      lenScale: a.lenScale.step(step),
      rot: a.rot.step(step),
    }));
  };
}

// Kubisk bézier-approksimasjon av en sirkel: kontrollhåndtakets lengde = k · radius.
const BEZIER_CIRCLE_K = (4 / 3) * (Math.SQRT2 - 1); // ≈ 0,5523

/**
 * Bygger en lukket sirkel (i px) av fire kubiske bézier-segmenter, med støy på hvert ankers
 * posisjon og på kontrollhåndtakenes lengde og rotasjon – så sirkelen puster og flyter.
 */
export function buildCirclePath(
  cx: number,
  cy: number,
  r: number,
  noise: CircleAnchorNoise[],
): string {
  const round = (v: number) => v.toFixed(2);
  const anchors = noise.map((n, i) => {
    const theta = (i * Math.PI) / 2; // fire ankre: høyre, bunn, venstre, topp
    const ax = cx + r * Math.cos(theta) + n.dx * r;
    const ay = cy + r * Math.sin(theta) + n.dy * r;
    const tangent = theta + Math.PI / 2 + n.rot; // tangentretning + rotasjonsstøy
    const h = BEZIER_CIRCLE_K * r * n.lenScale;
    const hx = Math.cos(tangent) * h;
    const hy = Math.sin(tangent) * h;
    return { ax, ay, outX: ax + hx, outY: ay + hy, inX: ax - hx, inY: ay - hy };
  });

  const first = anchors[0];
  if (!first) return "";
  let d = `M ${round(first.ax)} ${round(first.ay)}`;
  for (let i = 0; i < anchors.length; i++) {
    const cur = anchors[i];
    const next = anchors[(i + 1) % anchors.length];
    if (!cur || !next) continue;
    d += ` C ${round(cur.outX)} ${round(cur.outY)} ${round(next.inX)} ${round(next.inY)} ${round(next.ax)} ${round(next.ay)}`;
  }
  return `${d} Z`;
}
