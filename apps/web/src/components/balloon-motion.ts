import { type ChannelConfig, createScalarMotion, makeGaussian } from "./organic-noise";

/* Ballongens bevegelse på «startsiden»: en figur som svever rundt i rolige, brownske bevegelser,
 * spretter tilbake mot vinduets ytterkanter, og puster sakte i størrelse fra veldig liten til
 * veldig stor – som en ballong i vektløs tilstand med tilfeldige vindpust fra tilfeldige retninger. */

export type BalloonState = { x: number; y: number; scale: number; rotation: number };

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

  return (dt: number, width: number, height: number, baseRadius: number): BalloonState => {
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

    // Tilfeldige vindkast + lett demping på hastigheten.
    vx += gaussian() * WIND * Math.sqrt(step);
    vy += gaussian() * WIND * Math.sqrt(step);
    const decay = Math.exp(-DAMPING * step);
    vx *= decay;
    vy *= decay;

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
