import { type ChannelConfig, createScalarMotion, makeGaussian } from "./organic-noise";

/* Ballongens bevegelse på «startsiden»: en figur som svever rundt i rolige, brownske bevegelser,
 * spretter tilbake mot vinduets ytterkanter, og puster sakte i størrelse fra veldig liten til
 * veldig stor – som en ballong i vektløs tilstand med tilfeldige vindpust fra tilfeldige retninger. */

export type BalloonState = { x: number; y: number; scale: number; rotation: number };

/** Musepekerens posisjon i samme (viewport-)koordinater som ballongens x/y. `null` = ingen peker. */
export type MousePos = { x: number; y: number };

// Størrelsen: en sakte, vid oscillator sentrert på 1.0 (veldig liten ↔ veldig stor).
const SCALE_CONFIG: ChannelConfig = { center: 1, std: 0.7, period: 6.5, damping: 0.8, min: 0.22, max: 2.9 };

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
// langs vektoren fra peker → senter, raskere jo nærmere pekeren er – så den aldri lar seg «gripe».
const FLEE_MARGIN = 90; // «personlig sone» utenfor den synlige radiusen (px)
const FLEE_SPEED = 950; // fluktfart (px/s)
const CORNER_MARGIN = 40; // anti-hjørne: når flukten ville presset ballongen inn i en vegg den alt er nær
const DRIFT_MAX = 160; // maks rolig driftsfart (px/s); kapper fluktens restfart så den ikke glir langt

/** Resultat av flukt-beregningen: `fleeing: false` betyr at pekeren er utenfor sonen (uendret fart). */
export type FleeResult = { fleeing: boolean; vx: number; vy: number };

/**
 * Beregner ballongens fart når den rømmer fra pekeren (ren funksjon – enkel å teste).
 *
 *  - Utenfor sonen (eller ingen peker): `fleeing: false`.
 *  - Ellers: fart `FLEE_SPEED` langs vektoren peker → ballongsenter (bort fra pekeren), raskere jo
 *    nærmere pekeren er.
 *  - Anti-hjørne: ville den retningen presset ballongen videre inn i en vegg den alt er nær, fyker den
 *    i stedet mot skjermsenteret (forbi pekeren), så den ikke kan trenges inn i et hjørne.
 */
export function computeFlee(
  x: number,
  y: number,
  radius: number,
  width: number,
  height: number,
  mouse: MousePos | null,
): FleeResult {
  if (!mouse) return { fleeing: false, vx: 0, vy: 0 };
  const dx = x - mouse.x;
  const dy = y - mouse.y;
  const dist = Math.hypot(dx, dy);
  const fleeRadius = radius + FLEE_MARGIN;
  if (dist >= fleeRadius) return { fleeing: false, vx: 0, vy: 0 };

  // Retning: bort fra pekeren. Ligger pekeren oppå senteret, fyk mot skjermsenteret (eller en fast
  // retning hvis ballongen alt ER i senter).
  let fx: number;
  let fy: number;
  if (dist > 1e-3) {
    fx = dx / dist;
    fy = dy / dist;
  } else {
    const cx = width / 2 - x;
    const cy = height / 2 - y;
    const cd = Math.hypot(cx, cy);
    fx = cd > 1e-3 ? cx / cd : 1;
    fy = cd > 1e-3 ? cy / cd : 0;
  }

  // Anti-hjørne: ville flukten presset ballongen videre inn i en vegg den alt er nær, fyk mot midten.
  const wall = radius + CORNER_MARGIN;
  const intoWall =
    (x < wall && fx < 0) ||
    (x > width - wall && fx > 0) ||
    (y < wall && fy < 0) ||
    (y > height - wall && fy > 0);
  if (intoWall) {
    const cx = width / 2 - x;
    const cy = height / 2 - y;
    const cd = Math.hypot(cx, cy) || 1;
    fx = cx / cd;
    fy = cy / cd;
  }

  const closeness = (fleeRadius - dist) / fleeRadius; // 0..1
  const speed = FLEE_SPEED * (0.7 + 0.5 * closeness);
  return { fleeing: true, vx: fx * speed, vy: fy * speed };
}

/** Sprett én akse mot kantene; trekk mykt mot midten hvis ballongen er større enn vinduet (smal skjerm). */
function bounce(pos: number, vel: number, extent: number, radius: number): { pos: number; vel: number } {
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

    // Flukt fra pekeren overstyrer driften mens den er innenfor sonen.
    const flee = computeFlee(x, y, radius, width, height, mouse);
    if (flee.fleeing) {
      vx = flee.vx;
      vy = flee.vy;
    } else {
      // Tilfeldige vindkast + lett demping på hastigheten.
      vx += gaussian() * WIND * Math.sqrt(step);
      vy += gaussian() * WIND * Math.sqrt(step);
      const decay = Math.exp(-DAMPING * step);
      vx *= decay;
      vy *= decay;
      // Kapp restfarten etter en flukt raskt ned til rolig drift, så ballongen ikke glir langt.
      const drift = Math.hypot(vx, vy);
      if (drift > DRIFT_MAX) {
        const k = DRIFT_MAX / drift;
        vx *= k;
        vy *= k;
      }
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
