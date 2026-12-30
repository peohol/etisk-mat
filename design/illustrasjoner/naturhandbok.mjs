/* Motivene, i Naturhåndbok i trykk: samme penn og lys som ikonene, med flate farger. Se formsprak.md. */
import {
  circle,
  clip,
  cut,
  d,
  ellipse,
  flip,
  grow,
  line,
  move,
  rect,
  resize,
  shrink,
  soften,
  turn,
} from "../ikonverksted/shapes.mjs";
import { starShape } from "../ikonverksted/ink.mjs";
import { blob, brush, contour, hatch, Sheet, union, wash } from "./tegne.mjs";

const W = 4.2;
const FINE = 3;

/** Flytter en form som er tegnet rundt origo, på plass. Lyset regnes etterpå, så det alltid kommer fra samme kant. */
export const place =
  (x, y, degrees = 0, k = 1) =>
  (shape) =>
    move(turn(k === 1 ? shape : resize(shape, k, 0, 0), degrees, 0, 0), x, y);
const still = (shape) => shape;

/** Fargen skyggesiden får, som når to farger ligger over hverandre i et trykk. */
const DEEP = {
  fjord: "hav",
  rodbete: "plomme",
  ert: "skog",
  molte: "leire",
  kantarell: "molte",
  paper: "sand",
  blabaer: "ink",
};

/** Arket med vanene til stilen: flat farge, mørkere farge i skyggen, og strek bare på skyggesiden. */
export class Plate extends Sheet {
  part(shape, tone = "paper", { w = W, dx = 5.5 } = {}) {
    this.add(tone, shape);
    // Små deler får bare streken. To skygger på et tannet blad blir uro.
    const depth = Math.min(5.5, dx + 1.5);
    if (w > 3.3 && DEEP[tone]) this.add(DEEP[tone], cut(shape, move(shape, -depth * 1.15, -depth)));
    // Hvitt på lys bunn trenger en tynn strek hele veien. Fargede flater klarer seg uten.
    if (tone === "paper") this.add("ink", cut(grow(shape, 0.7), shrink(shape, 0.7)));
    // Åpningen til slutt fjerner spisse fliser der skyggen begynner.
    const shade = cut(grow(shape, w * 0.2), move(shape, -w * 0.62, -w * 0.62));
    return this.add("ink", grow(shrink(shade, 0.4), 0.4));
  }
  ink(...shapes) {
    return this.add("ink", union(...shapes));
  }
  hatch(shape, options) {
    return this.ink(hatch(shape, { w: 3, tip: 1.1, gap: 7.5, vary: 0.35, ...options }));
  }
  /** Skyggen på underlaget: tre parallelle strøk, som linjene i logoen. */
  ground(x, y, length) {
    return this.group("ground", () =>
      this.ink(
        brush(
          [
            [x, y],
            [x + length, y],
          ],
          3.4,
          2,
        ),
        brush(
          [
            [x + length * 0.22, y + 7],
            [x + length * 1.12, y + 7],
          ],
          3,
          1.6,
        ),
      ),
    );
  }
}

/* ── Råvarer ────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** Et bregneaktig blad: flikene sitter parvis langs stilken. */
function frond(length, spread, pairs) {
  const left = [];
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.5) / pairs;
    const reach = spread * Math.sin(Math.PI * (0.22 + 0.72 * t)) + 2;
    left.push(
      [-reach, -length * (t + 0.42 / pairs)],
      [-reach * 0.38, -length * (t + 0.56 / pairs)],
    );
  }
  const right = left.map(([x, y]) => [-x, y]).reverse();
  return blob([-1.6, 0], ...left, [0, -length * 1.06], ...right, [1.6, 0]);
}
export function carrot(s, T = still, { leaves = true } = {}) {
  if (leaves) {
    for (const [angle, l, w] of [
      [-34, 40, 11],
      [30, 42, 11],
      [-3, 50, 12],
    ]) {
      const blade = T(turn(move(frond(l, w, 4), 0, -2), angle, 0, 0));
      s.part(blade, "ert", { w: FINE, dx: 2.4 });
      s.ink(
        T(
          turn(
            brush(
              [
                [0, -2],
                [0, -l * 0.86],
              ],
              2.6,
              1,
            ),
            angle,
            0,
            0,
          ),
        ),
      );
    }
  }
  s.part(
    T(
      blob(
        [-13, 4],
        [-7, -4],
        [7, -4],
        [13, 4],
        [12, 24],
        [6.5, 56],
        [1, 88],
        [-1.5, 88],
        [-7, 56],
        [-12, 24],
      ),
    ),
    "molte",
  );
  s.ink(
    T(
      brush(
        [
          [-12.5, 14],
          [-7, 16.5],
          [-1, 16],
        ],
        3,
        1,
      ),
    ),
    T(
      brush(
        [
          [11.5, 27],
          [6, 29],
          [1, 28],
        ],
        3,
        1,
      ),
    ),
    T(
      brush(
        [
          [-9, 41],
          [-5, 43],
          [-1, 42],
        ],
        2.8,
        1,
      ),
    ),
    T(
      brush(
        [
          [7, 55],
          [3.5, 56.5],
          [0, 56],
        ],
        2.4,
        1,
      ),
    ),
  );
}
export const eggShape = blob(
  [0, -25],
  [10.5, -17],
  [17.5, -1],
  [13.5, 15],
  [0, 21.5],
  [-13.5, 15],
  [-17.5, -1],
  [-10.5, -17],
);
export function egg(s, T = still) {
  s.part(T(eggShape), "paper", { dx: 13 });
}
export function lemonHalf(s, T = still) {
  s.part(T(circle(0, 0, 23)), "molte", { dx: 0 });
  s.add("paper", T(circle(0, 0, 18.5)));
  const wedge = soften(d("M0 -2.200L6.300 -15.500A16.500 16.500 0 0 0 -6.300 -15.500Z"), 1.4);
  const wedges = Array.from({ length: 8 }, (_, i) => turn(wedge, i * 45 + 12, 0, 0));
  s.add("kantarell", T(union(wedges)));
  s.ink(
    T(
      union(
        wedges.slice(0, 4).map((_, i) =>
          turn(
            brush(
              [
                [3.6, -9],
                [4.8, -13],
              ],
              1.8,
              1,
            ),
            i * 45 + 100,
            0,
            0,
          ),
        ),
      ),
    ),
  );
}
export function tomato(s, T = still, k = 1) {
  const g = (x) => T(resize(x, k, 0, 0));
  s.part(
    g(blob([0, -19], [16, -20], [25, -2], [17, 18], [0, 22], [-17, 18], [-25, -2], [-16, -20])),
    "rodbete",
  );
  const sepal = blob([0, 1.5], [-3.6, -6], [0, -14, 1], [3.6, -6]);
  s.ink(
    g(union([-100, -48, 0, 50, 104].map((a) => move(turn(sepal, a, 0, 0), 0, -15)))),
    g(
      brush(
        [
          [0, -15],
          [1, -22],
          [4, -27],
        ],
        3.4,
        2.4,
      ),
    ),
  );
}
export function apple(s, T = still) {
  s.part(
    T(
      blob(
        [0, -17],
        [12, -21],
        [23, -10],
        [20, 11],
        [8, 21],
        [0, 19],
        [-8, 21],
        [-20, 11],
        [-23, -10],
        [-12, -21],
      ),
    ),
    "ert",
  );
  s.ink(
    T(
      brush(
        [
          [0, -14],
          [1, -22],
          [5, -29],
        ],
        3.4,
        2.4,
      ),
    ),
    T(
      brush(
        [
          [-8, -16.5],
          [0, -13],
          [8, -16.5],
        ],
        1.4,
        3,
        1.4,
      ),
    ),
  );
}
export function onion(s, T = still) {
  s.part(
    T(
      blob(
        [0, -30],
        [4, -20],
        [18, -10],
        [22, 5],
        [10, 19],
        [0, 21],
        [-10, 19],
        [-22, 5],
        [-18, -10],
        [-4, -20],
      ),
    ),
    "molte",
  );
  s.ink(
    T(
      brush(
        [
          [2, -20],
          [10, -8],
          [11, 6],
          [5, 18],
        ],
        1.2,
        2.4,
        1.2,
      ),
    ),
    T(
      brush(
        [
          [-1, -20],
          [-3, -4],
          [-2, 17],
        ],
        1.2,
        2,
        1.2,
      ),
    ),
    T(
      brush(
        [
          [5, -18],
          [17, -6],
          [18, 6],
          [12, 15],
        ],
        1.2,
        2.6,
        1.2,
      ),
    ),
  );
}
/** Purre: rota nederst, bladene i vifte øverst. */
export function leek(s, T = still) {
  const leaf = (points) => s.part(T(blob(...points)), "ert", { w: 3.6 });
  leaf([
    [-8, -4],
    [-19, -34],
    [-34, -58],
    [-40, -74, 1],
    [-24, -66],
    [-8, -42],
    [2, -8],
  ]);
  leaf([
    [8, -4],
    [20, -36],
    [36, -52],
    [48, -58, 1],
    [40, -42],
    [24, -20],
    [6, 2],
  ]);
  leaf([
    [-8, 2],
    [-9, -40],
    [-4, -76],
    [2, -94, 1],
    [9, -74],
    [10, -40],
    [9, 2],
  ]);
  s.ink(
    T(
      brush(
        [
          [0, -4],
          [0, -40],
          [2, -76],
        ],
        2.6,
        1,
      ),
    ),
    T(
      brush(
        [
          [-10, -14],
          [-20, -42],
          [-32, -62],
        ],
        2.4,
        1,
      ),
    ),
    T(
      brush(
        [
          [12, -14],
          [24, -36],
          [38, -50],
        ],
        2.4,
        1,
      ),
    ),
  );
  s.part(T(d("M-10 -6C-4 -12 4 -12 10 -6L11 62C11 70 -11 70 -11 62Z")), "kantarell", {
    dx: 12,
    dy: 0,
  });
  s.ink(
    T(
      brush(
        [
          [-3, -2],
          [-3.5, 54],
        ],
        1,
        2,
      ),
    ),
    T(
      brush(
        [
          [4, 0],
          [4.5, 40],
        ],
        1,
        2,
      ),
    ),
  );
  s.ink(
    ...[-8, -3, 3, 8].map((x) =>
      T(
        brush(
          [
            [x, 68],
            [x * 1.3, 74],
            [x * 1.9, 79],
          ],
          2.6,
          1.2,
        ),
      ),
    ),
  );
}
export function loaf(s, T = still) {
  s.part(
    T(blob([-14, 60], [-17, 0], [-14, -58], [0, -74], [14, -58], [17, 0], [14, 60], [0, 72])),
    "molte",
  );
  for (const y of [-48, -22, 4, 30]) {
    s.add("paper", T(blob([-9, y + 9], [-2, y - 3], [10, y - 8], [4, y + 5])));
    s.ink(
      T(
        brush(
          [
            [-10, y + 10],
            [0, y + 5.5],
            [11, y - 8],
          ],
          1.4,
          3.2,
          1.2,
        ),
      ),
    );
  }
}
export const leafShape = (l, w) => blob([0, 0, 1], [-w, -l * 0.42], [0, -l, 1], [w, -l * 0.42]);
export function leaf(s, T, l = 34, w = 10) {
  const shape = leafShape(l, w);
  s.part(T(shape), "ert", { w: FINE, dx: 3 });
  s.ink(
    T(
      brush(
        [
          [0, 7],
          [0, -l * 0.8],
        ],
        2.8,
        1.1,
      ),
    ),
  );
  const veins = [0.2, 0.4, 0.58].flatMap((t) =>
    [-1, 1].map((k) =>
      brush(
        [
          [0, -l * t],
          [k * w * 0.66, -l * (t + 0.15)],
        ],
        1.8,
        0.9,
      ),
    ),
  );
  s.ink(T(clip(union(veins), shrink(shape, 0.6))));
}

/* ── Nettet ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** Maskene følger formen til posen: `half(v)` er halve bredden fra kanten (0) til bunnen (1). */
function mesh({ cx, top, height, half, sag, strands, lean, w }) {
  const lines = [];
  const point = (u, v) => [
    cx + half(v) * Math.sin((u * Math.PI) / 2),
    top + v * height + sag * Math.cos((u * Math.PI) / 2) * v,
  ];
  for (const k of [1, -1]) {
    for (let i = 0; i < strands; i++) {
      const start = -1 - lean + ((2 + 2 * lean) * (i + 0.5)) / strands;
      const points = [];
      for (let v = 0; v <= 1.001; v += 0.1) {
        const u = k * (start + lean * v);
        if (Math.abs(u) <= 1) points.push(point(u, v));
      }
      if (points.length > 2) lines.push(brush(points, w));
    }
  }
  return union(lines);
}

/* ── Motivene ───────────────────────────────────────────────────────────────────────────────────────────────────── */

function bagEmpty() {
  const s = new Plate();
  // Knaggrekka med tre knagger.
  s.part(rect(56, 22, 208, 24, 5), "molte");
  s.ink(
    brush(
      [
        [70, 31],
        [120, 33],
        [176, 30],
      ],
      1.2,
      2.2,
      1,
    ),
    brush(
      [
        [92, 38],
        [150, 39.5],
        [244, 37],
      ],
      1,
      2.2,
      1.2,
    ),
  );
  for (const x of [92, 228]) s.part(circle(x, 35, 8), "kantarell", { w: 3.6, dx: 3 });
  const half = (v) =>
    15 + 34 * Math.sin(Math.min(1, v * 0.86) * Math.PI * 0.62) ** 1.6 * (1 - 0.42 * v ** 5);
  const bag = blob(
    [143, 104],
    [160, 108],
    [177, 104],
    [189, 126],
    [204, 158],
    [207, 188],
    [190, 208],
    [160, 214],
    [130, 208],
    [113, 188],
    [116, 158],
    [131, 126],
  );
  s.group("bag", () => {
    s.ink(line("M147 106C140 84 150 58 156 36", W), line("M173 106C182 84 172 58 164 36", W));
    s.add("paper", bag);
    leaf(s, place(150, 203, 62, 1.05), 38, 11);
    s.ink(
      clip(
        mesh({
          cx: 160,
          top: 104,
          height: 104,
          half: (v) => half(v) * 1.02,
          sag: 6,
          strands: 9,
          lean: 1.2,
          w: 2.3,
        }),
        bag,
      ),
      contour(bag, W * 0.86),
    );
    s.part(
      blob([140, 100], [160, 105], [180, 100], [181, 109], [160, 114], [139, 109]),
      "rodbete",
      { w: 3.4, dx: 2 },
    );
  });
  s.part(circle(160, 35, 9), "kantarell", { w: 3.6, dx: 3 });
  // Kvitteringen som falt ut.
  s.group("receipt", () => {
    const slip = d(
      "M236 140C246 150 258 146 268 152L262 204L256.500 199.500L250.500 206L245 200.500L239 207L233 201L227.500 206C229 184 228 160 236 140Z",
    );
    s.part(slip, "paper", { w: 3.4 });
    s.ink(
      brush(
        [
          [240, 157],
          [259, 161],
        ],
        2.4,
        1.4,
      ),
      brush(
        [
          [238.5, 167],
          [257, 171],
        ],
        2.4,
        1.4,
      ),
      brush(
        [
          [237, 177],
          [248, 179.5],
        ],
        2.4,
        1.4,
      ),
      brush(
        [
          [236, 189],
          [255, 192],
        ],
        3.6,
        3,
      ),
    );
  });
  return s;
}

function bagFull() {
  const s = new Plate();
  const bag = blob(
    [98, 118],
    [160, 126],
    [222, 118],
    [243, 148],
    [245, 180],
    [226, 208],
    [160, 217],
    [94, 208],
    [75, 180],
    [77, 148],
  );
  s.ground(236, 211, 40);
  s.group("bag", () => {
    s.ink(line("M116 118C104 34 216 34 204 118", W * 1.1));
    leek(s, place(112, 96, -20, 0.92));
    loaf(s, place(212, 92, 24, 0.94));
    carrot(s, place(160, 98, 4, 1.1));
    s.add("paper", bag);
    apple(s, place(204, 150, 10));
    onion(s, place(112, 158, -8, 1.06));
    tomato(s, place(158, 166), 1.12);
    lemonHalf(s, place(212, 187, 0, 0.86));
    tomato(s, place(110, 192), 0.62);
    const half = (v) =>
      60 +
      26 * Math.sin(Math.min(1, v * 1.5) * Math.PI * 0.5) -
      26 * Math.max(0, v - 0.66) ** 2 * 8;
    s.ink(
      clip(
        mesh({ cx: 160, top: 116, height: 96, half, sag: 8, strands: 11, lean: 0.9, w: 2.6 }),
        bag,
      ),
      contour(bag, W * 1.05),
    );
    s.part(blob([96, 111], [160, 120], [224, 111], [226, 122], [160, 131], [94, 122]), "rodbete", {
      w: 3.8,
      dx: 2,
      dy: 2,
    });
    s.ink(line("M112 124C92 -4 228 -4 208 124", W * 1.25));
  });
  return s;
}

function book() {
  const s = new Plate();
  s.ground(272, 196, 26);
  const cover = d(
    "M30 70C80 56 126 62 160 78C194 62 240 56 290 70V204C240 194 196 198 160 215C124 198 80 194 30 204Z",
  );
  s.part(cover, "rodbete");
  // Bladene ligger i bunke på hver side av ryggen.
  for (const k of [still, (x) => flip(x, 160)]) {
    for (const y of [12, 6])
      s.part(
        k(
          d(
            `M${44 - y / 2} ${46 + y}C90 ${36 + y} 130 ${42 + y} 160 ${60 + y}V${192 + y}C128 ${176 + y} 90 ${172 + y} ${44 - y / 2} ${180 + y}Z`,
          ),
        ),
        "paper",
        { w: 2.8 },
      );
  }
  const page = d("M44 46C90 36 130 42 160 60V192C128 176 90 172 44 180Z");
  s.part(page, "paper");
  s.part(flip(page, 160), "kantarell", { dx: 9 });
  s.hatch(d("M146 54L160 60V192L146 184Z"), {
    angle: 82,
    gap: 4.6,
    w: 2,
    tip: 1,
    reach: 0.8,
    vary: 0.5,
  });
  // Venstre side: en liten plansje. Høyre side: en oppskrift, og en tom plass der stjernen skulle stått.
  leaf(s, place(98, 154, 10, 1.3), 60, 17);
  s.ink(
    ...[
      [116, 262],
      [130, 264],
      [144, 254],
      [158, 236],
    ].map(([y, x]) =>
      brush(
        [
          [180, y],
          [180 + (x - 180) / 2, y - 8 - (x - 180) * 0.05],
          [x, y - 14],
        ],
        3,
        2,
      ),
    ),
  );
  const gap = starShape(240, 73, 16);
  s.add("paper", gap);
  s.add("ink", contour(gap, 2.6));
  // Bokmerket som ligger løst foran.
  s.group("bookmark", () => {
    const T = place(218, 204, -72);
    const ribbon = d("M-13 -46H13V46L0 34L-13 46Z");
    const star = starShape(0, -24, 10.5);
    s.add("paper", T(ribbon));
    s.add("fjord", T(cut(wash(ribbon, 4, 2), star)));
    s.ink(T(contour(ribbon, W * 0.9)), contour(T(star), 2.6));
  });
  return s;
}

function noResults() {
  const s = new Plate();
  s.ground(238, 208, 34);
  const board = place(150, 150, -7);
  const plank = soften(d("M-122 -46H92C104 -46 104 46 92 46H-122Z"), 11);
  const grip = d("M88 -17H132C150 -17 150 17 132 17H88Z");
  s.part(board(move(union(plank, grip), 0, 9)), "molte", { dx: 0 });
  s.part(board(union(plank, grip)), "kantarell");
  s.part(board(circle(130, 0, 6.5)), "paper", { w: 3.2 });
  s.ink(
    board(
      brush(
        [
          [-108, -28],
          [-60, -31],
          [-14, -27],
        ],
        1.2,
        2.6,
        1,
      ),
    ),
    board(
      brush(
        [
          [-112, 28],
          [-50, 32],
          [20, 28],
          [70, 31],
        ],
        1,
        2.6,
        2,
        1,
      ),
    ),
    board(
      brush(
        [
          [-110, 14],
          [-84, 16],
          [-64, 13],
        ],
        1,
        2.2,
        1,
      ),
    ),
    board(
      brush(
        [
          [60, -26],
          [82, -24],
          [104, -8],
        ],
        1,
        2.2,
        1,
      ),
    ),
  );
  const crumb = (x, y, k, a) =>
    s.part(place(x, y, a, k)(soften(d("M-6 -2L-2 -7L5 -5L7 2L1 6L-5 4Z"), 1.5)), "molte", {
      w: 2.6,
      dx: 1.5,
      dy: 1.5,
    });
  [
    [62, 176, 0.9, 0],
    [82, 190, 0.6, 40],
    [206, 172, 0.8, 20],
    [222, 154, 0.55, 80],
    [190, 186, 0.55, 10],
    [50, 154, 0.5, 60],
  ].forEach((c) => crumb(...c));
  s.group("lens", () => {
    // Håndtaket ligger over kanten på fjøla.
    const T = place(128, 104, 0);
    const grip2 = turn(d("M-10 66H10L12 128C12 140 -12 140 -12 128Z"), -52, 0, 0);
    s.part(T(turn(rect(-6, 56, 12, 16, 2), -52, 0, 0)), "molte", { w: 3.6 });
    s.part(T(grip2), "rodbete");
    s.ink(
      T(
        turn(
          brush(
            [
              [4, 84],
              [5, 124],
            ],
            2,
            3,
          ),
          -52,
          0,
          0,
        ),
      ),
    );
    const glass = T(circle(0, 0, 50));
    s.part(T(circle(0, 0, 60)), "ink", { dx: 0 });
    s.add("paper", glass);
    s.add("kantarell", clip(glass, move(glass, 6, 5)));
    s.ink(
      clip(
        glass,
        union(
          T(
            brush(
              [
                [-50, 30],
                [-10, 37],
                [50, 24],
              ],
              1.5,
              4,
              1.5,
            ),
          ),
          T(
            brush(
              [
                [-50, -16],
                [0, -27],
                [50, -32],
              ],
              1.5,
              4,
              1.5,
            ),
          ),
        ),
      ),
    );
    // En eneste smule, forstørret til en kampestein.
    const boulder = T(
      soften(
        d(
          "M-32 6L-26 -9L-17 -11L-12 -26L5 -21L13 -27L26 -15L24 -4L33 9L22 25L9 22L-3 31L-18 21L-29 21Z",
        ),
        2,
      ),
    );
    s.part(boulder, "molte", { w: 3.8 });
    s.hatch(clip(boulder, T(d("M8 -30H40V40H-6C10 24 14 0 8 -30Z"))), {
      angle: 118,
      gap: 6,
      w: 2.6,
      reach: 0.8,
      flip: true,
    });
    s.ink(
      ...[
        [-13, 0, 4, 2.6, -20],
        [2, -12, 3.2, 2.2, 10],
        [-6, 14, 2.6, 1.8, 0],
        [4, 4, 2.2, 1.6, 30],
      ].map(([x, y, rx, ry, a]) => T(move(turn(ellipse(0, 0, rx, ry), a, 0, 0), x, y))),
    );
    s.ink(
      T(
        brush(
          [
            [-39, -8],
            [-34, -23],
            [-22, -35],
          ],
          1.4,
          4,
          1.4,
        ),
      ),
    );
  });
  return s;
}

function calendar() {
  const s = new Plate();
  const T = place(160, 122, -5);
  s.part(T(rect(-116, -92, 232, 184, 8)), "kantarell", { dx: 5 });
  s.part(T(d("M-108 -92H108A8 8 0 0 1 116 -84V-54H-116V-84A8 8 0 0 1 -108 -92Z")), "rodbete");
  const grid = [];
  for (let x = -77; x < 100; x += 38.7)
    grid.push(
      T(
        brush(
          [
            [x, -48],
            [x, 86],
          ],
          2,
          2.6,
        ),
      ),
    );
  for (const y of [-19, 17, 53])
    grid.push(
      T(
        brush(
          [
            [-110, y],
            [110, y],
          ],
          2,
          2.6,
        ),
      ),
    );
  s.ink(...grid);
  for (const x of [-62, 62]) {
    s.part(T(circle(x, -72, 7)), "paper", { w: 3 });
    s.ink(T(line(`M${x} -72C${x - 12} -92 ${x - 3} -106 ${x + 4} -98`, 4.6)));
  }
  // Kalenderen er kuvertbrikke: tallerkenen står der middagen skulle stått.
  s.group("plate", () => {
    s.part(T(circle(2, 24, 62)), "fjord", { dx: 5 });
    s.part(T(circle(2, 24, 41)), "paper", { w: 3.4 });
    s.hatch(T(clip(circle(2, 24, 38), d("M12 70C34 52 40 30 36 -4H60V80Z"))), {
      angle: 140,
      gap: 6,
      w: 2.4,
      reach: 0.9,
      flip: true,
    });
  });
  const fork = d(
    "M-93 -22V8C-93 16 -88.500 19 -85.500 20.500L-87 76C-87 81 -77 81 -77 76L-78.500 20.500C-75.500 19 -71 16 -71 8V-22C-71 -25 -75.500 -25 -75.500 -22V2H-79.800V-22C-79.800 -25 -84.200 -25 -84.200 -22V2H-88.500V-22C-88.500 -25 -93 -25 -93 -22Z",
  );
  s.part(T(fork), "molte", { w: 3, dx: 2 });
  s.part(
    T(
      d(
        "M81 80C79 81 77 80 77 77V-20C77 -25 80 -27 83 -25C92 -16 96 2 94 26H87V77C87 80 84 81 81 80Z",
      ),
    ),
    "molte",
    { w: 3, dx: 2 },
  );
  return s;
}

function fridge() {
  const s = new Plate();
  s.ground(252, 220, 26);
  s.ink(
    ...[92, 176].map((x) =>
      brush(
        [
          [x, 212],
          [x, 221],
        ],
        7,
        6,
      ),
    ),
  );
  const box = rect(76, 14, 122, 200, 16);
  s.part(box, "fjord");
  const inner = rect(88, 27, 98, 174, 8);
  s.part(inner, "kantarell", { dx: 70, w: 3.4 });
  s.ink(
    brush(
      [
        [179, 40],
        [179.5, 76],
      ],
      1.2,
      3,
      1.2,
    ),
    brush(
      [
        [179, 94],
        [179.5, 132],
      ],
      1.2,
      3,
      1.2,
    ),
    brush(
      [
        [172, 100],
        [172.5, 128],
      ],
      1,
      2.2,
      1,
    ),
  );
  for (const y of [84, 140])
    s.ink(
      brush(
        [
          [88, y],
          [186, y],
        ],
        3.6,
      ),
    );
  // Døra står åpen mot oss.
  const door = soften(
    d("M196 16L266 32C272 34 274 38 274 43V214C274 220 270 222 265 221L196 212Z"),
    3,
  );
  s.part(door, "fjord");
  s.part(soften(d("M207 34L258 45V205L207 199Z"), 4), "paper", { w: 3 });
  s.ink(
    brush(
      [
        [207, 96],
        [258, 101],
      ],
      3.2,
    ),
    brush(
      [
        [207, 156],
        [258, 161],
      ],
      3.2,
    ),
  );
  s.part(
    d("M224 156V134C224 128 228 127 228 121V112H242V122C242 128 246 129 246 136V159Z"),
    "paper",
    {
      w: 3.2,
    },
  );
  s.add("fjord", d("M226 142L244.500 144V157L226 155Z"));
  s.part(d("M226 106H244V113H226Z"), "rodbete", { w: 2.8, dx: 2 });
  egg(s, place(118, 63.5, 0, 0.88));
  lemonHalf(s, place(140, 117, 0, 0.94));
  s.group("carrot", () => carrot(s, place(106, 186, -84, 0.9)));
  return s;
}

function pot() {
  const s = new Plate();
  s.ground(236, 222, 40);
  // Bordskåneren: gryta er tatt av plata.
  s.part(rect(80, 210, 160, 13, 6), "molte", { dx: 4 });
  s.ink(
    ...[104, 132, 160, 188, 214].map((x) =>
      brush(
        [
          [x, 213],
          [x + 4, 220],
        ],
        2.4,
        1.4,
      ),
    ),
  );
  for (const k of [still, (x) => flip(x, 160)]) {
    s.part(k(d("M80 146H62C44 146 44 176 62 176H80V166H64C57 166 57 156 64 156H80Z")), "molte", {
      w: 3.8,
      dx: 2,
      dy: 2,
    });
  }
  const body = d("M76 126V184C76 202 92 211 112 211H208C228 211 244 202 244 184V126Z");
  s.part(body, "fjord", { dx: 8 });
  s.add("paper", clip(body, d("M70 180C110 192 210 192 250 180V188C210 200 110 200 70 188Z")));
  s.ink(
    brush(
      [
        [78, 181],
        [118, 188.5],
        [202, 188.5],
        [242, 181],
      ],
      2,
      3,
    ),
    brush(
      [
        [78, 189],
        [118, 196.5],
        [202, 196.5],
        [241, 189],
      ],
      2,
      3,
    ),
  );
  s.hatch(clip(body, d("M206 130H246V180L200 186Z")), { angle: 90, gap: 9, w: 3.2, reach: 0.9 });
  s.part(ellipse(160, 125, 85, 16), "paper");
  s.add("rodbete", clip(ellipse(162, 130, 75, 11), ellipse(160, 126, 78, 11.5)));
  s.ink(contour(ellipse(160, 126, 77, 11), 3));
  // Dampen er tre parallelle linjer med myke svinger, som i logoen.
  s.group("steam", () =>
    s.add(
      "fjord",
      union(
        [
          [88, 106, 2],
          [112, 96, 3],
          [136, 62, 2],
        ].map(([x, y, turns]) =>
          line(
            `M${x} ${y}c-9-8-9-14 0-22${"s9-14 0-22".repeat(turns - 1).replace("0-22s9", "0-22s-9")}`,
            8.5,
          ),
        ),
      ),
    ),
  );
  // Lokket ligger på skrå over kanten.
  s.group("lid", () => {
    const T = place(204, 106, 19, 0.96);
    s.part(
      T(d("M-74 0C-68 -36 -34 -47 0 -47C34 -47 68 -36 74 0C74 9 40 15 0 15C-40 15 -74 9 -74 0Z")),
      "fjord",
      { dx: 9 },
    );
    s.ink(
      T(
        brush(
          [
            [-71, 0],
            [-36, 8],
            [0, 9.5],
            [36, 8],
            [71, 0],
          ],
          1.8,
          3.4,
          2.6,
        ),
      ),
    );
    s.part(
      T(
        d(
          "M-10 -48C-10 -53 -6 -52 -6 -57C-16 -61 -13 -72 0 -72C13 -72 16 -61 6 -57C6 -52 10 -53 10 -48Z",
        ),
      ),
      "molte",
      { w: 3.6, dx: 3 },
    );
    s.hatch(
      T(
        clip(
          d("M-74 0C-68 -36 -34 -47 0 -47C34 -47 68 -36 74 0Z"),
          d("M26 -50H80V0H40C44 -20 38 -34 26 -50Z"),
        ),
      ),
      { angle: 58, gap: 8, w: 3, reach: 0.8, flip: true },
    );
  });
  return s;
}

function brokenEgg() {
  const s = new Plate();
  // Eggeglasset står klart. Egget traff ikke.
  s.ground(112, 170, 22);
  s.part(
    d(
      "M52 160C54 148 74 148 74 134H100C100 148 120 148 122 160C122 168 106 171 87 171C68 171 52 168 52 160Z",
    ),
    "fjord",
    { dx: 5 },
  );
  const cup = d("M46 82H128C128 122 112 140 87 140C62 140 46 122 46 82Z");
  s.part(cup, "fjord", { dx: 7 });
  s.add("paper", clip(cup, d("M40 100C70 108 104 108 134 100V110C104 118 70 118 40 110Z")));
  s.ink(
    brush(
      [
        [49, 101],
        [70, 105.5],
        [104, 105.5],
        [125, 101],
      ],
      1.8,
      3,
    ),
    brush(
      [
        [51, 111],
        [70, 115.5],
        [104, 115.5],
        [122, 111],
      ],
      1.8,
      3,
    ),
  );
  s.part(ellipse(87, 82, 41, 10), "paper");
  s.add("fjord", clip(ellipse(90, 85, 34, 6.5), ellipse(87, 83, 35, 7)));
  const white = blob(
    [112, 194],
    [140, 172],
    [172, 168],
    [196, 156],
    [232, 158],
    [252, 170],
    [282, 172],
    [296, 188],
    [280, 202],
    [250, 206],
    [232, 220],
    [204, 214],
    [172, 224],
    [146, 212],
    [122, 210],
  );
  s.part(white, "paper");
  s.hatch(clip(white, d("M206 212C240 206 262 196 292 176V230H190Z")), {
    angle: -14,
    gap: 5.5,
    w: 2.2,
    reach: 0.75,
    flip: true,
    vary: 0.6,
  });
  s.group("yolk", () => {
    s.part(
      blob(
        [176, 188],
        [184, 175],
        [208, 168],
        [232, 175],
        [240, 188],
        [230, 200],
        [208, 205],
        [186, 200],
      ),
      "molte",
      { dx: 5 },
    );
    s.add(
      "paper",
      brush(
        [
          [190, 185],
          [196, 178.5],
          [207, 175.5],
        ],
        1.5,
        4.5,
        1.5,
      ),
    );
  });
  s.group("shell", () => {
    // Skallet er sprukket i en sikksakk. Innsiden er mørk.
    const jag = [
      [-23, 0],
      [-15, -4],
      [-10, 5],
      [-2, -3],
      [4, 6],
      [11, -3],
      [16, 4],
      [23, 0],
    ];
    const open = `M${jag.map((p) => p.join(" ")).join("L")}`;
    const half = d(`${open}C25 24 14 38 0 38C-14 38 -25 24 -23 0Z`);
    const back = d("M-23 0C-20 -10 20 -10 23 0L16 4L11 -3L4 6L-2 -3L-10 5L-15 -4Z");
    const A = place(263, 138, 62, 1.1);
    s.add("ink", A(back));
    s.part(A(half), "kantarell", { dx: 6 });
    const B = place(146, 164, -24, 0.95);
    s.add("ink", B(back));
    s.part(B(half), "kantarell", { dx: 7 });
    s.part(place(204, 146, 30)(soften(d("M-7 4L-2 -6L8 1Z"), 1)), "kantarell", {
      w: 2.8,
      dx: 1.5,
      dy: 1,
    });
  });
  return s;
}

function unplugged() {
  const s = new Plate();
  // Stikkontakten er for langt unna.
  s.part(rect(238, 26, 56, 56, 9), "paper", { w: 3.8 });
  s.part(circle(266, 54, 19), "fjord", { w: 3.4, dx: 3 });
  s.ink(circle(259, 54, 3), circle(273, 54, 3));
  // Ledningen har logoens rytme: tre parallelle linjer og to U-svinger.
  s.group("cord", () => s.ink(line("M172 202H262a13 13 0 0 0 0-26H220a13 13 0 0 1 0-26H238", 5)));
  s.ground(150, 216, 34);
  s.ink(
    ...[56, 156].map((x) =>
      brush(
        [
          [x, 206],
          [x, 215],
        ],
        10,
        8,
      ),
    ),
  );
  const body = d("M34 206V126C34 88 52 78 82 78H132C162 78 180 88 180 126V206Z");
  // Brødskivene
  for (const [x, y] of [
    [92, 58],
    [122, 50],
  ]) {
    s.part(
      place(
        x,
        y,
      )(
        blob(
          [-26, 40, 1],
          [-26, 2],
          [-33, -12],
          [-22, -25],
          [0, -27],
          [22, -25],
          [33, -12],
          [26, 2],
          [26, 40, 1],
        ),
      ),
      "molte",
      { dx: 4 },
    );
    s.add(
      "kantarell",
      place(
        x + 1.5,
        y + 3,
      )(
        blob(
          [-20, 40, 1],
          [-20, 0],
          [-25, -11],
          [-17, -18],
          [0, -19],
          [17, -18],
          [25, -11],
          [20, 0],
          [20, 40, 1],
        ),
      ),
    );
  }
  s.part(body, "rodbete", { dx: 9 });
  s.ink(
    brush(
      [
        [48, 96],
        [107, 90],
        [166, 96],
      ],
      2,
      4.4,
      2,
    ),
  );
  s.add("paper", clip(body, rect(30, 180, 160, 12)));
  s.ink(
    brush(
      [
        [36, 180],
        [178, 180],
      ],
      2.4,
      3,
    ),
    brush(
      [
        [36, 192],
        [178, 192],
      ],
      2.4,
      3,
    ),
  );
  s.hatch(clip(body, d("M140 108H180V178H132Z")), { angle: 90, gap: 9, w: 3.2, reach: 0.9 });
  s.part(rect(56, 124, 12, 40, 6), "paper", { w: 3 });
  s.part(rect(50, 130, 24, 11, 4), "fjord", { w: 3, dx: 2 });
  // Støpselet
  s.group("plug", () => {
    const T = place(258, 150, 90);
    s.ink(T(line("M-5 -32V-17M5 -32V-17", 5)));
    s.part(T(d("M-16 -18H16V-4C16 8 9 13 5 15V24H-5V15C-9 13 -16 8 -16 -4Z")), "molte", {
      w: 3.8,
      dx: 3,
      dy: 3,
    });
  });
  return s;
}

/** Motivene i den utgaven av plata man ber om. D bruker de samme tegningene med en annen trykkmåte. */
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
