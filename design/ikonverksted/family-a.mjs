/* A · Nordisk kokebok. Se formsprak.md. */
import {
  circle,
  clip,
  cut,
  d,
  flip,
  grow,
  join,
  line,
  rect,
  resize,
  shrink,
  soften,
  turn,
} from "./shapes.mjs";

const G = 3; // snittet: mellomrom og innskjæringer
const both = (shape) => join(shape, flip(shape));

function health() {
  const arms = line("M8.5 12.5A15.5 15.5 0 0 0 39.5 12.5", 7);
  const torso = d(
    "M17.5 24H30.5L33 44H26.5A1 1 0 0 1 25.5 43V35.5A1.5 1.5 0 0 0 22.5 35.5V43A1 1 0 0 1 21.5 44H15Z",
  );
  return [
    ["ink", join(arms, torso)],
    ["rodbete", circle(24, 10.5, 6)],
  ];
}

function environment() {
  const tree = soften(d("M18.5 2L34.5 39.5H2.5Z"), 1.6);
  const trunk = rect(15.7, 38, 5.6, 7, 1);
  // Snittene går inn vekselvis fra hver side, så treet blir ett bånd som svinger som monogrammet.
  const cuts = [
    line("M0 21.3L20 13", G),
    line("M41 30.5L14.8 19.6", G),
    line("M-4 38.7L23 27.5", G),
  ];
  const back = join(soften(d("M36 14L47 39.5H25Z"), 1.4), rect(33.6, 38, 4.8, 7, 1));
  return [
    ["ert", cut(back, grow(join(tree, trunk), G))],
    ["ink", join(cut(tree, ...cuts), trunk)],
  ];
}

function welfare() {
  const body = d(
    "M38.5 13A6.5 6.5 0 0 0 25.8 11.5C25 18 21.5 21 17 20C13 19 11 14 9.8 9.4C9.4 8 7.6 8 7 9.4C4 16 3.4 24 6.5 30C9.5 36 15.5 39 22 39C32 39 38.5 32 38.5 22Z",
  );
  // Vingen er en liggende U-sving.
  const wing = line("M14.5 24H25A4.25 4.25 0 0 1 25 32.5H16.5", G);
  const comb = join(circle(27.2, 6, 2.7), circle(32, 4.6, 2.9), circle(36.2, 7, 2.3));
  const beak = d("M40.2 11L46 14.5L40.2 18Z");
  const legs = join(line("M18.5 41.5V45", G), line("M26 41.5V45", G));
  return [
    ["ink", cut(body, wing, circle(33.5, 13, 1.4), grow(comb, 1.6))],
    ["rodbete", join(comb, soften(beak, 0.5), legs)],
  ];
}

function ethics() {
  // Tre parallelle fingre med rund ende, som linjene i monogrammet, i grep om den andre hånden.
  const fingers = [line("M34 15.5H23", 6), line("M34 24.5H19.5", 6), line("M34 33.5H23", 6)];
  const grip = join(rect(30, 12.5, 12, 24, 4), rect(38, 16, 10, 17), ...fingers);
  const palm = join(rect(6, 12.5, 20, 24, 4), rect(0, 16, 10, 17), line("M13 15.5L25 7", 6));
  const tilt = (s) => resize(turn(s, -26), 0.92);
  return [
    ["molte", tilt(cut(palm, grow(grip, G)))],
    ["ink", tilt(grip)],
  ];
}

function price() {
  const bar = (y, x) => line(`M${x} ${y}H${x + 19}`, 6);
  const stack = join(bar(41, 7), bar(32, 5.5), bar(23, 7));
  const coin = circle(32.5, 17, 12.5);
  return [
    ["ink", cut(stack, grow(coin, G))],
    ["molte", cut(coin, circle(32.5, 17, 4))],
  ];
}

function book() {
  const page = d(
    "M22.5 12.5C18 9 11 8 5 9.5A2 2 0 0 0 3.5 11.4V36A2 2 0 0 0 6 38C12 37 18 38 22.5 41Z",
  );
  const lines = [line("M-2 18.5H16", G), line("M-2 26H16", G)];
  const mark = d("M32 5H40V25L36 21L32 25Z");
  return [
    ["ink", join(cut(page, ...lines), cut(flip(page), grow(mark, G)))],
    ["rodbete", mark],
  ];
}

function ingredient() {
  const t = (s) => turn(s, 45, 24, 24);
  const root = soften(d("M14 19C14 13.5 34 13.5 34 19C34 29 28 41 24 51C20 41 14 29 14 19Z"), 1.5);
  const cuts = [line("M10 25H24", G), line("M40 32H25", G)];
  const greens = join(line("M24 11V-2", 6), line("M23 11L15 3", 6), line("M25 11L33 3", 6));
  return [
    ["ert", t(clip(greens, rect(0, -10, 48, 22.4)))],
    ["ink", t(cut(root, ...cuts))],
  ];
}

function fridge() {
  const box = cut(d("M9 4H28V44H9A4 4 0 0 1 5 40V8A4 4 0 0 1 9 4Z"), rect(9.5, 8.5, 20, 31, 1.5));
  const shelf = rect(9, 22.5, 19, G);
  const door = soften(d("M31 4L43 9V39L31 44Z"), 1.2);
  const food = join(circle(15.7, 16.4, 4), rect(21.5, 11.5, 4.5, 9, 1.5), rect(12, 28.5, 13, 9, 2));
  return [
    ["ink", join(box, shelf, cut(door, line("M35.5 20V28", G)))],
    ["ert", food],
  ];
}

function cart() {
  const bag = soften(d("M4 20H42L39.5 45H6.5Z"), 3.4);
  const handle = line("M13 22V12.5A7.5 7.5 0 0 1 28 12.5V22", 3.8);
  // Snittene er også linjene i en liste.
  const cuts = [line("M0 28H24", G), line("M0 36H18", G)];
  const leaves = join(line("M36 20V7", 5.5), line("M36 19L43 11", 5.5));
  return [
    ["ink", join(cut(bag, ...cuts), handle)],
    ["ert", clip(leaves, rect(0, 0, 48, 17.2))],
  ];
}

function heart() {
  // To former med rund ende på 45°, som de to halvdelene i monogrammet.
  const r = 12;
  const front = turn(
    join(rect(24 - r, 24.5 - r, 2 * r, 2 * r), circle(24, 24.5 - r, r)),
    45,
    24,
    24.5,
  );
  const back = turn(circle(24, 24.5 - r, r), -45, 24, 24.5);
  return [
    ["ink", cut(back, grow(front, G))],
    ["rodbete", soften(front, 1.2)],
  ];
}

function pot() {
  const body = d("M9 23H39V35A7 7 0 0 1 32 42H16A7 7 0 0 1 9 35Z");
  const handles = both(line("M10 25.2H6.4A2.4 2.4 0 0 0 6.4 30H10", G));
  const lid = join(d("M8 20A16 9.5 0 0 1 40 20Z"), circle(24, 8, 3.2));
  return [
    ["ink", cut(join(body, handles), line("M0 35.4H22", G))],
    ["rodbete", lid],
  ];
}

function measuringJug() {
  const body = soften(d("M3 5H34V38A5 5 0 0 1 29 43H15A5 5 0 0 1 10 38V14Z"), 1.2);
  const handle = line("M33 11.5H37A5.5 5.5 0 0 1 42.5 17V20.5A5.5 5.5 0 0 1 37 26H33", 4);
  const marks = [line("M4 17.5H20", G), line("M4 24H16", G)];
  const level = 31;
  return [
    [
      "ink",
      join(clip(cut(body, ...marks), rect(0, 0, 48, level - G)), clip(handle, rect(32, 0, 16, 48))),
    ],
    ["fjord", clip(body, rect(0, level, 48, 20))],
  ];
}

function knife() {
  const blade = d("M17 3A3 3 0 0 1 20 0 C27 6 30 16 30 27V28H17Z");
  const handle = join(rect(17, 31, 9, 19, 3.5));
  const r = (s) => turn(s, 45, 24, 24);
  return [
    ["fjord", r(blade)],
    ["ink", r(cut(handle, circle(21.5, 37, 1.4), circle(21.5, 44, 1.4)))],
  ];
}

/** Favoritt som ikke er lagret: samme hjerte som omriss, med samme snitt. */
function heartOff() {
  const [[, back], [, front]] = heart();
  const hollow = (s) => cut(s, shrink(s, G));
  return [["ink", join(hollow(front), back)]];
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
  ink: "#3A3F60",
  rodbete: "#A74761",
  ert: "#6F9143",
  molte: "#C27518",
  fjord: "#52899A",
};
/** Mellomrommene skiller delene, så én farge er nok når ikonet må være ensfarget. */
export const monoOpacity = {};
