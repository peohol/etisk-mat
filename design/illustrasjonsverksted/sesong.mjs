/* Sesongene: råvarer på rekke, som små vignetter og som brede friser. */
import { circle, clip, ellipse, move, resize, turn } from "../ikonverksted/shapes.mjs";
import { apple, carrot, leaf, leafShape, leek, onion, place, Plate } from "./naturhandbok.mjs";
import { blob, brush, union } from "./tegne.mjs";

const FINE = 3;
const still = (shape) => shape;

/** Blad med tenner langs kanten. */
function serrated(length, width, teeth) {
  const side = [];
  for (let i = 0; i < teeth; i++) {
    const t = (i + 0.8) / teeth;
    const reach = width * Math.sin(Math.PI * (0.12 + 0.86 * t)) ** 0.8;
    side.push([-reach, -length * t, 1], [-reach * 0.8, -length * (t + 0.02), 1]);
  }
  return blob(
    [0, 0, 1],
    ...side,
    [0, -length, 1],
    ...side.map(([x, y, k]) => [-x, y, k]).reverse(),
  );
}
const veins = (length, width, pairs) =>
  union(
    brush(
      [
        [0, 0],
        [0, -length * 0.88],
      ],
      3,
      1.2,
    ),
    ...Array.from({ length: pairs }, (_, i) => 0.14 + (0.62 * i) / pairs).flatMap((t) =>
      [-1, 1].map((k) =>
        brush(
          [
            [0, -length * t],
            [k * width * 0.62, -length * (t + 0.17)],
          ],
          2,
          0.9,
        ),
      ),
    ),
  );

export function rhubarb(s, T = still, { length = 120, k = 1 } = {}) {
  const stalk = T(
    blob(
      [-8, 0],
      [-6, -length * 0.5],
      [-4.5, -length],
      [4.5, -length],
      [6, -length * 0.5],
      [9, 0],
      [0, 5],
    ),
  );
  const L = (x) => T(move(resize(x, k, 0, 0), 0, -length + 4));
  const blade = L(
    blob(
      [0, 0, 1],
      [-16, 8],
      [-30, -2],
      [-33, -14],
      [-44, -24],
      [-38, -38],
      [-42, -52],
      [-29, -60],
      [-26, -74],
      [-12, -76],
      [0, -90],
      [12, -77],
      [27, -73],
      [29, -59],
      [42, -50],
      [38, -37],
      [44, -22],
      [33, -13],
      [29, 0],
      [15, 8],
    ),
  );
  s.part(blade, "ert", { dx: 5, dy: 4 });
  s.ink(
    L(
      brush(
        [
          [0, 0],
          [1, -36],
          [0, -70],
        ],
        4.4,
        1.4,
      ),
    ),
    ...[
      [-1, -10, -26, -20],
      [1, -10, 27, -18],
      [-1, -28, -27, -44],
      [1, -28, 27, -42],
      [0, -46, -14, -62],
      [0, -46, 15, -60],
    ].map(([x, y, u, v]) =>
      L(
        brush(
          [
            [x, y],
            [(x + u) / 2, (y + v) / 2 + 2],
            [u, v],
          ],
          2.8,
          1,
        ),
      ),
    ),
  );
  s.part(stalk, "rodbete", { dx: 3.5, dy: 0 });
  s.fine(
    T(
      brush(
        [
          [-1.5, -8],
          [-1, -length * 0.5],
          [-0.5, -length * 0.86],
        ],
        1,
        2.2,
        1,
      ),
    ),
    T(
      brush(
        [
          [3.5, -14],
          [2.5, -length * 0.6],
        ],
        2,
        1,
      ),
    ),
  );
}
export function asparagus(s, T = still, length = 120) {
  s.part(
    T(
      blob(
        [-7.5, 0],
        [-7.5, -length * 0.7],
        [-8, -length * 0.88],
        [0, -length, 1],
        [8, -length * 0.88],
        [7.5, -length * 0.7],
        [7.5, 0],
        [0, 3],
      ),
    ),
    "ert",
    { dx: 5, dy: 0, w: 3.8 },
  );
  s.ink(
    ...[
      [0.3, 1],
      [0.5, -1],
      [0.66, 1],
    ].map(([t, k]) =>
      T(
        brush(
          [
            [k * 6, -length * t + 6],
            [k * 1, -length * t - 1],
            [-k * 1, -length * t - 9],
          ],
          1.2,
          3,
          1.2,
        ),
      ),
    ),
    ...[0.8, 0.87].flatMap((t) =>
      [-1, 1].map((k) =>
        T(
          brush(
            [
              [k * 7, -length * t + 5],
              [k * 2.5, -length * t],
              [0, -length * t - 6],
            ],
            1.2,
            2.6,
            1.2,
          ),
        ),
      ),
    ),
  );
}
export function radish(s, T = still) {
  for (const [a, l] of [
    [-30, 38],
    [26, 40],
    [-2, 48],
  ]) {
    const G = (x) => T(turn(x, a, 0, 0));
    s.part(
      G(blob([0, -4], [-5, -l * 0.4], [-11, -l * 0.7], [0, -l, 1], [11, -l * 0.7], [5, -l * 0.4])),
      "ert",
      { w: FINE, dx: 2.5, dy: 1.5 },
    );
    s.ink(
      G(
        brush(
          [
            [0, 0],
            [0, -l * 0.8],
          ],
          2.4,
          1,
        ),
      ),
    );
  }
  const body = T(
    blob(
      [0, -4],
      [13, 0],
      [18, 13],
      [9, 27],
      [1.5, 35],
      [0, 50, 1],
      [-2.5, 35],
      [-10, 27],
      [-18, 13],
      [-13, 0],
    ),
  );
  s.part(body, "rodbete");
  s.add("paper", clip(body, T(blob([-14, 28], [0, 24], [14, 28], [4, 52], [-4, 52]))));
  s.ink(
    T(
      brush(
        [
          [-2.5, 34],
          [0, 51],
        ],
        3,
        1.6,
      ),
    ),
    T(
      brush(
        [
          [2, 34],
          [0, 51],
        ],
        3,
        1.6,
      ),
    ),
  );
}
/** Ramsløk: brede blad og en ball av hvite stjerner. */
export function ramson(s, T = still) {
  for (const [a, l, w] of [
    [-24, 84, 12],
    [22, 88, 12],
  ]) {
    const G = (x) => T(turn(x, a, 0, 0));
    s.part(G(leafShape(l, w)), "ert", { w: 3.6, dx: 4, dy: 1 });
    s.ink(
      G(
        brush(
          [
            [0, -4],
            [0, -l * 0.86],
          ],
          2.8,
          1,
        ),
      ),
    );
    s.fine(
      G(
        brush(
          [
            [4, -l * 0.2],
            [5.5, -l * 0.5],
            [3, -l * 0.74],
          ],
          1,
          2,
          1,
        ),
      ),
    );
  }
  s.ink(
    T(
      brush(
        [
          [0, 0],
          [2, -50],
          [0, -92],
        ],
        4.4,
        3.4,
      ),
    ),
  );
  const petals = (x, y, r, a) =>
    union(
      Array.from({ length: 6 }, (_, i) =>
        move(turn(leafShape(r, r * 0.34), i * 60 + a, 0, 0), x, y),
      ),
    );
  for (const [x, y, a] of [
    [-14, -104, 10],
    [14, -103, 40],
    [0, -118, 0],
    [0, -98, 24],
  ]) {
    s.part(T(petals(x, y, 13, a)), null, { w: 2.6 });
    s.add("kantarell", T(circle(x, y, 2.8)));
  }
}
export function strawberry(s, T = still, k = 1) {
  const G = (x) => T(resize(x, k, 0, 0));
  s.part(
    G(blob([0, -20], [18, -21], [25, -6], [15, 16], [0, 31], [-15, 16], [-25, -6], [-18, -21])),
    "rodbete",
  );
  s.add(
    "paper",
    G(
      union(
        [
          [-13, -6],
          [0, -4],
          [13, -7],
          [-7, 6],
          [7, 6],
          [0, 17],
          [18, -13],
          [-18, -13],
        ].map(([x, y]) => move(ellipse(0, 0, 1.5, 2.6), x, y)),
      ),
    ),
  );
  const sepal = leafShape(17, 4.6);
  s.part(
    G(
      union(
        [-104, -62, -22, 22, 62, 104].map((a) =>
          move(turn(turn(sepal, 180, 0, 0), a, 0, 0), 0, -21),
        ),
      ),
    ),
    "ert",
    { w: 2.6, dx: 1.5, dy: 1 },
  );
  s.ink(
    G(
      brush(
        [
          [0, -21],
          [1, -31],
          [6, -39],
        ],
        3.4,
        2.4,
      ),
    ),
  );
}
export function strawberryLeaf(s, T = still, k = 1) {
  const G = (x) => T(resize(x, k, 0, 0));
  s.ink(
    G(
      brush(
        [
          [0, 46],
          [-2, 20],
          [0, 0],
        ],
        3.6,
        3,
      ),
    ),
  );
  for (const a of [-72, 72, 0]) {
    const P = (x) => G(turn(x, a, 0, 0));
    s.part(P(serrated(44, 19, 5)), "ert", { w: 3.2, dx: 3.5, dy: 2.5 });
    s.ink(P(veins(44, 19, 3)));
  }
}
export function flower(s, T = still, k = 1) {
  const G = (x) => T(resize(x, k, 0, 0));
  s.part(
    G(union(Array.from({ length: 5 }, (_, i) => turn(ellipse(0, -11, 8, 9.5), i * 72, 0, 0)))),
    null,
    { w: 3 },
  );
  s.part(G(circle(0, 0, 6)), "kantarell", { w: 2.6, dx: 1.5, dy: 1 });
}
export function peaPod(s, T = still) {
  s.part(
    T(
      blob(
        [-62, -8, 1],
        [-34, 10],
        [0, 17],
        [34, 10],
        [64, -10, 1],
        [36, -14],
        [0, -10],
        [-34, -12],
      ),
    ),
    "ert",
  );
  const open = T(
    blob([-50, -5, 1], [-26, 6], [0, 10], [26, 6], [52, -7, 1], [26, -9], [0, -6], [-26, -8]),
  );
  s.add("ink", open);
  [
    [-31, -1.5, 6.5],
    [-16, 1, 8],
    [1, 2, 8.5],
    [18, 0.5, 8],
    [33, -3, 6],
  ].forEach(([x, y, r]) => s.part(T(circle(x, y, r)), "ert", { w: 2.6, dx: 2.5, dy: 2 }));
  s.ink(
    T(
      brush(
        [
          [-62, -8],
          [-70, -14],
          [-73, -22],
        ],
        3.6,
        2.2,
      ),
    ),
    T(
      brush(
        [
          [64, -10],
          [72, -16],
        ],
        2.8,
        1,
      ),
    ),
    T(
      brush(
        [
          [-70, -14],
          [-78, -10],
        ],
        2.4,
        1.2,
      ),
    ),
  );
}
export function chanterelle(s, T = still, k = 1) {
  const G = (x) => T(resize(x, k, 0, 0));
  const body = G(
    blob(
      [-42, -28],
      [-30, -18],
      [-14, 6],
      [-10, 32],
      [-13, 52],
      [0, 57],
      [13, 52],
      [9, 30],
      [14, 6],
      [30, -16],
      [44, -30],
      [20, -30],
      [-10, -28],
    ),
  );
  s.part(body, "kantarell", { dx: 5, dy: 1 });
  s.ink(
    ...[
      [-30, -20, -9, 8, -7, 30],
      [-18, -20, -5, 6, -4, 34],
      [-5, -20, -1, 6, 0, 28],
      [8, -20, 4, 8, 3, 36],
      [20, -21, 8, 6, 6, 30],
      [31, -23, 14, 0, 10, 16],
    ].map(([a, b, c, e, f, g]) =>
      G(
        brush(
          [
            [a, b],
            [c, e],
            [f, g],
          ],
          2.8,
          1.8,
          0.9,
        ),
      ),
    ),
  );
  s.part(
    G(
      blob(
        [-44, -31],
        [-38, -42],
        [-24, -41],
        [-13, -48],
        [2, -43],
        [15, -48],
        [27, -41],
        [40, -42],
        [46, -32],
        [34, -26],
        [20, -29],
        [6, -23],
        [-8, -27],
        [-22, -22],
        [-33, -26],
      ),
    ),
    "molte",
    { dx: 5, dy: 3 },
  );
}
export function beet(s, T = still, { greens = true } = {}) {
  if (greens) {
    for (const [a, l, w] of [
      [-26, 74, 13],
      [24, 78, 14],
      [-2, 92, 15],
    ]) {
      const G = (x) => T(turn(x, a, 0, 0));
      s.part(
        G(
          move(
            blob(
              [0, 2, 1],
              [-w * 0.7, -l * 0.1],
              [-w, -l * 0.22],
              [-w * 0.8, -l * 0.34],
              [-w * 0.95, -l * 0.46],
              [0, -l * 0.72, 1],
              [w * 0.95, -l * 0.46],
              [w * 0.8, -l * 0.34],
              [w, -l * 0.22],
              [w * 0.7, -l * 0.1],
            ),
            0,
            -l * 0.34,
          ),
        ),
        "ert",
        { w: 3.4, dx: 3, dy: 2 },
      );
      s.add(
        "rodbete",
        G(
          brush(
            [
              [0, -6],
              [0, -l * 0.5],
              [0, -l * 0.94],
            ],
            6.5,
            4.4,
            1.6,
          ),
        ),
      );
      s.fine(
        ...[0.5, 0.66].flatMap((t) =>
          [-1, 1].map((k) =>
            G(
              brush(
                [
                  [0, -l * t],
                  [k * w * 0.62, -l * (t + 0.1)],
                ],
                2,
                0.9,
              ),
            ),
          ),
        ),
      );
    }
  }
  s.part(
    T(
      blob(
        [0, -9],
        [18, -8],
        [30, 9],
        [24, 30],
        [8, 43],
        [2, 54],
        [4, 70, 1],
        [-3, 55],
        [-9, 43],
        [-25, 30],
        [-30, 9],
        [-18, -8],
      ),
    ),
    "rodbete",
  );
  s.fine(
    T(
      brush(
        [
          [27, 14],
          [20, 19],
          [11, 20],
        ],
        2.8,
        1,
      ),
    ),
    T(
      brush(
        [
          [-24, 27],
          [-16, 30],
          [-8, 29],
        ],
        2.6,
        1,
      ),
    ),
    T(
      brush(
        [
          [19, 33],
          [12, 35],
          [6, 34],
        ],
        2.4,
        1,
      ),
    ),
  );
}
export function cabbage(s, T = still, k = 1) {
  const G = (x) => T(resize(x, k, 0, 0));
  const outer = [
    [-10, 46],
    [-34, 44],
    [-52, 30],
    [-55, 12],
    [-66, 2],
    [-58, -14],
    [-60, -30],
    [-44, -34],
    [-36, -48],
    [-22, -42],
    [-14, -10],
  ];
  s.part(G(blob(...outer)), "ert", { dx: 4, dy: 3 });
  s.part(G(blob(...outer.map(([x, y]) => [-x, y]).reverse())), "ert", { dx: 6, dy: 3 });
  s.ink(
    G(
      brush(
        [
          [-14, 40],
          [-38, 18],
          [-50, -12],
        ],
        4,
        1.4,
      ),
    ),
    G(
      brush(
        [
          [14, 40],
          [38, 18],
          [50, -12],
        ],
        4,
        1.4,
      ),
    ),
    ...[
      [-30, 26, -48, 22],
      [-40, 10, -56, -2],
      [-36, 18, -38, -6],
      [30, 26, 48, 22],
      [40, 10, 56, -2],
      [36, 18, 38, -6],
    ].map((p) =>
      G(
        brush(
          [
            [p[0], p[1]],
            [p[2], p[3]],
          ],
          2.6,
          1,
        ),
      ),
    ),
  );
  s.part(
    G(
      blob(
        [0, -46],
        [28, -36],
        [40, -8],
        [34, 24],
        [14, 44],
        [-14, 44],
        [-34, 24],
        [-40, -8],
        [-28, -36],
      ),
    ),
    "ert",
    { dx: 9, dy: 6 },
  );
  s.ink(
    G(
      brush(
        [
          [2, 44],
          [6, 10],
          [-4, -24],
        ],
        5,
        3,
        1.2,
      ),
    ),
    ...[
      [4, 28, 20, 14],
      [6, 12, 26, -6],
      [4, -2, 18, -24],
      [4, 24, -16, 14],
      [4, 8, -22, -6],
      [0, -8, -16, -26],
    ].map((p) =>
      G(
        brush(
          [
            [p[0], p[1]],
            [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2 - 1],
            [p[2], p[3]],
          ],
          3,
          1.1,
        ),
      ),
    ),
  );
  s.fine(
    G(
      brush(
        [
          [-30, -34],
          [-8, -30],
          [6, -40],
        ],
        1,
        3,
        1,
      ),
    ),
  );
}
/** Blåbær med krone. */
export function berries(s, T = still) {
  for (const [x, y] of [
    [-13, 0],
    [12, 3],
    [0, -16],
  ]) {
    s.part(T(circle(x, y, 11.5)), "blabaer", { w: 3.2, dx: 3.5, dy: 2.5 });
    s.ink(
      T(
        union(
          [0, 72, 144, 216, 288].map((a) => move(turn(leafShape(5, 1.6), a, 0, 0), x - 1, y - 1)),
        ),
      ),
    );
  }
}

const season = (width, draw) => (Kind) => {
  const s = new Kind();
  s.viewBox = `0 0 ${width} 240`;
  draw(s);
  return s;
};
const small = {
  spring: season(320, (s) => {
    s.ground(214, 214, 40);
    rhubarb(s, place(172, 210, 27), { length: 112, k: 0.96 });
    rhubarb(s, place(130, 210, -25), { length: 110, k: 0.96 });
    rhubarb(s, place(151, 214, 1), { length: 124, k: 1.04 });
    // Hyssing i tre omganger, som linjene i logoen.
    for (const y of [174, 180, 186])
      s.add(
        "kantarell",
        brush(
          [
            [118 + (y - 174) * 0.5, y],
            [151, y + 3],
            [184 - (y - 174) * 0.5, y],
          ],
          3.4,
        ),
      );
    s.ink(
      ...[177, 183].map((y) =>
        brush(
          [
            [120, y],
            [151, y + 3],
            [183, y],
          ],
          1.6,
        ),
      ),
      brush(
        [
          [151, 181],
          [138, 192],
          [134, 202],
        ],
        2.8,
        1.6,
      ),
      brush(
        [
          [151, 181],
          [160, 194],
          [170, 200],
        ],
        2.8,
        1.6,
      ),
    );
    radish(s, place(252, 164, 14, 1.04));
  }),
  summer: season(320, (s) => {
    s.ground(236, 214, 40);
    strawberryLeaf(s, place(112, 92, -14), 1.36);
    strawberryLeaf(s, place(206, 84, 16), 1.26);
    flower(s, place(160, 56), 1.15);
    s.ink(
      brush(
        [
          [160, 74],
          [157, 104],
          [160, 140],
        ],
        3,
        3.6,
      ),
    );
    peaPod(s, place(232, 190, -14, 0.94));
    strawberry(s, place(94, 176, 12), 1.15);
    strawberry(s, place(152, 172, -8), 1.35);
  }),
  autumn: season(320, (s) => {
    s.ground(238, 212, 40);
    leaf(s, place(72, 128, -42), 62, 19);
    leaf(s, place(246, 110, 38), 58, 18);
    chanterelle(s, place(196, 144, 12), 1.15);
    chanterelle(s, place(134, 124, -7), 1.52);
    apple(s, place(238, 186, 0, 1.18));
    chanterelle(s, place(76, 182, -14), 0.72);
  }),
  winter: season(320, (s) => {
    s.ground(250, 216, 36);
    leek(s, place(66, 120, -12, 1.15));
    leek(s, place(100, 124, 6, 1.05));
    beet(s, place(254, 142, 12, 0.98));
    cabbage(s, place(164, 158), 1.15);
  }),
};
const wide = {
  springWide: season(960, (s) => {
    s.ground(860, 214, 56);
    [
      [74, -10, 108, 0.92],
      [122, 8, 122, 1.02],
    ].forEach(([x, a, length, k]) => rhubarb(s, place(x, 210, a), { length, k }));
    radish(s, place(208, 160, -8, 1.05));
    [
      [264, -9, 138],
      [286, 0, 156],
      [308, 8, 142],
    ].forEach(([x, a, l]) => asparagus(s, place(x, 210, a), l));
    s.part(
      blob([254, 170], [286, 175], [320, 170], [321, 180], [286, 186], [253, 180]),
      "rodbete",
      { w: 3.2, dx: 2, dy: 1 },
    );
    ramson(s, place(396, 208, 0, 1.08));
    radish(s, place(470, 164, 10, 0.95));
    [
      [546, -12, 116, 0.96],
      [598, 5, 120, 1.04],
    ].forEach(([x, a, length, k]) => rhubarb(s, place(x, 210, a), { length, k }));
    ramson(s, place(690, 208, 4, 1));
    [
      [768, -5, 148],
      [792, 5, 134],
    ].forEach(([x, a, l]) => asparagus(s, place(x, 210, a), l));
    radish(s, place(856, 160, -6, 1.08));
  }),
  summerWide: season(960, (s) => {
    s.ground(850, 214, 56);
    strawberryLeaf(s, place(88, 100, -8), 1.35);
    strawberry(s, place(150, 172, 10), 1.2);
    peaPod(s, place(238, 184, -8, 1));
    flower(s, place(206, 104), 1.15);
    s.ink(
      brush(
        [
          [206, 122],
          [202, 150],
          [208, 172],
        ],
        3,
        3.6,
      ),
    );
    strawberryLeaf(s, place(338, 96, 10), 1.26);
    strawberry(s, place(334, 176, -10), 1.08);
    strawberry(s, place(388, 168, 12), 1.3);
    berries(s, place(456, 188, 0, 1.15));
    peaPod(s, place(544, 176, 10, 1.06));
    strawberryLeaf(s, place(628, 94, -10), 1.3);
    flower(s, place(552, 98), 1);
    s.ink(
      brush(
        [
          [552, 114],
          [556, 138],
          [550, 160],
        ],
        3,
        3.6,
      ),
    );
    strawberry(s, place(650, 176, -6), 1.25);
    berries(s, place(722, 190, 8, 1.1));
    strawberryLeaf(s, place(796, 100, 12), 1.22);
    strawberry(s, place(788, 178, 8), 1.05);
    peaPod(s, place(880, 182, -12, 0.92));
  }),
  autumnWide: season(960, (s) => {
    s.ground(864, 212, 50);
    leaf(s, place(56, 150, -30), 66, 20);
    chanterelle(s, place(112, 130, -6), 1.42);
    chanterelle(s, place(176, 164, 10), 0.9);
    apple(s, place(246, 180, -6, 1.3));
    s.group("carrot", () => carrot(s, place(318, 112, 6, 1.08)));
    s.group("carrot", () => carrot(s, place(358, 116, -8, 1)));
    berries(s, place(420, 194, 0, 1.1));
    chanterelle(s, place(494, 126, 6), 1.5);
    chanterelle(s, place(564, 162, -12), 0.94);
    leaf(s, place(606, 196, 40), 62, 18);
    onion(s, place(690, 182, 4, 1.25));
    apple(s, place(756, 184, 8, 1.16));
    chanterelle(s, place(834, 134, -5), 1.34);
    leaf(s, place(896, 176, 24), 60, 18);
  }),
  winterWide: season(960, (s) => {
    s.ground(870, 216, 50);
    leek(s, place(70, 124, -8, 1.1));
    leek(s, place(108, 126, 7, 1.08));
    cabbage(s, place(212, 160), 1.12);
    beet(s, place(330, 142, -5, 1.02));
    beet(s, place(394, 150, 8, 0.9));
    onion(s, place(466, 184, -4, 1.2));
    leek(s, place(530, 124, -6, 1.12));
    s.group("carrot", () => carrot(s, place(590, 112, 4, 1.08)));
    cabbage(s, place(700, 158), 1.16);
    beet(s, place(818, 144, 6, 1));
    onion(s, place(890, 186, 6, 1.1));
  }),
};
export const seasons = (Kind) =>
  Object.fromEntries(
    Object.entries({ ...small, ...wide }).map(([name, draw]) => [name, () => draw(Kind)]),
  );
export const drawings = seasons(Plate);
