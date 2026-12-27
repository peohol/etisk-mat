/* B · Naturhåndbok: småtegnene for handlinger. Bare pennestrøk i én farge, så de følger teksten de står ved.
 * De brukes nesten alltid under 20 piksler og har derfor kraftig strek i begge utgaver. */
import { join, pen, turn } from "./shapes.mjs";
import { arc, pens } from "./ink.mjs";

const THIN = 3;
const THICK = 4.8;
const ink = (...shapes) => [["ink", join(...shapes)]];

const arrowRight = pens([
  [[18, 9, 23, 15, 27.4, 19.6, 31.4, 24], THIN, THICK],
  [[31.4, 24, 27.4, 28.4, 23, 33, 18, 39], THICK, THIN],
]);
const chevron = () => ink(arrowRight);
const back = () => ink(turn(arrowRight, 180));
const chevronDown = () => ink(turn(arrowRight, 90));
const close = () =>
  ink(
    pen([11.4, 12.4, 19, 19, 29, 29, 36.6, 36], THIN, THICK),
    pen([36.6, 11.6, 29.4, 19, 19, 29, 11.4, 36.6], THIN, THICK),
  );
const check = () =>
  ink(
    pen([8, 26, 12, 28, 16, 32, 18.6, 37], THIN, THICK),
    pen([18.6, 37, 23, 27, 31, 17, 41, 10], THICK, THIN),
  );
const horizontal = pen([8, 24, 40, 24], THIN, THICK);
const plus = () => ink(horizontal, pen([24, 8, 24, 40], THIN, THICK));
const minus = () => ink(horizontal);
const external = () =>
  ink(
    pen([21, 27, 27, 21, 33, 15, 40, 8], THIN, 3.6),
    pen([28, 8, 40, 8], THIN, 3.8),
    pen([40, 8, 40, 20], 3.8, THIN),
    pen([18, 12, 8, 12], THIN, THIN),
    pen([8, 12, 8, 40], THIN, 3.8),
    pen([8, 40, 36, 40], 3.8, THICK),
    pen([36, 40, 36, 30], THICK, THIN),
  );
/** Bytte: to piler som går hver sin vei. */
const oneWay = join(
  pen([6, 17, 16, 14.6, 28, 14.6, 40, 16.4], THIN, THICK),
  pen([31.6, 7, 34, 11, 37, 14, 40, 16.4], THIN, THICK),
  pen([40, 16.4, 36, 18, 33, 20, 30.6, 23], THICK, THIN),
);
const swap = () => ink(oneWay, turn(oneWay, 180));
/** Merker et allergen i en liste. Uten bilde av mat, så det ikke kan leses som et bestemt allergen. */
const ban = () =>
  ink(
    arc(24, 24, 18, 200, 290, THIN, THIN),
    arc(24, 24, 18, 290, 405, THIN, THICK),
    arc(24, 24, 18, 45, 200, THICK, THIN),
    pen([12, 12, 36, 36], THIN, THICK),
  );
const restart = () =>
  ink(
    arc(24, 25, 15.8, -100, 195, THICK, THIN),
    pen([21.2, 9.4, 23, 7.4, 25.4, 5.4, 28.8, 3.4], THICK, THIN),
    pen([21.2, 9.4, 23.6, 11.4, 26, 13.8, 28.4, 17], THICK, THIN),
  );

export const icons = {
  back,
  chevron,
  chevronDown,
  close,
  check,
  plus,
  minus,
  external,
  swap,
  restart,
  ban,
};
