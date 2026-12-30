/* B Botanisk: fin penn, skravering og dempet akvarell, som plansjene i et oppslagsverk. Se formsprak.md. */
import { circle, clip, cut, d, ellipse, move, resize, turn } from "../ikonverksted/shapes.mjs";
import { starShape } from "../ikonverksted/ink.mjs";
import { blob, brushPath, curve, polygons, random, scan, Sheet, union } from "./tegne.mjs";

const place =
  (x, y, degrees = 0, k = 1) =>
  (shape) =>
    move(turn(k === 1 ? shape : resize(shape, k, 0, 0), degrees, 0, 0), x, y);
const still = (shape) => shape;
const LIGHT = [-0.64, -0.77];

/** Sakte, jevn uro langs en strek, som en hånd som ikke er helt stødig. */
function unrest(seed) {
  const next = random(seed);
  const waves = [0, 1, 2].map(() => [0.02 + next() * 0.05, next() * 7]);
  return (t) =>
    waves.reduce((sum, [speed, phase]) => sum + Math.sin(t * speed * 6.283 + phase), 0) / 3;
}

/** En strek langs punktene, med trykk som følger lyset og pennen som løftes i hjørnene. */
function penLine(points, { w, seed, closed = false, outward = 0, lift = true, wobble = 0.55 }) {
  const n = points.length;
  const [shake, press] = [unrest(seed), unrest(seed + 7)];
  const at = (i) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  // Del i strøk der retningen skifter brått.
  const heading = (i) => Math.atan2(at(i + 1)[1] - at(i)[1], at(i + 1)[0] - at(i)[0]);
  const bend = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  const corners = [];
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++)
    if (bend(heading(i - 1), heading(i)) > 0.62) corners.push(i);
  const runs = [];
  if (!closed) {
    const stops = [0, ...corners, n - 1];
    for (let i = 0; i + 1 < stops.length; i++) runs.push(points.slice(stops[i], stops[i + 1] + 1));
  } else {
    const stops = corners.length ? corners : [Math.floor(n * 0.13)];
    stops.forEach((from, i) => {
      const to = i + 1 < stops.length ? stops[i + 1] : stops[0] + n;
      runs.push(Array.from({ length: to - from + 1 }, (_, k) => at(from + k)));
    });
  }
  let travelled = 0;
  const strokes = [];
  for (const run of runs) {
    const knots = [];
    let since = 0;
    let turned = 0;
    let previous = null;
    let total = 0;
    for (let i = 1; i < run.length; i++)
      total += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
    if (total < 1.5) continue;
    let along = 0;
    run.forEach(([x, y], i) => {
      const before = run[Math.max(0, i - 1)];
      const after = run[Math.min(run.length - 1, i + 1)];
      const step = Math.hypot(x - before[0], y - before[1]);
      since += step;
      along += step;
      const direction = Math.atan2(after[1] - before[1], after[0] - before[0]);
      if (previous !== null) turned += bend(previous, direction);
      previous = direction;
      const last = i === run.length - 1;
      if (i > 0 && !last && turned < 0.42 && since < 17) return;
      const [nx, ny] = [
        Math.sin(direction) * (outward || 1),
        -Math.cos(direction) * (outward || 1),
      ];
      const shade = outward ? 0.62 - 0.5 * (nx * LIGHT[0] + ny * LIGHT[1]) : 0.85;
      const t = travelled + along;
      const end = Math.min(1, 0.45 + Math.min(along, total - along) / 9);
      const off = wobble * shake(t) * (total > 14 ? 1 : 0.3);
      knots.push({
        p: [x + nx * off, y + ny * off],
        w: Math.max(0.5, w * shade * (1 + 0.28 * press(t)) * (lift ? end : 1)),
      });
      since = 0;
      turned = 0;
    });
    travelled += total + 11;
    if (knots.length >= 2)
      strokes.push(
        brushPath(
          knots.map((k) => k.p),
          knots.map((k) => k.w),
        ),
      );
  }
  return strokes.join("");
}

const area = (ring) =>
  ring.reduce((sum, [x, y], i) => {
    const [a, b] = ring[(i + 1) % ring.length];
    return sum + x * b - a * y;
  }, 0);
const inside = ([x, y], rings) =>
  rings.reduce(
    (odd, ring) =>
      ring.reduce((now, [x1, y1], i) => {
        const [x2, y2] = ring[(i + 1) % ring.length];
        return y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) ? !now : now;
      }, odd),
    false,
  );

export class Plate extends Sheet {
  #seed = 1;
  seed() {
    return (this.#seed += 1);
  }
  outline(shape, w = 2.1, options = {}) {
    const strokes = polygons(shape).map((ring) =>
      penLine(ring, {
        w,
        seed: this.seed(),
        closed: true,
        outward: Math.sign(area(ring)),
        ...options,
      }),
    );
    return this.add("ink", d(strokes.join("")));
  }
  /** Frihåndsstrek gjennom punktene. */
  stroke(w, ...lines) {
    const strokes = lines.map((points) =>
      penLine(polygons(d(curve(points)))[0] ?? points, { w, seed: this.seed() }),
    );
    return this.add("ink", d(strokes.join("")));
  }
  fine(w, ...lines) {
    return this.detail(() => this.stroke(w, ...lines));
  }
  /** Papir, akvarell som slipper lyset til oppe til venstre, skygge og strek. */
  part(
    shape,
    tone,
    { w = 2.1, light = [3, 2.4], shade = null, depth = [-8, -6], paper = true } = {},
  ) {
    if (paper) this.add("paper", shape);
    if (tone) this.add(tone, clip(shape, move(shape, ...light)));
    if (tone && shade !== false) this.add(shade ?? `${tone}2`, cut(shape, move(shape, ...depth)));
    return this.outline(shape, w);
  }
  /** Skravering i skyggen. Strøkene er litt ulike i lengde og avstand. */
  hatch(
    shape,
    { angle = 60, gap = 4, w = 1.05, reach = 0.9, vary = 0.45, bend = 0.05, flip = false } = {},
  ) {
    const next = random(this.seed());
    const strokes = scan(shape, angle, gap, 0.3 * next()).map(([p, q]) => {
      const [a, b] = flip ? [q, p] : [p, q];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 2.5) return "";
      const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const from = 0.05 * l * next();
      const to = l * reach * (1 - vary * next());
      const drift = gap * 0.22 * (next() - 0.5);
      const point = (s, off) => [
        a[0] + ux * s - uy * (off + drift),
        a[1] + uy * s + ux * (off + drift),
      ];
      const mid = point((from + to) / 2, l * bend);
      const [p0, p1] = [point(from, 0), point(to, 0)];
      const h = w * (0.8 + 0.5 * next()) * 0.6;
      const fx = (n) => n.toFixed(1);
      return `M${fx(p0[0])} ${fx(p0[1])}Q${fx(mid[0] - uy * h)} ${fx(mid[1] + ux * h)} ${fx(p1[0])} ${fx(p1[1])}Q${fx(mid[0] + uy * h)} ${fx(mid[1] - ux * h)} ${fx(p0[0])} ${fx(p0[1])}Z`;
    });
    const data = strokes.join("");
    return data ? this.detail(() => this.add("ink", data)) : this;
  }
  /** Prikker: porer, smuler og skall. */
  stipple(shape, count, { r = 0.8, tone = "ink" } = {}) {
    const rings = polygons(shape);
    const all = rings.flat();
    const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const next = random(this.seed());
    let data = "";
    for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
      const p = [x0 + next() * (x1 - x0), y0 + next() * (y1 - y0)];
      if (!inside(p, rings)) continue;
      const k = r * (0.6 + 0.8 * next());
      data += `M${(p[0] - k).toFixed(1)} ${p[1].toFixed(1)}a${k.toFixed(1)} ${k.toFixed(1)} 0 1 1 0 .1Z`;
      i++;
    }
    return this.detail(() => this.add(tone, data));
  }
  ground(shape) {
    return this.hatch(shape, { angle: -4, gap: 3.6, w: 1.2, reach: 1, vary: 0.35, bend: 0.01 });
  }
}

/* ── Råvarer ────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** En fjærdelt bladstilk, som på gulrot, dill og persille. Bladene har bare farge, så de ikke blir et mørkt teppe. */
export function plume(s, T, length, spread, pairs, lean = 0) {
  const x = (t) => lean * t * t;
  const [light, dark, ribs] = [[], [], []];
  for (let i = 0; i < pairs; i++) {
    const t = 0.26 + (0.7 * i) / pairs;
    const r = spread * Math.sin(Math.PI * (0.3 + 0.6 * t)) ** 0.8;
    for (const k of [-1, 1]) {
      const [bx, by] = [x(t), -length * t];
      ribs.push([
        [bx, by],
        [bx + k * r * 0.5, by - r * 0.2],
        [bx + k * r * 0.95, by - r * 0.58],
      ]);
      const lobe = blob(
        [0, r * 0.1],
        [k * r * 0.28, r * 0.12],
        [k * r * 0.4, -r * 0.1],
        [k * r * 0.68, -r * 0.02],
        [k * r * 0.76, -r * 0.3],
        [k * r * 1.08, -r * 0.36],
        [k * r * 1.12, -r * 0.72],
        [k * r * 0.8, -r * 0.66],
        [k * r * 0.66, -r * 0.88],
        [k * r * 0.46, -r * 0.54],
        [k * r * 0.2, -r * 0.56],
        [k * r * 0.12, -r * 0.24],
      );
      (k < 0 ? light : dark).push(move(lobe, bx, by));
    }
  }
  light.push(
    move(
      blob(
        [-spread * 0.1, 2],
        [-spread * 0.3, -spread * 0.2],
        [-spread * 0.16, -spread * 0.44],
        [0, -spread * 0.72],
        [spread * 0.18, -spread * 0.42],
        [spread * 0.3, -spread * 0.16],
        [spread * 0.1, 2],
      ),
      x(0.96),
      -length * 0.92,
    ),
  );
  s.add("ert", T(union(light)));
  s.add("ert2", T(union(dark)));
  s.add(
    "ink",
    T(
      union([
        ...ribs.map((line) => d(brushPath(line, [1.3, 0.6]))),
        d(
          brushPath(
            [0, 0.25, 0.5, 0.75, 1].map((t) => [x(t), -length * t]),
            [2.6, 0.9],
          ),
        ),
      ]),
    ),
  );
}
export function carrot(s, T = still, { leaves = true, k = 1 } = {}) {
  if (leaves) {
    plume(s, (x) => T(turn(x, -30, 0, 0)), 52 * k, 19, 5, -9);
    plume(s, (x) => T(turn(x, 26, 0, 0)), 50 * k, 18, 5, 10);
    plume(s, (x) => T(turn(x, -2, 0, 0)), 62 * k, 20, 6, 4);
  }
  const root = T(
    blob(
      [-12, 3],
      [-8, -3.5],
      [0, -1.5],
      [8, -3.5],
      [12, 3],
      [12.5, 18],
      [8.5, 46],
      [3.5, 72],
      [2.5, 98, 1],
      [-1.5, 76],
      [-7, 48],
      [-12, 20],
    ),
  );
  s.part(root, "molte", { depth: [-5, -1.5] });
  s.hatch(clip(root, T(d("M4 -6H20V100H-2C6 60 8 30 4 -6Z"))), {
    angle: 6,
    gap: 4.2,
    flip: true,
    reach: 0.8,
  });
  const rings = [
    [
      [-12, 12],
      [-7, 14.5],
      [-2, 14],
    ],
    [
      [12, 24],
      [7, 26],
      [3, 25],
    ],
    [
      [-11, 31],
      [-7, 33],
      [-3, 32.5],
    ],
    [
      [9.5, 42],
      [5, 43.5],
    ],
    [
      [-7.5, 52],
      [-3, 53.5],
    ],
    [
      [5.5, 62],
      [2, 63],
    ],
  ];
  s.add("ink", T(union(rings.map((line) => d(brushPath(line, [1.9, 0.7]))))));
  s.add(
    "ink",
    T(
      union(
        [
          [
            [-9, 41],
            [-15, 44],
            [-18, 50],
          ],
          [
            [6, 56],
            [11, 60],
            [12, 66],
          ],
        ].map((line) => d(brushPath(line, [1, 0.5]))),
      ),
    ),
  );
}
export function lemonHalf(s, T = still) {
  const cut1 = T(ellipse(0, 0, 25, 23));
  s.part(cut1, "molte", { depth: [-3, -2], light: [0, 0] });
  s.add("paper", T(ellipse(-0.5, -0.5, 21, 19)));
  const wedge = blob([0, -2, 1], [-3.5, -8], [-6, -14.5], [0, -17], [6, -14.5], [3.5, -8]);
  const wedges = Array.from({ length: 9 }, (_, i) =>
    T(resizeXY(turn(wedge, i * 40 + 9, 0, 0), 1.06, 0.97)),
  );
  wedges.forEach((shape, i) => {
    s.add("kantarell", shape);
    if (i % 2 === 0) s.add("kantarell2", cut(shape, move(shape, -1.5, -1.5)));
  });
  s.outline(union(wedges), 0.95, { wobble: 0.25 });
  s.add(
    "ink",
    T(
      union(
        Array.from({ length: 18 }, (_, i) =>
          turn(
            d(
              brushPath(
                [
                  [i % 2 ? 1.5 : -2, -9 - (i % 3)],
                  [i % 2 ? 2 : -2.5, -13.5],
                ],
                [0.9, 0.5],
              ),
            ),
            i * 20 + 9,
            0,
            0,
          ),
        ),
      ),
    ),
  );
}
const resizeXY = (shape, kx, ky) => shape.copy().transform([kx, 0, 0, 0, ky, 0, 0, 0, 1]);
export function apple(s, T = still, tone = "rodbete") {
  const body = T(
    blob(
      [-2, -17],
      [9, -22],
      [22, -13],
      [23, 4],
      [13, 21],
      [2, 20],
      [-9, 21.5],
      [-21, 6],
      [-22, -11],
      [-12, -21],
    ),
  );
  s.part(body, tone, { depth: [-7, -5] });
  s.hatch(clip(body, T(d("M8 -26C20 -10 18 10 4 26H34V-26Z"))), {
    angle: 96,
    gap: 3.8,
    reach: 0.95,
  });
  s.add(
    "ink",
    T(
      union([
        d(
          brushPath(
            [
              [-8, -17],
              [-1, -13],
              [7, -17.5],
            ],
            [0.6, 1.7, 0.6],
          ),
        ),
        d(
          brushPath(
            [
              [-1, -14],
              [0, -23],
              [5, -31],
            ],
            [1.5, 2.2],
          ),
        ),
      ]),
    ),
  );
}
export function leek(s, T = still) {
  const leaf = (outline, folds) => {
    const shape = T(blob(...outline));
    s.part(shape, "ert", { w: 1.9, depth: [-4, -1] });
    s.add("ink", T(union(folds.map((line) => d(brushPath(line, [1.1, 0.5]))))));
  };
  leaf(
    [
      [-6, 0],
      [-18, -30],
      [-36, -52],
      [-52, -58, 1],
      [-34, -42],
      [-24, -16],
      [-10, 10],
    ],
    [
      [
        [-8, 2],
        [-20, -26],
        [-38, -48],
      ],
      [
        [-12, 0],
        [-24, -26],
        [-36, -44],
      ],
    ],
  );
  leaf(
    [
      [6, 0],
      [17, -36],
      [30, -58],
      [38, -84, 1],
      [42, -58],
      [30, -26],
      [10, 8],
    ],
    [
      [
        [8, 0],
        [22, -34],
        [36, -62],
      ],
      [
        [11, 0],
        [26, -30],
        [38, -52],
      ],
    ],
  );
  leaf(
    [
      [-8, 6],
      [-10, -40],
      [-14, -72],
      [-10, -98, 1],
      [4, -74],
      [9, -38],
      [8, 6],
    ],
    [
      [
        [-2, 4],
        [-3, -40],
        [-8, -84],
      ],
      [
        [3, 4],
        [4, -36],
        [-1, -66],
      ],
      [
        [-6, 4],
        [-7, -36],
        [-11, -66],
      ],
    ],
  );
  const shaft = T(
    d("M-10 -4C-4 -10 5 -10 10 -4C9 20 10 44 12 60C12 69 -12 69 -12 60C-10 44 -9 20 -10 -4Z"),
  );
  s.part(shaft, "kantarell", { depth: [-6, 0], shade: "ert", light: [9, 0] });
  s.add(
    "ink",
    T(
      union(
        [-6, -2, 2.5, 6.5].map((x, i) =>
          d(
            brushPath(
              [
                [x, -2],
                [x * 0.95, 26],
                [x * 1.05, 40 + 5 * i],
              ],
              [1, 0.5],
            ),
          ),
        ),
      ),
    ),
  );
  s.add(
    "ink",
    T(
      union(
        [-9, -5, -1, 3, 7].map((x, i) =>
          d(
            brushPath(
              [
                [x, 65],
                [x * 1.2 + (i % 2 ? 2 : -2), 72],
                [x * 1.7, 79 + (i % 3) * 2],
              ],
              [1.2, 0.5],
            ),
          ),
        ),
      ),
    ),
  );
}
export function loaf(s, T = still) {
  const body = T(
    blob([-14, 60], [-17, 0], [-13, -56], [0, -72], [13, -56], [17, 0], [14, 60], [0, 72]),
  );
  s.part(body, "molte", { depth: [-7, -1] });
  for (const y of [-46, -20, 6, 32]) {
    const slash = T(blob([-10, y + 9, 1], [-1, y - 4], [11, y - 9, 1], [5, y + 4]));
    s.add("kantarell", slash);
    s.outline(slash, 1.3);
  }
  s.hatch(clip(body, T(d("M8 -72H22V72H4C12 20 12 -30 8 -72Z"))), { angle: 24, gap: 4 });
  s.stipple(body, 26, { r: 0.6 });
}
export function sprig(s, T, length = 34, w = 10, tone = "ert") {
  const shape = T(
    blob(
      [0, 0, 1],
      [-w * 0.86, -length * 0.3],
      [-w * 0.7, -length * 0.68],
      [0, -length, 1],
      [w * 0.8, -length * 0.66],
      [w, -length * 0.3],
    ),
  );
  s.part(shape, tone, { w: 1.6, depth: [-3, -2] });
  const veins = [
    d(
      brushPath(
        [
          [0.5, 8],
          [0, 0],
          [0.5, -length * 0.5],
          [0, -length * 0.94],
        ],
        [2, 1.3, 0.6],
      ),
    ),
  ];
  for (const t of [0.16, 0.32, 0.48, 0.64])
    for (const k of [-1, 1])
      veins.push(
        d(
          brushPath(
            [
              [0, -length * t],
              [k * w * 0.4, -length * (t + 0.09)],
              [k * w * 0.72 * (1.15 - t * 0.5), -length * (t + 0.2)],
            ],
            [1, 0.5],
          ),
        ),
      );
  s.add("ink", T(union(veins)));
}
/** Tau eller hank med tykkelse. */
const strap = (points, w) => d(brushPath(points, [w]));
/** Avlang flate mellom to buer. */
const between = (top, bottom) =>
  d(
    `${curve(top)}L${bottom.at(-1).slice(0, 2).join(" ")}${curve([...bottom].reverse()).replace(/^M[^C]*/, "")}Z`,
  );

/* ── Motivene ───────────────────────────────────────────────────────────────────────────────────────────────────── */

const STRIPES = [
  [0, 7],
  [11, 3],
  [17, 3],
];
/** Handlenettet av lin, med tre vevde striper som følger foldene. */
function stripes(s, bag, levels) {
  for (const [y, h] of STRIPES) {
    const line = (dy) => levels.map(([x, base]) => [x, base + dy]);
    s.add("rodbete", clip(bag, between(line(y), line(y + h))));
  }
}

function bagEmpty() {
  const s = new Plate();
  // Hank bak, krok, og posen som henger slapt.
  s.group("bag", () => {
    s.part(
      strap(
        [
          [139, 104],
          [146, 70],
          [158, 38],
          [166, 40],
          [176, 70],
          [181, 104],
        ],
        7,
      ),
      "kantarell2",
      { w: 1.7, shade: false },
    );
    const inner = blob(
      [102, 114, 1],
      [126, 98],
      [160, 100],
      [196, 97],
      [220, 113, 1],
      [186, 116],
      [160, 122],
      [132, 117],
    );
    s.part(inner, "kantarell2", { light: [0, 0], shade: false });
    s.hatch(inner, { angle: 4, gap: 3, reach: 1, vary: 0.2 });
    const slip = d("M166 120C164 104 176 96 174 80C182 77 190 80 197 78C200 96 190 104 193 122Z");
    s.part(slip, null, { w: 1.5 });
    s.fine(
      1.1,
      [
        [178, 85],
        [194, 83],
      ],
      [
        [179, 91],
        [191, 89.5],
      ],
      [
        [178, 97],
        [192, 95.5],
      ],
    );
    const body = blob(
      [102, 114, 1],
      [131, 117],
      [160, 124],
      [190, 116],
      [220, 113, 1],
      [212, 150],
      [215, 184],
      [222, 206],
      [208, 212],
      [184, 208],
      [160, 214],
      [132, 209],
      [108, 215],
      [98, 206],
      [106, 180],
      [109, 146],
    );
    s.part(body, "kantarell", { depth: [-9, -4] });
    stripes(s, body, [
      [96, 170],
      [112, 174],
      [128, 169],
      [146, 175],
      [162, 170],
      [178, 175],
      [196, 169],
      [222, 173],
    ]);
    s.fine(
      1.5,
      [
        [130, 122],
        [124, 150],
        [128, 180],
        [120, 208],
      ],
      [
        [136, 124],
        [144, 154],
        [142, 178],
        [148, 204],
      ],
      [
        [186, 122],
        [178, 150],
        [182, 182],
        [176, 206],
      ],
      [
        [194, 121],
        [200, 146],
        [196, 176],
        [204, 206],
      ],
      [
        [160, 130],
        [158, 156],
      ],
      [
        [110, 122],
        [113, 140],
      ],
      [
        [213, 122],
        [208, 138],
      ],
    );
    s.hatch(clip(body, d("M194 118C202 146 194 176 204 212H226V108Z")), { angle: 68, gap: 3.8 });
    s.hatch(clip(body, d("M136 122C146 154 140 178 148 212L162 214C158 186 160 156 156 124Z")), {
      angle: 68,
      gap: 3.8,
      reach: 0.75,
    });
    s.hatch(clip(body, d("M112 120C116 146 108 180 106 214L120 212C128 180 122 150 128 118Z")), {
      angle: 68,
      gap: 3.8,
      reach: 0.7,
    });
    s.fine(1, [
      [105, 118],
      [132, 122],
      [160, 128.5],
      [190, 121],
      [217, 117],
    ]);
    s.part(
      strap(
        [
          [131, 122],
          [138, 84],
          [152, 40],
          [161, 32],
          [170, 40],
          [184, 82],
          [190, 121],
        ],
        7.5,
      ),
      "kantarell",
      { w: 1.8, depth: [-1.5, -1] },
    );
  });
  // Smidd krok på en treplate.
  s.part(blob([146, 8], [160, 5], [174, 8], [175, 24], [160, 28], [145, 24]), "molte", {
    w: 1.8,
    depth: [-4, -3],
  });
  s.add(
    "ink",
    strap(
      [
        [160, 14],
        [160, 26],
        [159, 36],
        [165, 42],
        [172, 38],
        [173, 31],
      ],
      5,
    ),
  );
  s.add("ink", circle(160, 14, 3.2));
  s.ground(d("M232 214L292 211L280 226L214 229Z"));
  sprig(s, place(238, 224, 74), 36, 10);
  return s;
}

function bagFull() {
  const s = new Plate();
  s.ground(d("M218 196L308 192L286 219L200 222Z"));
  s.group("bag", () => {
    s.part(
      strap(
        [
          [112, 112],
          [108, 70],
          [130, 36],
          [166, 30],
          [196, 48],
          [208, 82],
          [206, 114],
        ],
        7.5,
      ),
      "kantarell2",
      { w: 1.7, shade: false },
    );
    leek(s, place(108, 104, -14, 0.96));
    loaf(s, place(210, 88, 20, 0.98));
    carrot(s, place(140, 100, -6), { k: 1.05 });
    carrot(s, place(162, 104, 8), { k: 0.86 });
    apple(s, place(190, 112, 6, 0.95));
    const body = blob(
      [78, 116, 1],
      [112, 127],
      [156, 130],
      [204, 126],
      [240, 112, 1],
      [240, 146],
      [246, 182],
      [244, 208],
      [204, 216],
      [156, 219],
      [104, 217],
      [72, 209],
      [72, 180],
      [78, 146],
    );
    s.part(body, "kantarell", { depth: [-10, -5] });
    stripes(s, body, [
      [68, 166],
      [104, 175],
      [156, 178],
      [208, 174],
      [250, 163],
    ]);
    s.fine(
      1.5,
      [
        [92, 128],
        [90, 148],
        [96, 160],
      ],
      [
        [126, 134],
        [130, 156],
      ],
      [
        [196, 133],
        [190, 150],
      ],
      [
        [226, 124],
        [230, 150],
        [226, 170],
      ],
      [
        [84, 200],
        [104, 208],
        [126, 210],
      ],
      [
        [236, 196],
        [222, 206],
        [206, 209],
      ],
    );
    s.hatch(clip(body, d("M214 120C224 150 214 190 208 222H252V108Z")), { angle: 72, gap: 3.9 });
    s.hatch(clip(body, d("M70 200C110 210 200 212 246 198V224H70Z")), {
      angle: 8,
      gap: 3.4,
      reach: 0.9,
      vary: 0.7,
    });
    s.fine(1, [
      [82, 121],
      [114, 132],
      [156, 135],
      [204, 131],
      [237, 118],
    ]);
    s.part(
      strap(
        [
          [118, 134],
          [108, 92],
          [122, 50],
          [156, 34],
          [188, 52],
          [204, 94],
          [198, 134],
        ],
        8,
      ),
      "kantarell",
      { w: 1.9, depth: [-1.5, -1.5] },
    );
    for (const x of [118, 198])
      s.fine(
        1,
        [
          [x - 3, 126],
          [x + 3, 133],
        ],
        [
          [x + 3, 126],
          [x - 3, 133],
        ],
      );
  });
  return s;
}

/** Stjerneanis: en stjerne fra kjøkkenet i stedet for et ikon. */
function anise(s, T) {
  const pod = blob([0, -2, 1], [-4.6, -8], [-2.6, -14], [0, -20, 1], [2.6, -14], [4.6, -8]);
  for (let i = 0; i < 8; i++) {
    const turned = (shape) => T(turn(shape, i * 45 + 8, 0, 0));
    s.part(turned(pod), "molte", { w: 1.3, light: [0.6, 0.6], depth: [-2, -1.5] });
    s.part(turned(ellipse(0, -10, 1.9, 3.2)), "rodbete2", { w: 0.8, light: [0, 0], shade: false });
  }
  s.add("ink", T(circle(0, 0, 1.9)));
}

function book() {
  const s = new Plate();
  s.ground(d("M250 206L314 200L300 220L228 224Z"));
  const cover = blob(
    [36, 100, 1],
    [80, 82],
    [128, 80],
    [160, 92, 1],
    [194, 78],
    [244, 80],
    [286, 98, 1],
    [298, 150],
    [309, 206, 1],
    [262, 192],
    [208, 190],
    [165, 208, 1],
    [120, 190],
    [66, 194],
    [14, 209, 1],
    [26, 150],
  );
  s.part(cover, "rodbete", { depth: [-3, -5] });
  const left = (o) =>
    blob(
      [42 - o * 0.4, 92 + o, 1],
      [82, 73 + o],
      [130, 70 + o],
      [160, 84 + o, 1],
      [162, 140 + o],
      [164, 194 + o, 1],
      [122, 175 + o],
      [68, 179 + o],
      [22 - o * 0.4, 196 + o, 1],
      [33, 146 + o],
    );
  const right = (o) =>
    blob(
      [160, 84 + o, 1],
      [192, 69 + o],
      [240, 72 + o],
      [279 + o * 0.4, 90 + o, 1],
      [289 + o * 0.4, 146 + o],
      [301 + o * 0.4, 194 + o, 1],
      [260, 178 + o],
      [206, 174 + o],
      [164, 194 + o, 1],
      [162, 140 + o],
    );
  for (const o of [8, 4]) {
    s.part(left(o), null, { w: 1.2 });
    s.part(right(o), null, { w: 1.2 });
  }
  s.part(left(0), null, { w: 1.9 });
  s.part(right(0), "kantarell", { light: [12, 3], shade: false });
  s.hatch(clip(left(0), d("M138 66H164V200H146C150 150 146 110 138 66Z")), {
    angle: 78,
    gap: 3.6,
    reach: 0.95,
  });
  s.hatch(clip(right(0), d("M160 70H176C168 110 170 150 176 200H160Z")), {
    angle: 96,
    gap: 3.8,
    reach: 0.9,
  });
  // Plansjen på venstre side: en skjermplante.
  const T = place(92, 170, 4);
  const stem = (...line) => s.add("ink", T(d(brushPath(line, [1.9, 1]))));
  stem([0, 0], [1, -30], [0, -56]);
  for (const [x, y] of [
    [-26, -70],
    [-14, -79],
    [0, -83],
    [14, -80],
    [26, -72],
  ]) {
    stem([0, -56], [x * 0.5, -56 + (y + 56) * 0.6], [x, y]);
    s.add(
      "kantarell2",
      T(
        union(
          Array.from({ length: 6 }, (_, i) =>
            circle(x + 5 * Math.cos(i * 1.05), y - 2 + 3.6 * Math.sin(i * 1.05), 2),
          ),
        ),
      ),
    );
    s.add(
      "ink",
      T(
        union(
          Array.from({ length: 6 }, (_, i) =>
            circle(x + 5 * Math.cos(i * 1.05) + 0.5, y - 1.6 + 3.6 * Math.sin(i * 1.05), 0.8),
          ),
        ),
      ),
    );
  }
  plume(s, (x) => T(move(turn(x, -58, 0, 0), 0, -14)), 30, 10, 4);
  plume(s, (x) => T(move(turn(x, 54, 0, 0), 1, -26)), 28, 9, 4);
  s.fine(
    1.4,
    [
      [186, 116],
      [220, 105],
      [272, 112],
    ],
    [
      [186, 128],
      [222, 117],
      [276, 124],
    ],
    [
      [187, 140],
      [222, 129],
      [264, 133],
    ],
    [
      [187, 152],
      [224, 141],
      [280, 148],
    ],
    [
      [188, 164],
      [214, 156],
      [238, 155],
    ],
  );
  s.fine(2.2, [
    [186, 100],
    [206, 92],
    [232, 92],
  ]);
  s.group("star", () => anise(s, place(258, 90, 0, 1.16)));
  // Bokmerket har falt ut. Det har dusk og et hull formet som en stjerne.
  s.group("bookmark", () => {
    const T = place(104, 216, 82);
    const tag = d("M-11 -46Q-11 -50 -7 -50H7Q11 -50 11 -46V46H-11Z");
    const hole = starShape(0, 30, 8);
    s.part(T(cut(tag, hole, circle(0, -43, 2.4))), "fjord", { w: 1.8, depth: [-3, -3] });
    s.fine(1, [
      [62, 218],
      [90, 214],
      [128, 208],
    ]);
    for (const [x, y] of [
      [-6, -76],
      [-1, -80],
      [4, -79],
      [9, -74],
    ])
      s.add(
        "ink",
        T(
          d(
            brushPath(
              [
                [0, -43],
                [x * 0.3, -58],
                [x, y],
              ],
              [1.4, 1.2],
            ),
          ),
        ),
      );
    s.add("rodbete", T(circle(0.5, -59, 3)));
  });
  return s;
}

/** Mauren er tegnet som i en insektbok, og holder den siste smulen. */
function ant(s, T) {
  const leg = (...points) => s.add("ink", T(d(brushPath(points, [2, 1.5, 1]))));
  leg([2, 3], [-8, -9], [-20, 14], [-25, 17]);
  leg([6, 4], [4, -8], [-2, 17], [-6, 20]);
  leg([10, 3], [18, -6], [22, 14], [27, 17]);
  s.part(T(blob([-10, 3], [-17, -8], [-32, -8], [-40, 3], [-32, 11], [-17, 10])), "rodbete2", {
    w: 1.7,
    depth: [-4, -4],
    light: [2, 2],
    shade: "ink",
  });
  s.add(
    "ink",
    T(
      union(
        [
          [
            [-19, -8],
            [-17, 2],
            [-20, 10],
          ],
          [
            [-26, -9],
            [-24, 1],
            [-27, 11],
          ],
          [
            [-33, -7],
            [-31, 1],
            [-33, 10],
          ],
        ].map((l) => d(brushPath(l, [0.8]))),
      ),
    ),
  );
  s.part(T(ellipse(-6.5, 2, 3.2, 3.6)), "rodbete2", { w: 1.3, light: [0, 0], shade: false });
  s.part(T(blob([-3, 2], [2, -5], [11, -5], [16, 0], [10, 6], [2, 6])), "rodbete2", {
    w: 1.6,
    depth: [-3, -3],
    light: [1, 1],
    shade: "ink",
  });
  s.part(T(blob([15, -2], [19, -9], [27, -9], [31, -2], [26, 4], [18, 4])), "rodbete2", {
    w: 1.6,
    depth: [-3, -3],
    light: [1, 1],
    shade: "ink",
  });
  s.add(
    "ink",
    T(
      union([
        d(
          brushPath(
            [
              [25, -8],
              [28, -18],
              [38, -22],
            ],
            [1.3, 0.7],
          ),
        ),
        d(
          brushPath(
            [
              [22, -9],
              [22, -20],
              [31, -27],
            ],
            [1.3, 0.7],
          ),
        ),
        circle(25, -4, 1.2),
      ]),
    ),
  );
}
const crumb = (k) =>
  blob(
    [-6 * k, -1 * k, 1],
    [-3 * k, -6 * k],
    [1 * k, -5 * k, 1],
    [5 * k, -5 * k],
    [7 * k, 1 * k, 1],
    [3 * k, 5 * k],
    [-3 * k, 5 * k, 1],
  );

function noResults() {
  const s = new Plate();
  s.ground(d("M236 204L312 190L296 214L210 222Z"));
  const top = ellipse(166, 162, 130, 44);
  s.part(union(top, move(top, 0, 9)), "molte", { depth: [-8, -3] });
  s.hatch(cut(move(top, 0, 9), top), { angle: 90, gap: 4.6, reach: 1, vary: 0.5 });
  s.part(top, "kantarell", { shade: false, light: [6, 2] });
  s.detail(() => {
    for (const [k, x] of [
      [0.86, 4],
      [0.66, 12],
      [0.46, 20],
      [0.28, 26],
      [0.1, 30],
    ])
      s.outline(ellipse(166 + x, 162 + x * 0.12, 130 * k, 44 * k), 0.9, { wobble: 1.4 });
  });
  s.fine(
    1,
    [
      [170, 162],
      [196, 166],
    ],
    [
      [172, 160],
      [210, 152],
    ],
    [
      [286, 170],
      [262, 169],
    ],
  );
  for (const [x, y, k] of [
    [62, 170, 0.8],
    [84, 186, 0.6],
    [102, 180, 0.35],
    [120, 194, 0.7],
    [226, 188, 0.6],
    [252, 176, 0.4],
    [246, 150, 0.7],
    [208, 134, 0.4],
    [150, 196, 0.35],
  ]) {
    s.part(move(crumb(k), x, y), "molte", { w: 1.3, light: [1, 1], depth: [-2, -2] });
  }
  s.group("lens", () => {
    const handle = place(118, 92, -50);
    s.part(handle(d("M-4 50H4V66H-4Z")), "kantarell2", { w: 1.5, light: [2, 0], shade: false });
    s.part(
      handle(
        blob(
          [-6, 64, 1],
          [6, 64, 1],
          [6, 84],
          [8.5, 112],
          [5, 128],
          [-5, 128],
          [-8.5, 112],
          [-6, 84],
        ),
      ),
      "rodbete",
      { depth: [-5, 0] },
    );
    s.hatch(handle(d("M1 66H10V126H1Z")), { angle: -46, gap: 3.6, w: 0.9 });
    s.part(cut(circle(118, 92, 56), circle(118, 92, 48)), "molte", {
      light: [1.5, 1.5],
      depth: [-2.5, -2.5],
    });
    const glass = circle(118, 92, 48);
    s.add("paper", glass);
    s.add("kantarell", clip(glass, d("M60 108C90 100 150 100 180 108V150H60Z")));
    s.fine(1, [
      [74, 110],
      [116, 104],
      [162, 110],
    ]);
    s.hatch(clip(glass, d("M100 116L156 113L146 124H96Z")), { angle: -3, gap: 3.2, reach: 1 });
    ant(s, place(114, 98, -3, 1));
    s.part(place(147, 82, 10, 1.55)(crumb(1.15)), "molte", { w: 1.6, depth: [-4, -4] });
    s.stipple(place(147, 82, 10, 1.55)(crumb(0.9)), 12, { r: 0.7 });
    s.fine(
      1.3,
      [
        [78, 80],
        [84, 68],
        [96, 59],
      ],
      [
        [84, 82],
        [88, 74],
        [94, 68],
      ],
    );
    s.outline(glass, 1.5);
  });
  return s;
}

function plate(s, cx, cy, rx, ry) {
  s.part(union(ellipse(cx, cy, rx, ry), ellipse(cx, cy + 5, rx * 0.86, ry * 0.94)), null);
  s.hatch(cut(ellipse(cx, cy + 5, rx * 0.86, ry * 0.94), ellipse(cx, cy, rx, ry)), {
    angle: 80,
    gap: 4,
  });
  const rim = ellipse(cx, cy, rx, ry);
  s.part(rim, null);
  s.add("fjord", cut(ellipse(cx, cy, rx * 0.94, ry * 0.93), ellipse(cx, cy, rx * 0.88, ry * 0.86)));
  s.add(
    "fjord2",
    clip(
      cut(ellipse(cx, cy, rx * 0.94, ry * 0.93), ellipse(cx, cy, rx * 0.88, ry * 0.86)),
      d(`M${cx} ${cy}h200v80h-200Z`),
    ),
  );
  const well = ellipse(cx, cy + 1, rx * 0.62, ry * 0.6);
  s.outline(well, 1.4);
  s.hatch(
    clip(well, move(well, -rx * 0.18, -ry * 0.2)).copy().op
      ? cut(well, move(well, rx * 0.16, ry * 0.22))
      : well,
    { angle: 18, gap: 3.2, reach: 0.95 },
  );
}

function calendar() {
  const s = new Plate();
  // Veggkalenderen henger i en snor, og ukene er tomme.
  s.add(
    "ink",
    d(
      brushPath(
        [
          [118, 32],
          [150, 10],
          [184, 30],
        ],
        [1.2],
      ),
    ),
  );
  s.add("ink", circle(150, 10, 3));
  const T = place(150, 82, 2);
  for (const [x, y] of [
    [5, 5],
    [2.5, 2.5],
  ])
    s.part(move(T(d("M-60 -52H60V54H-60Z")), x, y), null, { w: 1.1 });
  s.part(T(d("M-60 -52H60V54H-60Z")), null);
  s.part(T(d("M-60 -52H60V-18H-60Z")), "ert", { w: 1.5, depth: [-3, -3] });
  sprig(s, (x) => T(place(-26, -28, 62)(x)), 40, 10);
  sprig(s, (x) => T(place(22, -30, 78, 0.8)(x)), 34, 9);
  s.fine(
    1.1,
    ...[-43, -26, -9, 8, 25, 42].map((x) =>
      [
        [x, -13],
        [x + 0.5, 50],
      ].map(([a, b]) => [150 + a - b * 0.035, 82 + b + a * 0.035]),
    ),
    ...[-1, 14, 29, 44].map((y) =>
      [
        [-56, y],
        [0, y + 0.5],
        [56, y],
      ].map(([a, b]) => [150 + a - b * 0.035, 82 + b + a * 0.035]),
    ),
  );
  // Bordet er dekket, men tallerkenen er tom.
  s.ground(d("M226 206L314 196L296 224L200 230Z"));
  const napkin = blob(
    [24, 180, 1],
    [54, 168],
    [92, 164, 1],
    [104, 190],
    [118, 214, 1],
    [80, 222],
    [36, 228, 1],
    [30, 204],
  );
  s.part(napkin, "rodbete", { depth: [-6, -4], light: [4, 3] });
  s.fine(
    1.2,
    [
      [32, 188],
      [64, 177],
      [96, 173],
    ],
    [
      [40, 220],
      [80, 214],
      [112, 206],
    ],
    [
      [58, 170],
      [66, 198],
      [76, 220],
    ],
  );
  s.hatch(clip(napkin, d("M80 160H122V230H90C94 200 86 180 80 160Z")), { angle: 64, gap: 3.8 });
  s.group("plate", () => plate(s, 176, 188, 82, 30));
  const F = place(68, 196, 24);
  const fork = d(
    "M-6.500 -30V-16C-6.500 -10 -3.500 -8 -2 -7L-3 26C-3 30 3 30 3 26L2 -7C3.500 -8 6.500 -10 6.500 -16V-30H4V-17H1.200V-30H-1.200V-17H-4V-30Z",
  );
  s.part(F(fork), "fjord", { w: 1.5, light: [1, 1], depth: [-2, -2] });
  s.part(
    blob(
      [262, 224],
      [272, 196],
      [284, 164],
      [292, 158, 1],
      [296, 172],
      [288, 196, 1],
      [282, 196],
      [274, 226],
      [266, 230],
    ),
    "fjord",
    { w: 1.6, light: [1.5, 1], depth: [-3, -1] },
  );
  return s;
}

function fridge() {
  const s = new Plate();
  s.ground(d("M250 206L316 198L300 224L230 230Z"));
  for (const x of [134, 226])
    s.part(d(`M${x} 210h9l-1 12h-7Z`), "ink", { w: 1.4, paper: false, shade: false });
  const side = d("M232 16C246 18 262 24 266 34V200C260 208 246 214 232 216Z");
  s.part(side, "fjord2", { light: [0, 0], shade: false });
  s.hatch(side, { angle: 84, gap: 4, reach: 0.95 });
  const box = d("M136 16H226Q240 16 240 30V202Q240 216 226 216H122V16Z");
  s.part(box, "fjord", { light: [0, 0], shade: false });
  const inner = d("M130 28H222Q230 28 230 36V196Q230 204 222 204H130Z");
  s.part(inner, null, { w: 1.7 });
  s.add("kantarell", clip(inner, d("M130 28H230V44H146V190L130 204Z")));
  s.add("kantarell2", clip(inner, d("M130 28H230L218 42H146Z")));
  s.fine(
    1.1,
    [
      [130, 28],
      [145, 43],
    ],
    [
      [230, 28],
      [217, 43],
    ],
    [
      [145, 43],
      [217, 43],
    ],
    [
      [145, 43],
      [145, 190],
    ],
    [
      [217, 43],
      [217, 190],
    ],
  );
  s.hatch(d("M217 43L230 32V200L217 190Z"), { angle: 86, gap: 3.4, reach: 0.95 });
  for (const y of [92, 146]) {
    s.part(d(`M130 ${y}L144 ${y - 9}H218L230 ${y}V${y + 4}H130Z`), "fjord", {
      w: 1.5,
      light: [0, 0],
      shade: false,
    });
    s.fine(1, [
      [131, y],
      [229, y],
    ]);
    s.hatch(d(`M132 ${y + 5}H228L217 ${y + 13}H146Z`), { angle: 0, gap: 3, reach: 1 });
  }
  const eggShape = place(
    166,
    72,
    -6,
    0.86,
  )(blob([0, -25], [10, -17], [17, -1], [13, 15], [0, 21], [-13, 15], [-17, -1], [-10, -17]));
  s.part(eggShape, "molte", { light: [9, 4], depth: [-6, -5], shade: "molte" });
  s.stipple(eggShape, 26, { r: 0.55 });
  s.hatch(cut(eggShape, move(eggShape, -9, -5)), { angle: 60, gap: 3.2 });
  s.hatch(d("M170 90L212 86L204 91H168Z"), { angle: -3, gap: 2.2, reach: 1 });
  lemonHalf(s, place(192, 122, 8, 0.92));
  s.group("carrot", () => carrot(s, place(148, 186, -84, 0.76)));
  // Døra er åpnet mot oss.
  const door = d("M122 16L60 4Q50 3 50 14V222Q50 233 60 231L122 216Z");
  s.part(door, "fjord", { light: [3, 2], depth: [-3, -4] });
  const panel = d("M114 30L66 21Q60 20 60 27V211Q60 217 66 216L114 205Z");
  s.part(panel, null, { w: 1.6 });
  s.hatch(clip(panel, d("M96 20H116V210H104C108 150 104 90 96 20Z")), { angle: 82, gap: 3.8 });
  const bottle = blob(
    [78, 146, 1],
    [77, 116],
    [83, 100],
    [83, 86, 1],
    [95, 87, 1],
    [95, 101],
    [102, 116],
    [102, 146, 1],
  );
  s.part(bottle, null, { w: 1.7 });
  s.add("fjord", clip(bottle, d("M70 118H110V150H70Z")));
  s.outline(bottle, 1.7);
  s.fine(1, [
    [82, 120],
    [82, 138],
  ]);
  s.part(d("M81 80L97 81V89L81 88Z"), "rodbete", { w: 1.4, light: [1, 1] });
  const rack = (y) => {
    s.part(d(`M60 ${y}L114 ${y - 3}V${y + 12}L60 ${y + 17}Z`), "fjord", {
      w: 1.5,
      light: [2, 2],
      shade: false,
    });
  };
  rack(136);
  rack(188);
  for (const [x, a] of [
    [76, -16],
    [86, 4],
    [96, 18],
  ])
    plume(s, place(x, 190, a), 36, 11, 5);
  rack(188);
  return s;
}

function pot() {
  const s = new Plate();
  s.ground(d("M222 204L314 196L294 222L190 228Z"));
  for (const k of [1, -1]) {
    const side = (points) => points.map(([x, y]) => [160 + k * x, y]);
    s.part(
      strap(
        side([
          [80, 134],
          [98, 131],
          [106, 141],
          [98, 151],
          [80, 152],
        ]),
        6.5,
      ),
      "fjord2",
      { w: 1.7, light: [1, 1], shade: false },
    );
  }
  const body = d(
    "M78 116C78 160 80 184 88 198C94 210 124 216 160 216C196 216 226 210 232 198C240 184 242 160 242 116Z",
  );
  s.part(body, "fjord", { depth: [-22, -6], light: [6, 0] });
  // Emaljen har en bord av blader.
  s.add(
    "paper",
    clip(
      body,
      between(
        [
          [70, 166],
          [116, 180],
          [160, 183],
          [204, 180],
          [250, 166],
        ],
        [
          [70, 184],
          [116, 198],
          [160, 201],
          [204, 198],
          [250, 184],
        ],
      ),
    ),
  );
  s.fine(
    1.2,
    [
      [80, 170],
      [116, 180.5],
      [160, 183.5],
      [204, 180.5],
      [240, 170],
    ],
    [
      [84, 188],
      [116, 197.5],
      [160, 200.5],
      [204, 197.5],
      [236, 188],
    ],
  );
  for (let i = -5; i <= 5; i++) {
    const x = 160 + 76 * Math.sin(i * 0.27);
    const y = 192 - Math.abs(i) ** 1.6 * 0.95;
    const w = 3.6 * Math.cos(i * 0.24);
    for (const a of [-32, 32])
      s.add(
        "rodbete",
        place(x, y + 3, a - i * 2)(blob([0, 0, 1], [-w * 0.7, -5], [0, -11, 1], [w * 0.7, -5])),
      );
  }
  s.outline(body, 2.1);
  s.hatch(clip(body, d("M196 120C214 150 212 190 200 220H246V110Z")), { angle: 88, gap: 3.9 });
  s.hatch(clip(body, d("M212 120C226 150 222 190 212 220H246V110Z")), { angle: 34, gap: 4.4 });
  const rim = ellipse(160, 116, 84, 21);
  s.part(rim, "fjord", { light: [2, 2], shade: false });
  const mouth = ellipse(160, 117, 76, 16.5);
  s.part(mouth, "fjord2", { w: 1.5, light: [0, 0], shade: false });
  s.hatch(clip(mouth, d("M80 96H240V114C200 106 120 106 80 114Z")), { angle: 86, gap: 3.4 });
  const soup = clip(mouth, ellipse(160, 124, 74, 14));
  s.part(soup, "molte", { w: 1.2, light: [0, 0], shade: false });
  for (const [x, y] of [
    [108, 123],
    [130, 129],
    [122, 118],
  ])
    s.part(ellipse(x, y, 6.5, 2.8), "kantarell", { w: 1.1, light: [1, 0.5], shade: false });
  s.group("steam", () => {
    s.stroke(
      2,
      [
        [104, 104],
        [92, 88],
        [104, 70],
        [116, 54],
        [102, 36],
        [98, 26],
      ],
      [
        [112, 102],
        [102, 88],
        [112, 72],
        [125, 54],
        [112, 36],
        [112, 22],
        [122, 16],
        [127, 24],
        [120, 28],
      ],
    );
    s.stroke(
      1.7,
      [
        [132, 96],
        [126, 82],
        [138, 66],
        [146, 48],
        [136, 34],
      ],
      [
        [90, 98],
        [82, 84],
        [88, 68],
        [92, 58],
      ],
    );
  });
  s.group("lid", () => {
    const T = place(198, 92, 24);
    const dome = T(
      d("M-76 4C-70 -20 -34 -38 0 -38C34 -38 70 -20 76 4C76 14 42 22 0 22C-42 22 -76 14 -76 4Z"),
    );
    s.part(dome, "fjord", { depth: [-14, -9], light: [6, 4] });
    s.hatch(clip(dome, T(d("M30 -44C52 -22 52 6 36 26H84V-44Z"))), { angle: 100, gap: 3.9 });
    s.hatch(clip(dome, T(d("M52 -44C64 -22 66 6 54 26H84V-44Z"))), { angle: 44, gap: 4.2 });
    s.add(
      "ink",
      T(
        d(
          brushPath(
            [
              [-74, 6],
              [-40, 15],
              [0, 17.5],
              [40, 15],
              [74, 6],
            ],
            [0.8, 1.5, 1.2],
          ),
        ),
      ),
    );
    s.part(
      T(
        blob(
          [-9, -37],
          [-5, -44],
          [-11, -51],
          [-7, -59],
          [7, -59],
          [11, -51],
          [5, -44],
          [9, -37],
          [0, -34],
        ),
      ),
      "molte",
      { w: 1.8, depth: [-4, -3], light: [2, 2] },
    );
  });
  sprig(s, place(46, 222, 70, 0.9), 36, 9);
  sprig(s, place(58, 222, 112, 0.7), 30, 9);
  return s;
}

function brokenEgg() {
  const s = new Plate();
  s.ground(d("M240 190L314 180L302 208L230 214Z"));
  const white = blob(
    [44, 190],
    [70, 168],
    [108, 160],
    [150, 150],
    [198, 152],
    [236, 164],
    [274, 176],
    [290, 194],
    [266, 210],
    [226, 211],
    [196, 224],
    [150, 219],
    [112, 226],
    [74, 212],
  );
  s.part(white, null);
  s.add("fjord", cut(white, move(white, -5, -6)));
  s.fine(1, [
    [70, 190],
    [98, 178],
    [140, 172],
    [192, 172],
    [232, 182],
    [244, 194],
    [220, 202],
    [180, 210],
    [128, 210],
    [92, 204],
  ]);
  s.group("yolk", () => {
    const yolk = blob(
      [128, 190],
      [136, 172],
      [162, 162],
      [190, 170],
      [202, 188],
      [190, 202],
      [164, 207],
      [138, 203],
    );
    s.part(yolk, "molte", { depth: [-7, -8], light: [4, 3] });
    s.hatch(cut(yolk, move(yolk, -14, -9)), { angle: 40, gap: 3.6 });
    s.add(
      "paper",
      d(
        brushPath(
          [
            [142, 184],
            [148, 175],
            [160, 170],
          ],
          [1, 4, 1],
        ),
      ),
    );
  });
  s.group("shell", () => {
    const shell = (T, seedless) => {
      const jag = [
        [-34, 2],
        [-27, -6],
        [-22, 3],
        [-13, -4],
        [-7, 7],
        [2, -2],
        [9, 6],
        [17, -5],
        [24, 3],
        [34, -2],
      ];
      const front = d(
        `M${jag.map((p) => p.join(" ")).join("L")}C38 26 24 52 0 52C-24 52 -38 28 -34 2Z`,
      );
      const back = d(
        "M-34 2L-30 -9L-22 -6L-14 -15L-4 -10L6 -17L14 -10L24 -13L28 -5L34 -2L24 3L17 -5L9 6L2 -2L-7 7L-13 -4L-22 3L-27 -6Z",
      );
      s.part(T(back), null, { w: 1.5 });
      s.add("fjord", T(back));
      s.hatch(T(back), { angle: seedless, gap: 2.8, reach: 1, vary: 0.2 });
      s.outline(T(back), 1.5);
      const body = T(front);
      s.part(body, "molte", { light: [12, 6], depth: [-10, -8], shade: "molte2" });
      s.hatch(cut(body, move(body, -16, -9)), { angle: 52, gap: 3.6 });
      s.stipple(body, 60, { r: 0.7 });
      s.add(
        "ink",
        T(
          union([
            d(
              brushPath(
                [
                  [-7, 7],
                  [-10, 14],
                  [-6, 20],
                  [-8, 26],
                ],
                [1.2, 0.5],
              ),
            ),
            d(
              brushPath(
                [
                  [-10, 14],
                  [-15, 17],
                ],
                [0.9, 0.4],
              ),
            ),
            d(
              brushPath(
                [
                  [17, -5],
                  [20, 6],
                  [16, 12],
                ],
                [1.2, 0.5],
              ),
            ),
          ]),
        ),
      );
    };
    shell(place(86, 116, -22, 1.06), 60);
    shell(place(236, 134, 74, 0.94), -20);
  });
  for (const [x, y, a] of [
    [134, 142, 10],
    [190, 134, 50],
    [172, 146, 0],
  ])
    s.part(place(x, y, a)(d("M-6 3L-2 -4L6 -1L3 4Z")), "molte", {
      w: 1.3,
      light: [1, 1],
      depth: [-1, -1],
      shade: "molte2",
    });
  return s;
}

function unplugged() {
  const s = new Plate();
  s.ground(d("M190 214L262 210L250 230L176 234Z"));
  // Kjøkkenmaskinen er slått på, men ledningen ligger løs.
  s.group("cord", () =>
    s.stroke(4.6, [
      [222, 200],
      [250, 206],
      [280, 200],
      [296, 184],
      [290, 164],
      [268, 158],
      [250, 168],
      [252, 186],
      [264, 204],
      [270, 214],
    ]),
  );
  const base = blob(
    [56, 206, 1],
    [60, 194],
    [92, 189],
    [150, 188],
    [226, 187],
    [236, 196],
    [236, 212, 1],
    [220, 219],
    [80, 220],
    [58, 216],
  );
  s.part(base, "ert", { depth: [-8, -7] });
  s.fine(1.1, [
    [60, 208],
    [120, 211],
    [232, 206],
  ]);
  const column = d(
    "M184 100C186 140 182 168 176 194C196 200 220 198 232 192C236 160 236 128 230 94Z",
  );
  s.part(column, "ert", { depth: [-14, -2] });
  s.hatch(clip(column, d("M212 94C222 130 220 170 212 200H240V94Z")), { angle: 92, gap: 3.8 });
  // Ballongvispen og bollen.
  s.add(
    "ink",
    d(
      brushPath(
        [
          [122, 98],
          [122, 118],
        ],
        [5],
      ),
    ),
  );
  const whisk = [
    [-20, 0],
    [-10, 0],
    [0, 0],
    [10, 0],
    [20, 0],
  ].map(([x]) =>
    d(
      brushPath(
        [
          [122 + x * 0.12, 114],
          [122 + x, 136],
          [122 + x * 0.9, 160],
          [122, 176],
        ],
        [1.5],
      ),
    ),
  );
  const bowl = d("M76 138C76 172 96 188 122 188C148 188 168 172 168 138Z");
  s.part(ellipse(122, 138, 46, 10), "fjord2", { light: [0, 0], shade: false });
  s.hatch(ellipse(122, 137, 44, 8), { angle: 84, gap: 3.6, reach: 0.9 });
  s.add("ink", clip(union(whisk), d("M60 100H190V142C160 150 90 150 60 142Z")));
  s.part(cut(bowl, ellipse(122, 137, 45.5, 9.6)), "fjord", { depth: [-12, -7], light: [7, 2] });
  s.hatch(
    clip(cut(bowl, ellipse(122, 137, 45.5, 9.6)), d("M142 140C150 160 146 178 134 192H172V136Z")),
    { angle: 78, gap: 3.5 },
  );
  s.fine(1.2, [
    [92, 150],
    [92, 164],
    [100, 176],
  ]);
  s.part(d("M106 186H138L142 193H102Z"), "fjord", { w: 1.5, light: [1, 1] });
  const head = blob(
    [64, 80],
    [70, 60],
    [108, 48],
    [168, 44],
    [222, 50],
    [250, 66],
    [252, 86],
    [232, 100],
    [190, 106],
    [140, 106],
    [90, 102],
    [68, 96],
  );
  s.part(head, "ert", { depth: [-10, -12], light: [6, 6] });
  s.hatch(clip(head, d("M70 90C120 100 200 98 254 76V110H64Z")), { angle: 8, gap: 3.6, vary: 0.5 });
  s.hatch(clip(head, d("M218 44C236 62 236 84 222 106H260V40Z")), { angle: 98, gap: 3.9 });
  s.part(blob([62, 80], [66, 64], [78, 58], [82, 78], [78, 98], [66, 96]), "fjord", {
    w: 1.7,
    light: [2, 2],
    depth: [-3, -3],
  });
  s.add(
    "paper",
    clip(
      head,
      between(
        [
          [78, 76],
          [150, 72],
          [254, 74],
        ],
        [
          [78, 82],
          [150, 78],
          [254, 80],
        ],
      ),
    ),
  );
  s.fine(
    1.1,
    [
      [82, 76],
      [150, 72.5],
      [250, 74],
    ],
    [
      [82, 82],
      [150, 78.5],
      [251, 80],
    ],
  );
  s.part(circle(206, 122, 6.5), "rodbete", { w: 1.6, light: [1.5, 1.5], depth: [-2, -2] });
  s.part(blob([188, 142], [206, 139], [207, 144], [189, 148]), null, { w: 1.3 });
  // Støpselet med to runde pinner.
  s.group("plug", () => {
    const T = place(286, 220, 98, 0.92);
    s.part(T(union(d("M-8 -29h5v18h-5Z"), d("M4 -29h5v18h-5Z"))), "fjord", {
      w: 1.4,
      light: [1, 1],
    });
    s.part(
      T(
        blob(
          [-15, -13, 1],
          [16, -13, 1],
          [16, 0],
          [8, 9],
          [5, 22, 1],
          [-4, 22, 1],
          [-7, 9],
          [-15, 0],
        ),
      ),
      "molte",
      { depth: [-6, -3] },
    );
    s.hatch(T(d("M4 -11H17V2C12 6 8 10 6 20H2Z")), { angle: 80, gap: 3.2 });
    s.add(
      "ink",
      T(
        union([
          d(
            brushPath(
              [
                [-6, 12],
                [6, 12],
              ],
              [1],
            ),
          ),
          d(
            brushPath(
              [
                [-5, 16],
                [5.5, 16],
              ],
              [1],
            ),
          ),
        ]),
      ),
    );
  });
  return s;
}

export const drawings = {
  bagEmpty,
  book,
  noResults,
  calendar,
  fridge,
  pot,
  bagFull,
  brokenEgg,
  unplugged,
};
