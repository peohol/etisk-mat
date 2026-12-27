/* C · Skandinavisk retro. Se formsprak.md. */
import {
  circle,
  clip,
  cut,
  d,
  flip,
  grow,
  join,
  line,
  move,
  rect,
  shrink,
  turn,
} from "./shapes.mjs";

const half = (cx, cy, r, side = "up") => {
  const box = {
    up: [cx - r, cy - r, 2 * r, r],
    down: [cx - r, cy, 2 * r, r],
    left: [cx - r, cy - r, r, 2 * r],
    right: [cx, cy - r, r, 2 * r],
  }[side];
  return clip(circle(cx, cy, r), rect(...box));
};
const ring = (cx, cy, R, r, side) =>
  side ? cut(half(cx, cy, R, side), circle(cx, cy, r)) : cut(circle(cx, cy, R), circle(cx, cy, r));
const both = (shape, cx = 24) => join(shape, flip(shape, cx));
const west = (shape, x = 24) => clip(shape, rect(x - 100, -50, 100, 150));
const east = (shape, x = 24) => clip(shape, rect(x, -50, 100, 150));

function health() {
  const arms = ring(24, 11, 19, 10.5, "down");
  const caps = both(circle(9.25, 11, 4.25));
  const dress = half(24, 45, 15);
  return [
    ["rodbete", join(arms, caps)],
    ["molte", circle(24, 10.5, 6.8)],
    ["blabar", dress],
    ["kantarell", half(24, 45, 7.5)],
  ];
}
function environment() {
  const big = join(half(18, 13, 8.5), half(18, 25, 11.5), half(18, 38.5, 15), rect(15.5, 38, 5, 7));
  const small = join(half(37, 24, 5.5), half(37, 32, 7.5), half(37, 41, 9), rect(35, 40, 4, 5));
  const s = cut(small, big);
  return [
    ["blabar", s],
    ["gran", west(big, 18)],
    ["ert", east(big, 18)],
  ];
}
function welfare() {
  const body = join(half(23, 21, 17, "down"), rect(28, 13, 12, 9), half(34, 13, 6));
  const tail = d("M6 21V6A15 15 0 0 1 21 21Z");
  const legs = join(
    rect(18.5, 37, 3, 6),
    rect(26.5, 37, 3, 6),
    rect(18.5, 42, 7, 3),
    rect(26.5, 42, 7, 3),
  );
  return [
    ["molte", join(d("M40 11L46 15H40Z"), legs)],
    ["blabar", tail],
    ["rodbete", join(circle(29, 9, 3), circle(33.5, 6.4, 3), circle(38, 8.4, 2.6))],
    ["fjord", cut(body, circle(35.5, 13.5, 1.6))],
    ["kantarell", half(22, 21, 11, "down")],
    ["blabar", half(22, 21, 5.5, "down")],
  ];
}
function ethics(small) {
  // To hender løftet mot hverandre. Feltet de deler, får sin egen farge.
  const hand = join(line("M24 12V26", 14), rect(17, 19, 14, 21), line("M20 29L12 21", 6.6));
  const left = move(turn(hand, 24, 24, 34), -7.5, -0.6);
  const right = flip(left);
  const cuff = move(turn(rect(16, 38.5, 16, 6), 24, 24, 34), -7.5, -0.6);
  // I små størrelser blir de tre flatene til én klump. Da ligger den ene votten foran, med luft rundt.
  if (small) {
    const front = join(left, cuff);
    return [
      ["fjord", cut(right, grow(front, 3))],
      ["rust", cut(flip(cuff), grow(front, 3))],
      ["blabar", left],
      ["rodbete", cuff],
    ];
  }
  return [
    ["rodbete", left],
    ["fjord", right],
    ["blabar", clip(left, right)],
    ["kantarell", both(cuff)],
  ];
}
function price() {
  const c = (x, r = 14) => circle(x, 24, r);
  return [
    ["rodbete", cut(c(31), c(24))],
    ["molte", cut(c(24), c(17))],
    ["blabar", cut(c(17), c(17, 9.5))],
    ["kantarell", cut(c(17, 9.5), c(17, 4))],
  ];
}
function book() {
  const page = d("M24 14A20 9 0 0 0 4 12V36A20 9 0 0 1 24 40Z");
  const right = flip(page);
  const stripes = join(...[17, 24, 31].map((y) => move(d("M8 0H20V3.4H8Z"), 0, y)));
  return [
    ["blabar", page],
    ["fjord", right],
    ["kantarell", stripes],
    ["rodbete", join(rect(31, 6, 8, 16), half(35, 22, 4, "down"))],
  ];
}
function ingredient() {
  const root = d("M13 21A11 9 0 0 1 35 21C35 30 29 39 24 47C19 39 13 30 13 21Z");
  const petal = d("M24 14C18.5 9 19 4 24 1C29 4 29.5 9 24 14Z");
  const stripes = join(half(13, 23.5, 8, "down"), half(34, 30, 8, "down"));
  return [
    ["gran", petal],
    ["ert", both(turn(petal, -48, 24, 14))],
    ["molte", west(root)],
    ["rust", east(root)],
    ["kantarell", clip(stripes, root)],
  ];
}
function fridge() {
  const box = d("M4 14A10 10 0 0 1 14 4H28V44H4Z");
  const inside = d("M8.5 15A6.5 6.5 0 0 1 15 8.5H28V39.5H8.5Z");
  const door = d("M28 4C38 4 45 9 45 18V47C40 47 33 46 28 44Z");
  return [
    ["blabar", box],
    ["kantarell", inside],
    ["fjord", door],
    ["rodbete", half(18, 23, 5.5)],
    ["blabar", rect(8.5, 23, 19.5, 3)],
    ["ert", half(15, 39.5, 5.5)],
    ["molte", half(24, 39.5, 4)],
    ["blabar", rect(32, 20, 3.6, 10)],
  ];
}
function cart() {
  const bag = d("M5 19H43V25A19 20 0 0 1 5 25Z");
  const row = join(...[11.33, 24, 36.67].map((x) => half(x, 19, 6.33, "down")));
  return [
    ["blabar", ring(24, 19, 13, 8.8, "up")],
    ["rodbete", bag],
    ["kantarell", row],
    ["molte", join(...[11.33, 24, 36.67].map((x) => half(x, 19, 3, "down")))],
  ];
}
function heart() {
  const s = 24,
    c = s / 3,
    x = 12,
    y = 12.5;
  const t = (shape) => turn(shape, 45, 24, 24.5);
  const cell = (i, j) => rect(x + i * c, y + j * c, c, c);
  const A = [],
    B = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) ((i + j) % 2 ? A : B).push(cell(i, j));
  return [
    ["rodbete", t(join(half(24, y, 12, "up"), ...A))],
    ["molte", t(join(half(x, 24.5, 12, "left"), ...B))],
  ];
}
function pot() {
  const body = d("M8 21H40V29A14 14 0 0 1 26 43H22A14 14 0 0 1 8 29Z");
  const lid = d("M7 18A17 10 0 0 1 41 18Z");
  const petals = join(
    ...[12, 20, 28, 36].map((x) =>
      d(`M${x} 38C${x - 5} 32 ${x - 4} 27 ${x} 23C${x + 4} 27 ${x + 5} 32 ${x} 38Z`),
    ),
  );
  return [
    ["fjord", join(body, both(half(8, 27, 5, "left")))],
    ["rodbete", lid],
    ["blabar", rect(5, 18, 38, 3.4)],
    ["kantarell", clip(petals, body)],
    ["molte", half(24, 8.2, 4.4)],
  ];
}
function measuringJug() {
  const body = d("M2 6H33V43H10V14A8 8 0 0 0 2 6Z");
  const handle = ring(33, 21, 11.5, 6.8, "right");
  const marks = join(
    ...[13, 20, 27, 34].map((y, i) => rect(i % 2 ? 26 : 22, y, 11 - (i % 2 ? 4 : 0), 3)),
  );
  return [
    ["blabar", handle],
    ["fjord", body],
    ["kantarell", d("M10 25A11.5 6 0 0 1 21.5 25A11.5 6 0 0 0 33 25V43H10Z")],
    ["blabar", marks],
  ];
}
function knife() {
  const t = (s) => turn(s, 45, 24, 24);
  const blade = d("M17 29V-3A15 32 0 0 1 32 29Z");
  return [
    ["fjord", t(blade)],
    ["blabar", t(rect(17, -3, 5, 32))],
    ["rodbete", t(d("M17 29H28V46A5.5 5.5 0 0 1 17 46Z"))],
    ["kantarell", t(join(rect(17, 33, 11, 3), rect(17, 39, 11, 3)))],
  ];
}
/** Favoritt som ikke er lagret: samme omriss uten flettingen. */
function heartOff() {
  const whole = join(...heart().map(([, shape]) => shape));
  return [["blabar", cut(whole, shrink(whole, 4))]];
}

export const icons = {
  health,
  environment,
  welfare,
  ethics,
  price,
  book,
  ingredient,
  fridge,
  cart,
  heart,
  heartOff,
  pot,
  measuringJug,
  knife,
};
export const palette = {
  rodbete: "#A74761",
  blabar: "#454A78",
  ert: "#91AA61",
  gran: "#4B6B45",
  molte: "#DE963B",
  rust: "#BF6F26",
  kantarell: "#EBC36B",
  fjord: "#52899A",
};
export const monoOpacity = {
  blabar: 1,
  gran: 1,
  rodbete: 0.8,
  rust: 0.8,
  fjord: 0.6,
  molte: 0.5,
  ert: 0.5,
  kantarell: 0.2,
};
