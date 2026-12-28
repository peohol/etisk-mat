/* Resten av motivene i appen, fra menyen og oppskriftssiden til redaksjonens verktøy.
 * Samme penn og farger som i icons.mjs. */
import {
  circle,
  clip,
  cut,
  d,
  ellipse,
  grow,
  join,
  line,
  move,
  pen,
  rect,
  shrink,
  soften,
  turn,
} from "./shapes.mjs";
import { arc, both, contour, pens, starShape, wash, weight } from "./ink.mjs";

const GAP = 1.5;
/** Legger noe foran resten, med en smal, lys kant rundt som på et trykk. */
const behind = (shape, front, gap = GAP) => cut(shape, grow(front, gap));

/** Laftet hytte med torvtak. */
function home(small) {
  const p = weight(small);
  const walls = d("M9 24L24 11L39 24V43.4H9Z");
  const roof = d("M24 5.2L45 23.4L41.8 27.4L24 12.2L6.2 27.4L3 23.4Z");
  const door = rect(19.6, 28.6, 8.8, 14.8, 0.6);
  const logs = small
    ? []
    : [28.6, 33.4, 38.2].map((y) => both(pens([[[6.4, y, 17, y], 2.4, 1.1]])));
  const grass = small
    ? []
    : both(
        pens([
          [[20.4, 8, 19.4, 4], 1.7, 0.8],
          [[15.4, 12.4, 13.6, 8.6], 1.7, 0.8],
          [[10.2, 16.8, 8, 13.6], 1.7, 0.8],
        ]),
      );
  return [
    ["kantarell", cut(wash(walls, 2.6, 1), grow(roof, 0.6))],
    ["ert", wash(roof, 1.6, 1.2)],
    [
      "ink",
      join(
        contour(roof, p, 0.9),
        cut(contour(walls, p), roof),
        ...logs,
        grass.length === 0 ? contour(door, p, 0.7) : join(grass, contour(door, p, 0.7)),
      ),
    ],
    ["rodbete", shrink(door, small ? 0.6 : 0.9)],
  ];
}

/** Lupe med treskaft. */
function search(small) {
  const p = weight(small);
  const lens = circle(19.4, 19.4, 14.4);
  const handle = line("M33.6 33.6L42.4 42.4", 6.4);
  const collar = pen([29.6, 29.6, 33, 33], 3.4, 3.4);
  const glint = small ? [] : [arc(19.4, 19.4, 9.6, 178, 258, 0.9, 2)];
  return [
    ["fjord", wash(lens, 3.6, 3.4)],
    ["molte", handle],
    ["ink", join(contour(lens, p, small ? 1.1 : 1.2), contour(handle, p, 0.85), collar, ...glint)],
  ];
}

/** Skålvekt: et eple mot et lodd. */
function scoring(small) {
  const p = weight(small);
  const pan = d("M2.8 29H19.2C18.8 34.4 15.4 37 11 37C6.6 37 3.2 34.4 2.8 29Z");
  const pans = both(pan);
  const strings = both(
    pens([
      [[11, 13.6, 4.2, 28.6], 1.5 * p.k, 1.1 * p.k],
      [[11, 13.6, 17.8, 28.6], 1.5 * p.k, 1.1 * p.k],
    ]),
  );
  const frame = join(
    pens(
      [
        [[24, 7, 24, 43], 2.4, 3.6],
        [[14.6, 44, 33.4, 44], 3, 3],
        [[24, 11, 18, 10.6, 14, 11.4, 10.4, 13.4], 3, 2],
        [[24, 11, 30, 10.6, 34, 11.4, 37.6, 13.4], 3, 2],
      ],
      1,
    ),
    circle(24, 6, 2.8),
  );
  const apple = circle(11, 25, 4.2);
  const weightPiece = d("M33.6 29.2L34.6 22.6H39.4L40.4 29.2Z");
  return [
    ["kantarell", wash(pans, 1.4, 1.2)],
    ["rodbete", small ? circle(11, 25.4, 4) : apple],
    ["molte", weightPiece],
    [
      "ink",
      join(
        contour(pans, p, 0.9),
        small
          ? cut(strings, join(grow(apple, 0.6), grow(weightPiece, 0.6)))
          : cut(strings, join(grow(apple, 0.8), grow(weightPiece, 0.8))),
        frame,
      ),
    ],
  ];
}

/** Dokument med lakksegl. */
function sources(small) {
  const p = weight(small);
  const page = d("M8 3.8H28.6L37.6 12.8V43.6H8Z");
  const fold = pens([
    [[28.4, 4.4, 28.4, 13], 1.6 * p.k, 2 * p.k],
    [[28.4, 13, 37, 13], 2 * p.k, 1.6 * p.k],
  ]);
  const seal = join(circle(34.6, 32.6, 8.4), d("M29.6 36L28.4 47L34.6 43.4L40.8 47L39.6 36Z"));
  const check = join(
    pen([30.8, 32.8, 33.6, 35.8], 1.6, 2.4),
    pen([33.6, 35.8, 38.8, 29.6], 2.4, 1.6),
  );
  const text = small
    ? [pen([14, 20.6, 28, 20.6], 2.6, 2), pen([14, 29, 22, 29], 2.6, 2)]
    : [
        [12.6, 23],
        [19, 31.6],
        [24, 25],
        [29, 22.4],
        [34, 21.6],
      ].map(([y, x]) => pen([13.4, y, x, y], 1.8, 1));
  return [
    ["kantarell", behind(wash(page, 2.8, 2.2), seal)],
    ["rodbete", cut(seal, check)],
    ["ink", join(behind(join(contour(page, p), fold, ...text), seal, 0.6), contour(seal, p, 0.75))],
  ];
}

/** Person i strikkegenser med rundfelling. */
function user(small) {
  const p = weight(small);
  const torso = d("M4.8 44.4C5.2 34.4 11 28.4 18.4 27H29.6C37 28.4 42.8 34.4 43.2 44.4Z");
  const face = ellipse(24, 14.4, 7.6, 9);
  const hair = cut(
    move(ellipse(24, 12, 9.4, 9.8), 0, 0.2),
    d("M15.6 14.4C20.4 13.8 25 11.8 27.4 8.6C28.6 11 30.4 12.6 32.4 13.2V30H15.6Z"),
  );
  const neck = both(pen([20.4, 22.4, 20, 27.4], 2, 2.4));
  const yoke = small
    ? []
    : [
        pen([13, 34.2, 18.6, 38, 29.4, 38, 35, 34.2], 1.5, 1.5),
        pens(
          [
            [15.2, 31.2, 16.6, 33.4],
            [19.6, 32.2, 20.4, 34.8],
            [24, 32.6, 24, 35.2],
            [28.4, 32.2, 27.6, 34.8],
            [32.8, 31.2, 31.4, 33.4],
          ].map((stitch) => [stitch, 1.7, 1]),
        ),
      ];
  return [
    ["fjord", wash(torso, 2.8, 2)],
    ["kantarell", face],
    ["ink", join(contour(torso, p), contour(face, p, 0.75), hair, neck, ...yoke)],
  ];
}

/** Snakkeboble med stjerne: hva andre synes. */
function ratings(small) {
  const p = weight(small);
  const bubble = d(
    "M14 4.4H34C40 4.4 44 8.4 44 14V25.6C44 31.2 40 35.2 34 35.2H22.6C19.6 39.8 15.4 43 9.6 44.4C11.8 41.4 12.6 38.4 12.4 35C7.2 34.4 4 30.6 4 25.6V14C4 8.4 8 4.4 14 4.4Z",
  );
  const star = starShape(24, 20.6, small ? 10.6 : 10);
  return [
    ["fjord", cut(wash(bubble), grow(star, small ? 1.4 : 1.1))],
    ["ink", contour(bubble, p)],
    ["molte", star, 1],
  ];
}

/** Peanøtt med strek over. */
function allergens(small) {
  const p = weight(small);
  const t = (s) => turn(s, 38, 24, 24);
  const nut = t(
    d(
      "M24 1.6C30.6 1.6 34.4 6 34.4 11.4C34.4 16.6 31.4 18.8 31.4 23C31.4 27 36 29.4 36 35.4C36 41.8 31 46.6 24 46.6C17 46.6 12 41.8 12 35.4C12 29.4 16.6 27 16.6 23C16.6 18.8 13.6 16.6 13.6 11.4C13.6 6 17.4 1.6 24 1.6Z",
    ),
  );
  const net = small
    ? []
    : [
        t(
          pens([
            [[20, 6, 18.6, 14, 22, 20, 20.4, 27], 1.3, 1.5],
            [[28.4, 5.4, 29.4, 14, 26, 20, 27.4, 27], 1.3, 1.5],
            [[20.4, 27, 17, 33, 18, 38, 20, 42.6], 1.5, 1.2],
            [[27.4, 27, 31, 33, 30, 38, 28, 42.6], 1.5, 1.2],
            [[24, 30, 24, 41], 1.5, 1],
            [[24, 8, 24, 15], 1.4, 1],
          ]),
        ),
      ];
  const strike = pen([6.4, 7.6, 41.6, 40.4], 5.2, 5.2);
  return [
    ["molte", behind(wash(nut, 2.8, 2.2), strike)],
    ["ink", behind(join(contour(nut, p), ...net), strike)],
    ["rodbete", strike, 1],
    ["ink", contour(strike, p, small ? 0.5 : 0.7)],
  ];
}

/** Lommeur. */
function clock(small) {
  const p = weight(small);
  const [x, y, r] = [24, 27.6, 16.6];
  const face = circle(x, y, r);
  const crown = join(contour(circle(x, 5.4, 3), p, 0.85), pen([x, 8, x, 11.4], 3.6, 4.6));
  const marks = small
    ? []
    : [0, 90, 180, 270].map((a) => turn(pen([x, y - 13, x, y - 10.6], 1.8, 1.3), a, x, y));
  const hands = join(
    pen([x, y + 0.4, x, y - (small ? 9.6 : 8.6)], 2.8 * p.k, 1.6 * p.k),
    pen([x, y + 0.4, x + 6.4, y + 4.6], 2.8 * p.k, 1.8 * p.k),
  );
  return [
    ["kantarell", wash(face)],
    ["ink", join(contour(face, p, 1.1), crown, hands, ...marks)],
  ];
}

/** Tallerken med gaffel og kniv. */
function portions(small) {
  const p = weight(small);
  const plate = circle(24, 24, small ? 12 : 12.6);
  const well = circle(24, 24, 7.6);
  const fork = join(
    line(
      small ? "M3.4 7V14.4A2.9 2.9 0 0 0 9.2 14.4V7" : "M3 6V14A3.4 3.4 0 0 0 9.8 14V6",
      1.8 * p.k,
    ),
    pen([6.4, small ? 16 : 6.2, 6.4, 18], 1.6 * p.k, 2.2 * p.k),
    pen([6.4, 17, 6.4, 42], 2.2 * p.k, 3.4 * p.k),
  );
  // Eggen vender inn mot tallerkenen, som på et dekket bord.
  const blade = d("M45.4 28V7.4C45.4 5.6 44.2 5 43.2 6.2C41.1 9.6 40.4 16 40.8 28Z");
  const knife = join(
    small ? blade : contour(blade, p, 0.75),
    pen([43.8, 28, 43.8, 42], 2.6 * p.k, 3.4 * p.k),
  );
  return [
    ["fjord", cut(wash(plate, 2.6, 2), small ? circle(0, 0, 0.1) : well)],
    ["ert", small ? circle(24.6, 24.6, 4.6) : circle(24.8, 24.8, 4.4)],
    ["ink", join(contour(plate, p), ...(small ? [] : [contour(well, p, 0.5)]), fork, knife)],
  ];
}

function leaf(small) {
  const p = weight(small);
  const t = (s) => turn(s, 42, 24, 24);
  const blade = t(d("M24 -1C35 8 37.6 22 24 38.6C10.4 22 13 8 24 -1Z"));
  const rib = t(pen([24, small ? 9 : 5, 23.6, 20, 24, 34, 24.6, 50], 1.1 * p.k, 3.2 * p.k));
  const veins = small
    ? []
    : [
        t(
          both(
            pens([
              [[24, 14, 28.4, 9.6], 1.6, 0.8],
              [[24, 21, 31, 14.6], 1.8, 0.8],
              [[24, 28, 31.4, 21.4], 1.9, 0.8],
            ]),
          ),
        ),
      ];
  return [
    ["ert", wash(blade, 3, 2.6)],
    ["ink", join(contour(blade, p), rib, ...veins)],
  ];
}

/** Kompass. */
function guide(small) {
  const p = weight(small);
  const dial = circle(24, 24, 20);
  const t = (s) => turn(s, 38, 24, 24);
  const north = t(d("M24 8L29.2 24H18.8Z"));
  const south = t(d("M24 40L29.2 24H18.8Z"));
  const ticks = small
    ? []
    : [0, 90, 180, 270].map((a) => turn(pen([24, 7.6, 24, 11], 2, 1.3), a, 24, 24));
  return [
    ["kantarell", wash(dial)],
    ["rodbete", north],
    [
      "ink",
      join(
        contour(dial, p, 1.1),
        ...(small
          ? [south]
          : [contour(join(north, south), p, 0.65), clip(south, t(rect(24, 20, 10, 24)))]),
        ...ticks,
      ),
    ],
  ];
}

/** Energi: flammen maten gir varme fra. */
function energy(small) {
  const p = weight(small);
  const flame = d(
    "M26.4 2.6C27.6 10.6 39.8 16 39.8 29.6C39.8 38.6 33 45 24 45C15 45 8.2 38.6 8.2 30C8.2 23.6 11.6 19.6 14 15C15.8 17.2 17 19.4 17.4 22C22.4 17.2 25.4 10.6 26.4 2.6Z",
  );
  const core = d(
    "M25 24C26 28.6 31.6 31 31.6 36.4C31.6 40.6 28.4 43 24.4 43C20.4 43 17 40.4 17 36.4C17 31.6 23 29.6 25 24Z",
  );
  return [
    ["molte", cut(wash(flame, 2.8, 2.2), core)],
    ["rodbete", core],
    [
      "ink",
      join(
        contour(flame, p),
        ...(small ? [] : [pen([34.6, 25.6, 36, 30, 35, 35, 32.6, 38.4], 1, 1.8)]),
      ),
    ],
  ];
}

/** Tresleiv og stekespade i kryss. */
function utensils(small) {
  const p = weight(small);
  const spoon = turn(join(ellipse(24, 8.6, 6.4, 8.6), rect(22.2, 15, 3.6, 34, 1.8)), -40, 24, 25);
  const spatula = turn(
    join(soften(d("M17.4 -0.6H30.6L29.6 16.4H18.4Z"), 1.6), rect(22.4, 15, 3.2, 34, 1.6)),
    40,
    24,
    25,
  );
  const slots = small
    ? [turn(line("M24 4.4V11.6", 2.4), 40, 24, 25)]
    : [21.2, 24, 26.8].map((x) => turn(line(`M${x} 4V12`, 1.3), 40, 24, 25));
  const hollow = small ? [] : [turn(arc(24, 8.6, 4, 20, 130, 0.9, 1.7), -40, 24, 25)];
  const over = grow(spatula, p.w / 2 + 0.7);
  return [
    ["molte", cut(wash(spoon, 1.6, 1.4), over)],
    ["fjord", wash(spatula, 1.6, 1.4)],
    [
      "ink",
      join(
        cut(join(contour(spoon, p, 0.95), ...hollow), over),
        contour(spatula, p, 0.95),
        ...slots,
      ),
    ],
  ];
}

/** Bakebolle med visp. */
function bowl(small) {
  const p = weight(small);
  const body = d("M4.4 22H43.6C43.6 32.6 36.4 41 28.6 41H19.4C11.6 41 4.4 32.6 4.4 22Z");
  const foot = pen([17.6, 43.6, 30.4, 43.6], 3, 3);
  const whisk = small
    ? turn(
        join(
          pen([30, 9.6, 30, 1], 3.6, 4.4),
          both(line("M30 9.6C22 14 22.6 24 24 30", 2.4), 30),
          line("M30 9.6V30", 2.4),
        ),
        24,
        30,
        22,
      )
    : turn(
        join(
          pen([30, 9.6, 30, 0.4], 3, 3.8),
          both(line("M30 9.6C22.8 14 22.8 24 24 30", 1.5), 30),
          both(line("M30 9.6C27.4 15 27.4 24 28 30", 1.4), 30),
        ),
        24,
        30,
        22,
      );
  const above = d("M-10 -20H70V20.4H-10Z");
  const band = clip(shrink(body, 0.8), rect(0, 27.4, 48, 5.4));
  return [
    ["kantarell", wash(body, 3, 0.8)],
    ["fjord", band],
    [
      "ink",
      join(
        contour(body, p),
        foot,
        clip(whisk, above),
        ...(small ? [] : [pen([7, 27.2, 41, 27.2], 1, 1.5), pen([10, 33, 38, 33], 1, 1.5)]),
      ),
    ],
  ];
}

/** Brødform med et nystekt brød. */
function bakingTin(small) {
  const p = weight(small);
  const tin = d("M3.6 25.6H44.4L41 40H7Z");
  const bread = d(
    "M6.4 25.6C3.4 18 8 11.4 15 11.4C18.6 9.6 29.4 9.6 33 11.4C40 11.4 44.6 18 41.6 25.6Z",
  );
  const cuts = (
    small
      ? [
          [17.6, 23],
          [28, 33.4],
        ]
      : [
          [11.4, 16],
          [18.2, 22.8],
          [25, 29.6],
          [31.8, 36.4],
        ]
  ).map(([a, b]) => pen([a, 21.4, a + 0.6, 18, b - 1.6, 15.6, b, 14.4], small ? 2.6 : 2.3, 1.1));
  const flutes = small
    ? []
    : [12, 18, 24, 30, 36].map((x) => pen([x, 29.6, x + (x - 24) * -0.06, 36.4], 1.8, 1));
  return [
    ["molte", wash(bread, 2.8, 2)],
    ["fjord", wash(tin, 3, 1.4)],
    [
      "ink",
      join(contour(bread, p), contour(tin, p), line("M3 25.6H45", p.w * 1.15), ...cuts, ...flutes),
    ],
  ];
}

/** Hurtigmikser. */
function blender(small) {
  const p = weight(small);
  const jug = d("M11 7.6H34L30.8 30H14.2Z");
  const base = soften(d("M13.6 31.4H31.4L35 44.4H10Z"), 1);
  const lid = pen([10.4, 6.4, 34.6, 6.4], 3.4, 3.4);
  const handle = line(
    "M33.4 11H37C39.8 11 41 12.8 40.6 15.4L39.6 21.4C39.2 24 37.6 25.2 35 25.2H31.8",
    p.w * 1.05,
  );
  const fill = clip(shrink(jug, 0.6), rect(0, 17.6, 48, 20));
  const bubbles = small
    ? []
    : [circle(19.6, 22, 1.2), circle(24.4, 25.4, 1.5), circle(27, 20.8, 1)];
  return [
    ["rodbete", bubbles.length ? cut(fill, join(...bubbles)) : fill],
    ["kantarell", wash(base, 2.4, 1.4)],
    [
      "ink",
      join(
        contour(jug, p),
        contour(base, p),
        lid,
        handle,
        pen([22.5, 2.8, 22.5, 5], 4, 4),
        circle(22.5, 38, small ? 2.6 : 2.2),
      ),
    ],
  ];
}

/** Annet: tre bær på rad. */
function more(small) {
  const p = weight(small);
  const xs = small ? [8, 24, 40] : [8.4, 24, 39.6];
  const berry = (x) => circle(x, 24, small ? 5.6 : 6);
  const crowns = small
    ? []
    : xs.map((x) =>
        join(
          ...[0, 72, 144, 216, 288].map((a) =>
            turn(pen([x + 1, 22.6, x + 1, 20.4], 1.3, 0.8), a, x + 1, 22.8),
          ),
        ),
      );
  const [a, b, c] = xs.map((x) => (small ? berry(x) : wash(berry(x), 1.6, 1.3)));
  return [
    ["rodbete", a],
    ["molte", b],
    ["fjord", c],
    ["ink", join(...xs.map((x) => contour(berry(x), p, 0.85)), ...crowns)],
  ];
}

const disc = circle(24, 24, 20);
const dot = (x, y, r) => circle(x, y, r);

function info(small) {
  const p = weight(small);
  return [
    ["fjord", wash(disc)],
    [
      "ink",
      join(
        contour(disc, p, 1.1),
        pen([24.2, 21.6, 24, 34], 3.6 * p.k, 4.4 * p.k),
        dot(24.4, 14, small ? 3.2 : 2.7),
      ),
    ],
  ];
}

function help(small) {
  const p = weight(small);
  const hook = join(
    arc(24, 18.6, 6, 190, 385, 2.4 * p.k, 4 * p.k),
    pen([29.4, 21.1, 28, 24, 24.2, 24.2, 24, 28.4], 4 * p.k, 3.2 * p.k),
  );
  return [
    ["kantarell", wash(disc)],
    ["ink", join(contour(disc, p, 1.1), hook, dot(24, 35, small ? 3 : 2.6))],
  ];
}

function alert(small) {
  const p = weight(small);
  const sign = soften(d("M24 3.6L46 42.8H2Z"), 2.4);
  return [
    ["molte", wash(sign, 3, 2)],
    [
      "ink",
      join(
        contour(sign, p, 1.1),
        pen([24, 18, 24, 29.4], 4.6 * p.k, 3.2 * p.k),
        dot(24, 35.8, small ? 3 : 2.6),
      ),
    ],
  ];
}

/** Ikke vurdert: en prikket plass der noe skal stå. */
function missing(small) {
  const n = small ? 6 : 9;
  const sweep = 360 / n;
  return [
    [
      "ink",
      join(
        ...Array.from({ length: n }, (_, i) => {
          const from = i * sweep - 90;
          const shade = 1 + 0.35 * Math.cos(((from + sweep / 2 - 45) * Math.PI) / 180);
          const w = (small ? 3.6 : 2.7) * shade;
          return arc(24, 24, 18.6, from, from + sweep * 0.55, w, w);
        }),
      ),
    ],
  ];
}

/** Kamera. */
function camera(small) {
  const p = weight(small);
  const body = d(
    "M4 16.4C4 14.4 5.2 13.2 7.2 13.2H13.4L17 7H31L34.6 13.2H40.8C42.8 13.2 44 14.4 44 16.4V37.8C44 39.8 42.8 41 40.8 41H7.2C5.2 41 4 39.8 4 37.8Z",
  );
  const lens = circle(24, 26, 8.8);
  return [
    ["molte", cut(wash(body, 3, 2.4), lens)],
    ["fjord", wash(lens, 2.2, 2)],
    [
      "ink",
      join(
        contour(body, p),
        contour(lens, p),
        ...(small ? [] : [arc(24, 26, 4.8, 180, 262, 0.8, 1.8)]),
        circle(38, 18.6, small ? 2 : 1.6),
      ),
    ],
  ];
}

/** Tannhjul. */
function gear(small) {
  const p = weight(small);
  const n = small ? 6 : 8;
  const wheel = soften(
    join(
      circle(24, 24, 15.2),
      ...Array.from({ length: n }, (_, i) =>
        turn(
          d(small ? "M18.6 12L20 3.4H28L29.4 12Z" : "M19.8 12L21 3.6H27L28.2 12Z"),
          (360 / n) * i,
          24,
          24,
        ),
      ),
    ),
    0.8,
  );
  const hub = circle(24, 24, 6);
  return [
    ["fjord", cut(wash(wheel, 3, 2.4), hub)],
    ["ink", join(contour(wheel, p), contour(hub, p))],
  ];
}

/** Høyttaler. */
function sound(small) {
  const p = weight(small);
  const horn = soften(d("M4 17.4H12.4L25.6 6.6V41.4L12.4 30.6H4Z"), 1);
  const waves = [
    arc(24, 24, 8.6, -44, 44, 1.6 * p.k, 2.8 * p.k),
    arc(24, 24, 17, -48, 48, 1.6 * p.k, 2.8 * p.k),
  ];
  return [
    ["kantarell", wash(horn, 2.6, 2)],
    [
      "ink",
      join(
        contour(horn, p),
        ...waves.map((wave) => move(wave, 1.4, 0)),
        ...(small ? [] : [pen([12.4, 18, 12.4, 30], 1.4, 2)]),
      ),
    ],
  ];
}

function play(small) {
  const p = weight(small);
  const triangle = soften(d("M10 4L43 24L10 44Z"), 2);
  return [
    ["ert", wash(triangle, 3, 2.4)],
    ["ink", contour(triangle, p, 1.1)],
  ];
}

/** Veggkalender med et blad på dagens side. */
function calendar(small) {
  const p = weight(small);
  const sheet = rect(6.4, 9.6, 35.2, 33.6, 3.4);
  const head = clip(sheet, rect(0, 0, 48, 19.4));
  const hooks = [15.4, 32.6].map((x) =>
    pen([x, 4.6, x, 13.6], small ? 3.4 : 2.6, small ? 3.8 : 3.2),
  );
  const tilt = (shape) => turn(shape, 34, 24, 31);
  const leaf = tilt(d("M24 22.2C29.4 26.4 29.4 33.6 24 38.6C18.6 33.6 18.6 26.4 24 22.2Z"));
  const vein = tilt(pen([24, 26, 24, 42], small ? 1.8 : 1.1, small ? 2.6 : 2.2));
  return [
    ["kantarell", cut(wash(sheet, 2.6, 1.4), head)],
    ["rodbete", behind(wash(head, 1.8, 1.2), join(...hooks), 1)],
    ["ert", leaf],
    [
      "ink",
      join(
        cut(contour(sheet, p), grow(join(...hooks), 1)),
        ...hooks,
        pen([7, 19.4, 41, 19.4], small ? 2.6 : 1.6, small ? 3 : 2.2),
        ...(small ? [] : [contour(leaf, p, 0.6)]),
        vein,
      ),
    ],
  ];
}

export const icons = {
  calendar,
  home,
  search,
  scoring,
  sources,
  user,
  ratings,
  allergens,
  clock,
  portions,
  leaf,
  guide,
  energy,
  utensils,
  bowl,
  bakingTin,
  blender,
  more,
  info,
  help,
  alert,
  missing,
  camera,
  gear,
  sound,
  play,
};
