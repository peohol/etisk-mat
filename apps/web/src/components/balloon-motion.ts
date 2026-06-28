import { type ChannelConfig, createScalarMotion, makeGaussian } from "./organic-noise";

/* Ballongens bevegelse på «startsiden»: en figur som svever rundt i rolige, brownske bevegelser,
 * spretter tilbake mot vinduets ytterkanter, og puster sakte i størrelse fra veldig liten til
 * veldig stor – som en ballong i vektløs tilstand med tilfeldige vindpust fra tilfeldige retninger. */

export type BalloonState = { x: number; y: number; scale: number; rotation: number };

/** Musepekerens posisjon i samme (viewport-)koordinater som ballongens x/y. `null` = ingen peker. */
export type MousePos = { x: number; y: number };

// Størrelsen: en sakte, vid oscillator sentrert på 1.0 (veldig liten ↔ veldig stor). Maks er også
// med på å bestemme renderstørrelsen (figuren rendres i full størrelse) – holdes derfor moderat så
// det store, animerte laget ikke blir unødig tungt å rasterisere hver frame (ytelse).
const SCALE_CONFIG: ChannelConfig = {
  center: 1,
  std: 0.7,
  period: 6.5,
  damping: 0.8,
  min: 0.22,
  max: 2.2,
};

/**
 * Ballongens STØRSTE skala (fra `SCALE_CONFIG`). Brukes til å rendre figuren i full oppløsning og
 * bare skalere NED via CSS-transform, slik at den ikke blir uskarp/pikselert når den er stor (en
 * oppskalert, rasterisert kompositt-lag-tekstur blir uskarp; nedskalering er skarp).
 */
export const BALLOON_MAX_SCALE = SCALE_CONFIG.max;

const WIND = 70; // styrke på vindkastene (px/s per √s) → rolig drift
const DAMPING = 0.5; // hastighetsdemping (vektløs, men ikke evig akselererende)
const MAX_DT = 0.05;

// Fri rotasjon: vindkastene gir også et lite dreiemoment, så ballongen spinner rolig og fritt
// (ingen øvre grense – vinkelen akkumuleres uten tak). Lett demping gjør at den beholder spinnet
// som om den hadde dreieimpuls, men ikke akselererer i det uendelige. Logoen har 180°-symmetri,
// så selv en halv omdreining ser identisk ut – derfor holder en rolig fart.
const ROT_WIND = 50; // styrke på dreiemomentet (°/s per √s) → typisk ~70 °/s, med kraftige topper
const ROT_DAMPING = 0.25; // dempning av vinkelhastigheten (lavere enn driften → spinner friere)

// ── Flukt fra musepekeren ──────────────────────────────────────────────────────
// Kommer pekeren nærmere ballongens senter enn (synlig radius + FLEE_MARGIN), fyker ballongen vekk
// langs vektoren fra peker → senter. Flukten er en KRAFT (akselerasjon), ikke en hard fartssetting,
// så farten bygger seg opp og brytes ned mykt (treghet) – den fyker langt og bruker tid på å roe seg.
const FLEE_MARGIN = 120; // «personlig sone» utenfor den synlige radiusen (px)
const FLEE_ACCEL = 6000; // fluktakselerasjon (px/s²) ved full nærhet – litt kvikkere start
const FLEE_RAMP_FLOOR = 0.4; // minste andel av kraften ved sonekanten (mykere start, ikke 0)
const MAX_SPEED = 720; // øvre fartsgrense (px/s) – holder toppfarten nede
const CORNER_MARGIN = 48; // anti-hjørne: når flukten ville presset ballongen inn i en vegg den alt er nær
const ESCAPE_COMMIT = 0.45; // s: er den presset mot en vegg, forplikt flukten «gjennom» pekeren mot midten
// Retardasjon: den lette DAMPING-en gjelder hele driften, men fluktens RESTFART (farten over
// DRIFT_SPEED) dempes EKSTRA, så den roer seg raskt ned igjen uten å endre den rolige driften.
const DRIFT_SPEED = 130; // px/s: fart opp til hit regnes som rolig drift (kun lett demping)
const FLEE_EXTRA_DAMPING = 1.6; // ekstra demping (1/s) på farten OVER DRIFT_SPEED → kvikkere retardasjon

/**
 * Resultat av flukt-RETNINGSberegningen (ren). `fleeing: false` betyr at pekeren er utenfor sonen.
 * Selve kraften/tregheten påføres i bevegelsessløyfa; her bestemmes bare retning og nærhet.
 */
export type FleeResult = {
  fleeing: boolean;
  /** Enhetsretning for flukten (bort fra peker, eller mot midten ved hjørne). */
  dirX: number;
  dirY: number;
  /** Nærhet 0..1 (1 = pekeren oppå senteret) – skalerer kraften. */
  closeness: number;
  /** True når retningen ble omdirigert mot midten for å unngå å bli presset mot en vegg. */
  cornered: boolean;
};

const NO_FLEE: FleeResult = { fleeing: false, dirX: 0, dirY: 0, closeness: 0, cornered: false };

/**
 * Beregner flukt-RETNINGEN bort fra pekeren (ren funksjon – enkel å teste).
 *
 *  - Utenfor sonen (eller ingen peker): `fleeing: false`.
 *  - Ellers: enhetsretning bort fra pekeren (peker → ballongsenter), med `closeness` for kraften.
 *  - Anti-hjørne: ville den retningen presset ballongen videre inn i en vegg den alt er nær, pekes
 *    retningen i stedet mot skjermsenteret (forbi pekeren), og `cornered` settes – så den ikke kan
 *    trenges inn i et hjørne.
 */
export function computeFlee(
  x: number,
  y: number,
  radius: number,
  width: number,
  height: number,
  mouse: MousePos | null,
): FleeResult {
  if (!mouse) return NO_FLEE;
  const dx = x - mouse.x;
  const dy = y - mouse.y;
  const dist = Math.hypot(dx, dy);
  const fleeRadius = radius + FLEE_MARGIN;
  if (dist >= fleeRadius) return NO_FLEE;

  // Retning: bort fra pekeren. Ligger pekeren oppå senteret, pek mot skjermsenteret (eller en fast
  // retning hvis ballongen alt ER i senter).
  let dirX: number;
  let dirY: number;
  if (dist > 1e-3) {
    dirX = dx / dist;
    dirY = dy / dist;
  } else {
    const cx = width / 2 - x;
    const cy = height / 2 - y;
    const cd = Math.hypot(cx, cy);
    dirX = cd > 1e-3 ? cx / cd : 1;
    dirY = cd > 1e-3 ? cy / cd : 0;
  }

  // Anti-hjørne: ville flukten presset ballongen videre inn i en vegg den alt er nær, pek mot midten.
  const wall = radius + CORNER_MARGIN;
  const intoWall =
    (x < wall && dirX < 0) ||
    (x > width - wall && dirX > 0) ||
    (y < wall && dirY < 0) ||
    (y > height - wall && dirY > 0);
  let cornered = false;
  if (intoWall) {
    cornered = true;
    const cx = width / 2 - x;
    const cy = height / 2 - y;
    const cd = Math.hypot(cx, cy) || 1;
    dirX = cx / cd;
    dirY = cy / cd;
  }

  const closeness = (fleeRadius - dist) / fleeRadius; // 0..1
  return { fleeing: true, dirX, dirY, closeness, cornered };
}

/** Sprett én akse mot kantene; trekk mykt mot midten hvis ballongen er større enn vinduet (smal skjerm). */
function bounce(
  pos: number,
  vel: number,
  extent: number,
  radius: number,
): { pos: number; vel: number } {
  if (2 * radius >= extent) return { pos: pos + (extent / 2 - pos) * 0.08, vel: vel * 0.9 };
  if (pos < radius) return { pos: radius, vel: Math.abs(vel) };
  if (pos > extent - radius) return { pos: extent - radius, vel: -Math.abs(vel) };
  return { pos, vel };
}

export function createBalloonMotion(random: () => number = Math.random) {
  const gaussian = makeGaussian(random);
  const scaleStep = createScalarMotion(SCALE_CONFIG, random);
  let x = Number.NaN;
  let y = Number.NaN;
  let vx = 0;
  let vy = 0;
  let angle = 0; // akkumulert rotasjon i grader (uten øvre grense)
  let va = 0; // vinkelhastighet (°/s)
  let escapeTimer = 0; // s igjen av en forpliktet «mot midten»-flukt (anti-vibrering i hjørner)

  return (
    dt: number,
    width: number,
    height: number,
    baseRadius: number,
    mouse: MousePos | null = null,
  ): BalloonState => {
    const step = Math.min(MAX_DT, Math.max(0, dt));
    const scale = scaleStep(step);
    const radius = baseRadius * scale;

    if (Number.isNaN(x)) {
      // Start et tilfeldig sted med litt fart i en tilfeldig retning.
      x = width / 2 + (random() - 0.5) * width * 0.5;
      y = height / 2 + (random() - 0.5) * height * 0.5;
      vx = (random() - 0.5) * 80;
      vy = (random() - 0.5) * 80;
    }

    // Flukt fra pekeren som en KRAFT (akselerasjon) – farten bygger seg opp mykt (treghet), i stedet
    // for å settes brått. Retningen kommer fra computeFlee; kraften skaleres med nærheten (mykere ved
    // sonekanten via gulvet FLEE_RAMP_FLOOR).
    const flee = computeFlee(x, y, radius, width, height, mouse);
    escapeTimer = Math.max(0, escapeTimer - step);
    if (flee.fleeing && flee.cornered) escapeTimer = ESCAPE_COMMIT;
    if (flee.fleeing) {
      let dirX = flee.dirX;
      let dirY = flee.dirY;
      let ramp = FLEE_RAMP_FLOOR + (1 - FLEE_RAMP_FLOOR) * flee.closeness;
      // Anti-vibrering: er den nylig presset mot en vegg, forplikt flukten «gjennom» pekeren mot
      // midten en liten stund, i stedet for å sprette fram og tilbake mot veggen.
      if (escapeTimer > 0) {
        const cx = width / 2 - x;
        const cy = height / 2 - y;
        const cd = Math.hypot(cx, cy) || 1;
        dirX = cx / cd;
        dirY = cy / cd;
        ramp = Math.max(ramp, 0.7);
      }
      vx += dirX * FLEE_ACCEL * ramp * step;
      vy += dirY * FLEE_ACCEL * ramp * step;
    }

    // Tilfeldige vindkast + lett demping. Denne lette dempingen gjelder HELE driften (uendret rolig
    // drift); selve fluktens restfart dempes ekstra rett under.
    vx += gaussian() * WIND * Math.sqrt(step);
    vy += gaussian() * WIND * Math.sqrt(step);
    const decay = Math.exp(-DAMPING * step);
    vx *= decay;
    vy *= decay;
    // Ekstra demping på fluktens RESTFART (farten over DRIFT_SPEED), så den roer seg raskt ned igjen –
    // uten å røre den rolige driften under terskelen.
    let speed = Math.hypot(vx, vy);
    if (speed > DRIFT_SPEED) {
      const reducedExcess = (speed - DRIFT_SPEED) * Math.exp(-FLEE_EXTRA_DAMPING * step);
      const k = (DRIFT_SPEED + reducedExcess) / speed;
      vx *= k;
      vy *= k;
      speed = DRIFT_SPEED + reducedExcess;
    }
    // Øvre fartsgrense, så vedvarende jaging ikke gir runaway-fart.
    if (speed > MAX_SPEED) {
      const k = MAX_SPEED / speed;
      vx *= k;
      vy *= k;
    }

    // Tilfeldig dreiemoment + lett demping → rolig, fritt spinn. Vinkelen akkumuleres uten tak.
    va += gaussian() * ROT_WIND * Math.sqrt(step);
    va *= Math.exp(-ROT_DAMPING * step);
    angle += va * step;

    // Integrer posisjonen og sprett mot kantene.
    x += vx * step;
    y += vy * step;
    const bx = bounce(x, vx, width, radius);
    const by = bounce(y, vy, height, radius);
    x = bx.pos;
    vx = bx.vel;
    y = by.pos;
    vy = by.vel;

    return { x, y, scale, rotation: angle };
  };
}
