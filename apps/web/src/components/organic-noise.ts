/* Organisk, flytende bevegelse for logoens tre parametre via myk gaussisk støy.
 *
 * Hver parameter (linjetykkelse, rektangellengde, svingdiameter) styres av sin egen, uavhengige
 * dempede oscillator (et 2. ordens lineært system) drevet av gaussisk hvit støy:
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

export type LogoParams = { thickness: number; lineLength: number; turnDiameter: number };

type ChannelConfig = {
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

// Ulike perioder gjør at de tre kanalene beveger seg uavhengig av hverandre.
export const CHANNELS: Record<keyof LogoParams, ChannelConfig> = {
  thickness: { center: BRAND_MARK_DEFAULTS.thickness, std: 10, period: 2.6, damping: 0.7, min: 16, max: 92 },
  lineLength: { center: BRAND_MARK_DEFAULTS.lineLength, std: 28, period: 3.2, damping: 0.7, min: 60, max: 250 },
  turnDiameter: { center: BRAND_MARK_DEFAULTS.turnDiameter, std: 24, period: 3.8, damping: 0.7, min: 120, max: 285 },
};

// Demp store tidssprang (f.eks. når en bakgrunnsfane våkner) så integratoren forblir stabil.
const MAX_DT = 0.05;

/** Box-Muller: standard normalfordelt støy fra en uniform kilde. */
function makeGaussian(random: () => number): () => number {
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
    this.v += (-this.k * this.x - this.c * this.v) * dt + this.forceStd * Math.sqrt(dt) * this.gaussian();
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
export function createOrganicMotion(random: () => number = Math.random): (dt: number) => LogoParams {
  const gaussian = makeGaussian(random);
  const thickness = new OscillatorChannel(CHANNELS.thickness, gaussian);
  const lineLength = new OscillatorChannel(CHANNELS.lineLength, gaussian);
  const turnDiameter = new OscillatorChannel(CHANNELS.turnDiameter, gaussian);

  return (dt: number) => {
    const step = Math.min(MAX_DT, Math.max(0, dt));
    return {
      thickness: thickness.step(step),
      lineLength: lineLength.step(step),
      turnDiameter: turnDiameter.step(step),
    };
  };
}
