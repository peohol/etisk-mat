/* C Skandinavisk retro: flate former uten omriss, som i et silketrykk. Se formsprak.md. */
import {
  circle,
  clip,
  cut,
  d,
  ellipse,
  line,
  move,
  rect,
  resize,
  soften,
  turn,
} from "../ikonverksted/shapes.mjs";
import { starShape } from "../ikonverksted/ink.mjs";
import { blob, brush, Sheet, union } from "./tegne.mjs";

const place =
  (x, y, degrees = 0, k = 1) =>
  (shape) =>
    move(turn(k === 1 ? shape : resize(shape, k, 0, 0), degrees, 0, 0), x, y);
const still = (shape) => shape;

export class Plate extends Sheet {
  /** Der to farger ligger over hverandre, blir det en tredje, som i et trykk. */
  overprint(tone, a, b) {
    return this.add(tone, clip(a, b));
  }
  fine(tone, ...shapes) {
    return this.detail(() => this.add(tone, union(...shapes)));
  }
}
const dash = (x1, y1, x2, y2, w = 5) => line(`M${x1} ${y1}L${x2} ${y2}`, w);
/** Mandelformet blad, bygd av to buer. */
const almond = (l, w) =>
  d(`M0 0C${-w} ${-l * 0.3} ${-w} ${-l * 0.72} 0 ${-l}C${w} ${-l * 0.72} ${w} ${-l * 0.3} 0 0Z`);
/** Bladet er delt i to: den ene halvdelen er hel, den andre stripete. */
export function leaf(s, T, l, w, tones = ["ert", "skog"]) {
  const shape = almond(l, w);
  s.add(tones[0], T(shape));
  s.add(tones[1], T(clip(shape, rect(0, -l, w * 2, l))));
  s.fine(
    tones[1],
    ...[0.3, 0.46, 0.62].map((t) => T(clip(shape, dash(-1, -l * t, -w, -l * (t + 0.16), 2.6)))),
  );
  s.fine(
    tones[0],
    ...[0.3, 0.46, 0.62].map((t) => T(clip(shape, dash(1.5, -l * t, w, -l * (t + 0.16), 2.6)))),
  );
}
export function carrot(s, T = still) {
  for (const [a, l] of [
    [-30, 44],
    [28, 46],
    [-2, 58],
  ]) {
    const G = (x) => T(turn(x, a, 0, 0));
    s.add(
      a === -2 ? "ert" : "skog",
      G(
        union(
          dash(0, 0, 0, -l * 0.8, 4),
          ...[0.34, 0.56, 0.78].flatMap((t) =>
            [-1, 1].map((k) => place(0, -l * t + 4, k * 48)(almond(17 - 5 * t, 6))),
          ),
          place(0, -l * 0.76)(almond(17, 6)),
        ),
      ),
    );
  }
  const root = blob([-15, 4], [0, -5], [15, 4], [11, 38], [1.5, 92], [-1.5, 92], [-11, 38]);
  s.add("molte", T(root));
  s.add("leire", T(clip(root, d("M3 -8H30V96H0C8 60 10 24 3 -8Z"))));
  s.fine(
    "paper",
    ...[
      [-14, 14, -5],
      [-12, 32, -4],
      [-9, 50, -3],
    ].map(([x, y, e]) => T(clip(root, dash(x - 4, y, e, y, 3)))),
  );
}
export function lemonHalf(s, T = still, r = 26) {
  s.add("molte", T(circle(0, 0, r)));
  s.add("paper", T(circle(0, 0, r * 0.84)));
  const wedge = soften(
    d(
      `M0 ${-r * 0.1}L${r * 0.27} ${-r * 0.66}A${r * 0.72} ${r * 0.72} 0 0 0 ${-r * 0.27} ${-r * 0.66}Z`,
    ),
    r * 0.05,
  );
  s.add("kantarell", T(union(Array.from({ length: 8 }, (_, i) => turn(wedge, i * 45, 0, 0)))));
}

function bagEmpty() {
  const s = new Plate();
  // Nettet har falt sammen. Kvitteringen er lengre enn posen er full.
  s.add("blabaer", line("M84 118C52 74 74 34 112 40C142 45 150 84 148 118", 10));
  s.add("hav", blob([53, 125, 1], [88, 106], [140, 107], [179, 126, 1], [140, 142], [92, 142]));
  s.group("receipt", () => {
    s.add("kantarell", d("M132 120C150 92 176 84 206 84H262V108H210C184 108 168 114 156 134Z"));
    s.add("molte", d("M262 84a26 26 0 0 1 0 52V112a2 2 0 0 0 0-4Z"));
    s.add("kantarell", d("M262 112V136H212a10 10 0 0 0 0 20V180a34 34 0 0 1 0-68Z"));
    s.add("molte", d("M212 112a34 34 0 0 0 0 68V156a10 10 0 0 1 0-20Z"));
    s.add("kantarell", d("M212 156H292L298 162L292 168L298 174L292 180H212Z"));
    s.fine(
      "blabaer",
      dash(196, 96, 214, 96, 3.4),
      dash(224, 96, 252, 96, 3.4),
      dash(222, 124, 254, 124, 3.4),
      dash(222, 168, 244, 168, 3.4),
      dash(254, 168, 280, 168, 3.4),
    );
  });
  const body = blob(
    [52, 122, 1],
    [92, 138],
    [140, 136],
    [180, 124, 1],
    [190, 152],
    [206, 188],
    [212, 210, 1],
    [140, 216],
    [70, 214],
    [18, 210, 1],
    [28, 184],
    [44, 156],
  );
  s.add("leire", body);
  const fold = (o) =>
    d(
      `M10 ${168 + o}C50 ${156 + o} 80 ${182 + o} 118 ${172 + o}C150 ${163 + o} 178 ${180 + o} 220 ${166 + o}V${176 + o}C178 ${190 + o} 150 ${173 + o} 118 ${182 + o}C80 ${192 + o} 50 ${166 + o} 10 ${178 + o}Z`,
    );
  for (const [tone, o] of [
    ["kantarell", -4],
    ["paper", 11],
    ["kantarell", 26],
  ])
    s.add(tone, clip(body, fold(o)));
  s.overprint(
    "rodbete",
    body,
    d("M150 134C142 160 158 184 146 218H214L206 188C198 160 188 144 180 124Z"),
  );
  for (const [tone, o] of [
    ["molte", -4],
    ["kantarell", 11],
    ["molte", 26],
  ])
    s.overprint(
      tone,
      clip(body, fold(o)),
      d("M150 134C142 160 158 184 146 218H214L206 188C198 160 188 144 180 124Z"),
    );
  // Den ene hanken har gitt opp.
  s.add("blabaer", line("M82 134C74 164 66 186 88 194C112 202 142 184 146 134", 10));
  s.add("kantarell", union(circle(82, 135, 3.2), circle(146, 134, 3.2)));
  leaf(s, place(262, 218, 78), 40, 13);
  return s;
}

function bagFull() {
  const s = new Plate();
  s.group("bag", () => {
    s.add("blabaer", line("M106 118C96 10 220 10 210 118", 11));
    // Purre
    const L = place(104, 118, -16);
    for (const [a, l, tone] of [
      [-24, 88, "skog"],
      [20, 84, "skog"],
      [-3, 104, "ert"],
    ])
      s.add(tone, L(turn(almond(l, 15), a, 0, 0)));
    s.fine("paper", L(dash(-2, -26, -4, -76, 3)));
    s.add("paper", L(rect(-13, -22, 26, 60, 8)));
    s.fine("ert", L(dash(-5, -14, -5, 20, 3)), L(dash(4, -14, 4, 20, 3)));
    // Brød
    const B = place(218, 78, 22);
    s.add("molte", B(rect(-18, -66, 36, 140, 18)));
    s.add(
      "kantarell",
      B(
        union(
          ...[-44, -18, 8, 34].map((y) =>
            soften(d(`M-12 ${y + 10}L12 ${y - 8}V${y + 2}L-12 ${y + 20}Z`), 3),
          ),
        ),
      ),
    );
    carrot(s, place(144, 102, -6));
    // Aubergine
    const A = place(184, 104, 10);
    s.add(
      "blabaer",
      A(blob([0, -40], [15, -26], [22, 6], [14, 40], [-14, 40], [-22, 6], [-15, -26])),
    );
    s.add(
      "skog",
      A(union(d("M-16 -22C-10 -46 10 -46 16 -22L7 -29L0 -18L-7 -29Z"), dash(0, -40, 3, -53, 7))),
    );
    s.fine(
      "fjord",
      A(
        brush(
          [
            [-13, -8],
            [-14, 6],
            [-12, 18],
          ],
          2,
          4,
          2,
        ),
      ),
    );
    const body = d(
      "M70 112H246C246 146 256 176 258 206C258 214 252 218 244 218H72C64 218 58 214 58 206C60 176 70 146 70 112Z",
    );
    s.add("leire", body);
    const stripe = (y, h) => rect(40, y, 240, h);
    s.add("kantarell", clip(body, union(stripe(150, 11), stripe(182, 11))));
    s.add("paper", clip(body, stripe(166, 11)));
    const side = d("M206 104H270V226H214C222 184 214 146 206 104Z");
    s.overprint("rodbete", body, side);
    s.overprint("molte", clip(body, union(stripe(150, 11), stripe(182, 11))), side);
    s.overprint("kantarell", clip(body, stripe(166, 11)), side);
    s.add("blabaer", line("M116 130C108 34 208 34 200 130", 11));
    s.add("kantarell", union(circle(116, 129, 3.4), circle(200, 129, 3.4)));
  });
  return s;
}

/** Halv pære, som på et gammelt kjøkkenhåndkle. */
function pear(s, T) {
  const shape = blob(
    [0, -44],
    [12, -34],
    [15, -12],
    [29, 12],
    [22, 36],
    [0, 43],
    [-22, 36],
    [-29, 12],
    [-15, -12],
    [-12, -34],
  );
  s.add("skog", T(union(dash(0, -40, 5, -57, 5), place(4, -48, 62)(almond(25, 8)))));
  s.add("ert", T(shape));
  s.add(
    "paper",
    T(
      blob(
        [0, -36],
        [8, -28],
        [10, -9],
        [22, 13],
        [16, 31],
        [0, 36],
        [-16, 31],
        [-22, 13],
        [-10, -9],
        [-8, -28],
      ),
    ),
  );
  s.add("kantarell", T(ellipse(0, 14, 11, 13)));
  s.add("blabaer", T(union(place(-4, 20, -8)(almond(13, 3.6)), place(4, 20, 8)(almond(13, 3.6)))));
}

function book() {
  const s = new Plate();
  const cover = d(
    "M22 76C66 50 126 50 158 74C194 48 254 36 298 52V188C250 178 196 186 158 210C124 188 66 192 22 206Z",
  );
  s.add("blabaer", cover);
  const left = d("M32 66C74 44 124 46 158 70V200C124 180 74 182 32 196Z");
  const right = d("M158 70C194 42 246 36 288 48V178C246 170 194 178 158 200Z");
  s.add("kantarell", left);
  s.add("paper", right);
  s.overprint("molte", left, d("M136 40H160V210H136C146 160 146 100 136 40Z"));
  s.overprint("fjord", right, d("M156 40H172C166 100 166 160 176 210H156Z"));
  pear(s, place(86, 122, -8, 1.12));
  s.add(
    "blabaer",
    union(
      ...[
        [118, 86],
        [134, 92],
        [150, 76],
        [166, 84],
      ].map(([y, l]) =>
        brush(
          [
            [190, y + 4],
            [190 + l / 2, y - 8],
            [190 + l, y - 11],
          ],
          6,
        ),
      ),
    ),
  );
  // Plassen til stjernen er tom.
  s.add("leire", clip(right, d("M186 40H290V96C250 88 220 92 186 106Z")));
  s.add("paper", starShape(240, 70, 19));
  s.group("bookmark", () => {
    const T = place(228, 198, 64);
    s.add("paper", T(starShape(0, -38, 13)));
    const ribbon = d("M-16 -62H16V62L0 48L-16 62Z");
    s.add("rodbete", T(cut(ribbon, starShape(0, -38, 11.5))));
    s.fine("kantarell", T(dash(0, -14, 0, 32, 3)));
  });
  return s;
}

function noResults() {
  const s = new Plate();
  const T = place(156, 134, 8);
  const board = union(T(rect(-126, -72, 206, 144, 26)), T(rect(60, -20, 86, 40, 20)));
  s.add("skog", board);
  s.add("paper", T(circle(126, 0, 7.5)));
  // Smulene viser hvor brødet lå.
  const crumbs = [
    [-98, 24, 4],
    [-105, 0, 6],
    [-98, -24, 3.6],
    [-83, -44, 5.5],
    [-58, -52, 3.6],
    [-34, -51, 6],
    [-6, -54, 4],
    [48, -34, 5.5],
    [58, -10, 4],
    [58, 14, 6.5],
    [44, 34, 4],
    [20, 44, 5.5],
    [-6, 43, 3.6],
    [-30, 47, 6],
    [-58, 43, 4],
    [-80, 40, 6],
  ];
  const chip = (x, y, r, i) =>
    place(
      x,
      y,
      i * 47,
    )(
      soften(
        d(
          `M${-r} ${-r * 0.4}L${r * 0.1} ${-r}L${r} ${-r * 0.2}L${r * 0.5} ${r * 0.9}L${-r * 0.6} ${r * 0.8}Z`,
        ),
        r * 0.22,
      ),
    );
  s.add("kantarell", T(union(crumbs.map(([x, y, r], i) => chip(x, y, r, i)))));
  s.fine("ert", T(dash(-34, -8, 14, -8, 4)), T(dash(-54, 8, 2, 8, 4)), T(dash(-24, 24, 24, 24, 4)));
  s.group("lens", () => {
    const G = place(190, 92);
    const grip = (x) => G(turn(x, -36, 0, 0));
    s.add("leire", grip(rect(-10, 58, 20, 82, 10)));
    s.add("molte", grip(rect(-10, 74, 20, 8)));
    s.add("blabaer", G(circle(0, 0, 63)));
    s.add("fjord", G(circle(0, 0, 50)));
    s.overprint("hav", G(circle(0, 0, 50)), d("M120 98C160 82 220 118 260 96V170H120Z"));
    const big = place(
      191,
      95,
      14,
    )(soften(d("M-32 -6L-14 -28L4 -22L22 -30L33 -4L22 24L2 20L-18 30Z"), 6));
    s.add("molte", big);
    s.overprint("leire", big, d("M196 40H250V150H184C200 120 202 80 196 40Z"));
    s.fine(
      "kantarell",
      ...[
        [176, 90, 5, 3, 20],
        [186, 107, 3.6, 2.4, -10],
        [208, 92, 4.6, 3, 60],
        [204, 110, 3, 2, 0],
        [192, 80, 3, 2, 10],
      ].map(([x, y, rx, ry, a]) => place(x, y, a)(ellipse(0, 0, rx, ry))),
    );
    s.fine(
      "paper",
      brush(
        [
          [152, 86],
          [158, 68],
          [172, 56],
        ],
        2.5,
        6,
        2.5,
      ),
    );
  });
  return s;
}

function calendar() {
  const s = new Plate();
  const sheet = rect(42, 22, 200, 196, 10);
  s.add("hav", sheet);
  s.add("leire", clip(sheet, rect(42, 22, 200, 40)));
  s.add("paper", union(circle(92, 42, 7), circle(192, 42, 7)));
  s.add("ink", union(rect(88, 10, 8, 34, 4), rect(188, 10, 8, 34, 4)));
  // Hver dag er en tom tallerken. Bare i dag er det dekket på.
  [0, 1, 2].forEach((row) =>
    [0, 1, 2, 3].forEach((col) => {
      const [x, y] = [69 + col * 48.7, 87 + row * 48.7];
      const today = row === 1 && col === 2;
      s.add(today ? "kantarell" : "fjord", rect(x - 22, y - 22, 44, 44, 4));
      s.add(today ? "leire" : "paper", circle(x, y, 17));
      s.add(today ? "paper" : (row + col) % 2 ? "kantarell" : "fjord", circle(x, y, 10.5));
    }),
  );
  s.group("plate", () => {
    const F = place(268, 118, 7);
    s.add(
      "rodbete",
      F(
        union(
          rect(-4.5, 0, 9, 96, 4.5),
          d(
            "M-14 -72V-20C-14 -6 -6 0 0 0C6 0 14 -6 14 -20V-72C14 -76 8.400 -76 8.400 -72V-30H2.800V-72C2.800 -76 -2.800 -76 -2.800 -72V-30H-8.400V-72C-8.400 -76 -14 -76 -14 -72Z",
          ),
        ),
      ),
    );
    const K = place(300, 126, 7);
    s.add(
      "rodbete",
      K(d("M-6 92C-6 98 5 98 5 92V24H12C16 -20 10 -58 -2 -78C-6 -78 -6 -74 -6 -70Z")),
    );
  });
  return s;
}

function fridge() {
  const s = new Plate();
  // Lyset faller ut på gulvet i mørket.
  s.add("kantarell", d("M112 206H232L306 232H60Z"));
  s.add("ink", union(rect(120, 204, 10, 18, 3), rect(214, 204, 10, 18, 3)));
  const box = rect(104, 10, 136, 200, 26);
  s.add("leire", box);
  const inner = rect(118, 24, 108, 172, 16);
  s.add("kantarell", inner);
  // Døra er åpen og flat, som i en gammel reklame.
  const door = d("M104 34L52 14C40 10 32 16 32 28V204C32 216 40 222 52 218L104 196Z");
  s.add("rodbete", door);
  const lining = d("M96 48L54 32C48 30 44 32 44 38V194C44 200 48 202 54 200L96 182Z");
  s.add("fjord", lining);
  s.add(
    "hav",
    clip(lining, union(d("M40 94L104 100V112L40 107Z"), d("M40 158L104 154V166L40 172Z"))),
  );
  s.add("paper", d("M58 98V72C58 64 64 64 64 56V46L76 50V60C76 68 82 68 82 76V100Z"));
  s.add("skog", d("M62 38L78 43V52L62 47Z"));
  s.add("leire", rect(118, 76, 108, 7));
  s.add("leire", rect(118, 138, 108, 7));
  // Tre ting, og hver har sin hylle.
  s.add(
    "molte",
    place(
      156,
      53,
      0,
      0.98,
    )(blob([0, -26], [11, -18], [18.5, -1], [14, 16], [0, 23], [-14, 16], [-18.5, -1], [-11, -18])),
  );
  s.add(
    "paper",
    clip(
      place(
        156,
        53,
        0,
        0.98,
      )(
        blob(
          [0, -26],
          [11, -18],
          [18.5, -1],
          [14, 16],
          [0, 23],
          [-14, 16],
          [-18.5, -1],
          [-11, -18],
        ),
      ),
      circle(146, 48, 21),
    ),
  );
  lemonHalf(s, place(192, 111), 25);
  s.group("carrot", () => carrot(s, place(146, 172, -88, 0.86)));
  s.add("ink", rect(228, 88, 6, 38, 3));
  return s;
}

function pot() {
  const s = new Plate();
  // Dampen går i parallelle svinger med samme radius som i logoen.
  s.group("steam", () =>
    s.add(
      "fjord",
      union(
        [
          [80, 100, 4],
          [112, 86, 3],
          [144, 52, 2],
        ].map(([x, y, bends]) =>
          line(
            `M${x} ${y}${Array.from({ length: bends }, (_, i) => `a11 11 0 0 ${1 - (i % 2)} 0-22`).join("")}`,
            10,
          ),
        ),
      ),
    ),
  );
  s.add(
    "ink",
    union(
      line("M66 142H44a11 11 0 0 0 0 22H66", 11),
      line("M254 142H276a11 11 0 0 1 0 22H254", 11),
    ),
  );
  const body = d("M60 120H260V166C260 196 236 216 206 216H114C84 216 60 196 60 166Z");
  s.add("leire", body);
  const shade = d("M212 110H270V226H180C214 200 224 160 212 110Z");
  s.overprint("rodbete", body, shade);
  // Mønsteret er logoens U-sving, gjentatt rundt hele gryta.
  const meander = (x, y) =>
    line(`M${x} ${y}v-14${"a9 9 0 0 1 18 0v14a9 9 0 0 0 18 0v-14".repeat(7)}`, 6.5);
  s.add("kantarell", clip(body, meander(46, 176)));
  s.fine("paper", clip(body, union(dash(60, 198, 260, 198, 4))));
  s.add("ink", d("M52 112H268C272 112 272 126 268 126H52C48 126 48 112 52 112Z"));
  s.group("lid", () => {
    const T = place(206, 98, 16);
    const dome = T(
      d("M-84 0C-78 -40 -40 -56 0 -56C40 -56 78 -40 84 0C84 6 80 8 76 8H-76C-80 8 -84 6 -84 0Z"),
    );
    s.add("rodbete", dome);
    s.overprint("leire", dome, T(d("M-90 -60H20C-10 -44 -20 -20 -18 10H-90Z")));
    s.fine("kantarell", T(line("M-62 -8C-56 -28 -40 -38 -26 -41", 5)));
    s.add("ink", T(union(rect(-5, -64, 10, 12), circle(0, -70, 11))));
  });
  s.add("skog", rect(76, 218, 168, 10, 5));
  return s;
}

function brokenEgg() {
  const s = new Plate();
  // Egget bommet på panna.
  s.add("fjord", rect(16, 22, 288, 200, 22));
  s.fine("hav", ...[0, 1, 2].map((i) => dash(226, 190 + i * 9, 256 + i * 12, 190 + i * 9, 3.6)));
  s.add("ink", place(110, 138, -134)(union(rect(56, -9, 34, 18, 4), rect(74, -12, 62, 24, 12))));
  s.add("fjord", place(110, 138, -134)(circle(124, 0, 4.5)));
  s.add("ink", circle(110, 138, 70));
  s.add("blabaer", circle(110, 138, 58));
  s.fine("hav", clip(circle(110, 138, 58), d("M40 170C90 204 146 188 176 128V210H40Z")));
  s.fine(
    "fjord",
    brush(
      [
        [64, 128],
        [72, 108],
        [90, 95],
      ],
      3,
      6,
      3,
    ),
  );
  s.add(
    "paper",
    blob(
      [158, 156],
      [176, 124],
      [206, 126],
      [226, 108],
      [256, 116],
      [268, 142],
      [288, 160],
      [274, 184],
      [242, 182],
      [218, 202],
      [190, 194],
      [176, 178],
      [156, 178],
    ),
  );
  s.group("yolk", () => {
    const yolk = circle(220, 154, 26);
    s.add("molte", yolk);
    s.overprint("leire", yolk, cut(yolk, circle(214, 149, 25)));
    s.add(
      "paper",
      brush(
        [
          [204, 150],
          [208, 140],
          [216, 136],
        ],
        3,
        6,
        3,
      ),
    );
  });
  s.group("shell", () => {
    const jag = "M-27 0L-18 -9L-9 3L0 -8L9 4L18 -7L27 0";
    const half = d(`${jag}C27 26 14 40 0 40C-14 40 -27 26 -27 0Z`);
    for (const T of [place(206, 54, -34, 0.9), place(262, 60, 28, 0.9)]) {
      s.add("leire", T(d("M-27 0C-22 -18 22 -18 27 0L18 8H-18Z")));
      s.add("kantarell", T(half));
      s.overprint("molte", T(half), T(d("M8 -20H40V50H-8C10 32 14 8 8 -20Z")));
    }
  });
  return s;
}

function unplugged() {
  const s = new Plate();
  // Brødristeren står på bordet. Støpselet henger og dingler.
  for (const [x, y, tone, crust] of [
    [196, 52, "kantarell", "molte"],
    [234, 42, "kantarell", "leire"],
  ]) {
    const slice = (k) =>
      place(
        x,
        y,
        0,
        k,
      )(
        blob(
          [-26, 44, 1],
          [-26, 4],
          [-34, -10],
          [-22, -25],
          [0, -27],
          [22, -25],
          [34, -10],
          [26, 4],
          [26, 44, 1],
        ),
      );
    s.add(crust, slice(1));
    s.add(
      tone,
      clip(
        slice(1),
        place(
          x,
          y + 4,
          0,
          0.78,
        )(
          blob(
            [-26, 64, 1],
            [-26, 4],
            [-34, -10],
            [-22, -25],
            [0, -27],
            [22, -25],
            [34, -10],
            [26, 4],
            [26, 64, 1],
          ),
        ),
      ),
    );
  }
  const body = d("M138 146V112C138 82 158 72 186 72H246C274 72 294 82 294 112V146Z");
  s.add("skog", body);
  s.overprint("ert", body, d("M130 60H200C170 84 164 120 168 150H130Z"));
  s.add(
    "kantarell",
    clip(body, union(rect(130, 106, 180, 6), rect(130, 117, 180, 6), rect(130, 128, 180, 6))),
  );
  s.add("ink", union(rect(150, 144, 18, 12, 3), rect(264, 144, 18, 12, 3)));
  s.add("leire", union(rect(276, 84, 9, 40, 4.5)));
  s.add("ink", rect(268, 90, 25, 10, 5));
  // Bordkanten
  s.add("leire", d("M66 154H306V172H66Z"));
  s.add("rodbete", d("M250 172H286L296 236H278Z"));
  s.group("cord", () =>
    s.add(
      "blabaer",
      line("M140 138H104C84 138 78 150 78 168V196a14 14 0 0 1 -28 0V120a14 14 0 0 0 -28 0V176", 8),
    ),
  );
  s.group("plug", () => {
    const T = place(22, 196, 180);
    s.add("ink", T(union(rect(-9, -34, 6, 20, 2), rect(3, -34, 6, 20, 2))));
    s.add("molte", T(d("M-18 -20H18V-4C18 8 10 12 6 16V22H-6V16C-10 12 -18 8 -18 -4Z")));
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
