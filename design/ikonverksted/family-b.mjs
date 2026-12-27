/* B · Naturhåndbok. Se formsprak.md. Hver tegning har en forenklet utgave (`small`) under 20 px. */
import {
  circle,
  clip,
  cut,
  d,
  ellipse,
  flip,
  grow,
  join,
  line,
  move,
  pen,
  rect,
  resize,
  shrink,
  soften,
  turn,
} from "./shapes.mjs";
import { both, contour, pens, starPoints, starShape, wash, weight } from "./ink.mjs";
import { icons as appIcons } from "./family-b-app.mjs";
import { icons as glyphs } from "./family-b-glyphs.mjs";

/** Et menneske med armene i været. Klærne har farge, og hele figuren har samme omriss. */
function health(small) {
  const p = weight(small);
  const sweater = d(
    "M17.6 17.4C13.4 17.8 10.6 15.4 8.8 10.6L3.8 12.6C5.6 19.6 10.2 23.4 16.4 24V33.4H31.6V24C37.8 23.4 42.4 19.6 44.2 12.6L39.2 10.6C37.4 15.4 34.6 17.8 30.4 17.4Z",
  );
  const trousers = d("M16.4 31.6H31.6L31 45.2H25.6L24 36.6L22.4 45.2H17Z");
  const hands = both(circle(5.6, 8.4, small ? 3.2 : 3));
  const face = ellipse(24, 9.4, 4.9, 5.6);
  const hair = clip(
    ellipse(24, 8.4, 6.1, 6.4),
    d("M16 0H32V8.6C29.6 8.4 28 7.6 27 6C25.4 8 22.6 8.8 16 9.4Z"),
  );
  const heart = move(
    d("M26.6 28.6L22.9 24.8A2.45 2.45 0 0 1 26.6 21.6A2.45 2.45 0 0 1 30.3 24.8Z"),
    -2.6,
    0.6,
  );
  return [
    ["fjord", wash(trousers, 1.8, 1)],
    ["kantarell", join(cut(wash(sweater, 2, 1.8), trousers), face, hands)],
    [
      "ink",
      join(
        cut(contour(trousers, p, 0.9), sweater),
        contour(sweater, p, 0.9),
        contour(face, p, 0.7),
        contour(hands, p, 0.7),
        hair,
      ),
    ],
    ["rodbete", small ? circle(24, 25, 3.4) : heart],
  ];
}

/** Omrisset av en gran: greinlag som henger litt og smalner av mot toppen. */
const spruce = (x, top, bottom, tiers) => {
  const side = tiers.flatMap(([y, reach, notch], i) => {
    const next = tiers[i + 1];
    return [`Q${x + reach * 0.52} ${y - 2.6} ${x + reach} ${y}`, next ? `L${x + notch} ${y}` : ""];
  });
  const half = d(`M${x} ${top}${side.join("")}L${x} ${bottom}Z`);
  return soften(both(half, x), 0.5);
};
function environment(small) {
  const p = weight(small);
  const old = small
    ? spruce(17.6, 2.6, 38.6, [
        [15.6, 9, 4.4],
        [27.4, 12.4, 6.4],
        [38.6, 15.2],
      ])
    : spruce(17.6, 2.6, 38.6, [
        [12.4, 7, 3.2],
        [21, 10, 4.8],
        [29.8, 12.8, 6.6],
        [38.6, 15.2],
      ]);
  const young = small
    ? spruce(37.4, 17.4, 39.8, [
        [28, 6.6, 3],
        [39.8, 8.8],
      ])
    : spruce(37.4, 17.4, 39.8, [
        [24.8, 5, 2.4],
        [32.2, 7, 3.6],
        [39.8, 8.8],
      ]);
  const trunks = [rect(15.2, 38.6, 4.8, 6.6, 0.6), rect(35.6, 39.8, 3.8, 5.4, 0.6)];
  const gap = grow(old, p.w / 2 + 0.7);
  const needles = small
    ? []
    : [
        pen([19.6, 14.6, 20.6, 16.6, 22, 17.8, 23.6, 18.4], 0.9, 1.6),
        pen([20.4, 23.6, 21.6, 25.8, 23.4, 27, 25.6, 27.4], 0.9, 1.6),
        pen([21.6, 32, 22.8, 34.2, 24.6, 35.4, 27, 35.8], 0.9, 1.6),
      ];
  const cones = small ? [] : [ellipse(12.4, 26.2, 1.5, 2.7), ellipse(16.6, 34.4, 1.6, 2.9)];
  return [
    ["ert", wash(old, 2, 1.8)],
    ["ert", cut(wash(young, 1.6, 1.6), gap)],
    ["ink", join(contour(old, p, 0.92), cut(contour(young, p, 0.88), gap), ...trunks, ...needles)],
    ...(small ? [] : [["molte", join(...cones)]]),
  ];
}

const HEN =
  "M37.6 12.8C36.8 9.6 33.4 8.2 30.4 9.6C27 11.2 27.6 15.4 25.4 18.2C23 21.2 18.4 20.6 14.8 18.4C11.6 16.4 9.4 12.4 6.6 8.4C5.4 11 5 13 5.6 15.2C4.2 16.6 3.8 18.4 4.6 20.4C3.8 22 4.2 24 5.6 25.6C7.6 32.6 14 37.4 22 37.4C31 37.4 38.4 31.4 38.6 23.4C38.7 19.4 37.6 17 37.6 12.8Z";
function welfare(small) {
  const p = weight(small);
  const body = d(HEN);
  const wing = small
    ? pens([[[13.6, 25, 17, 32, 25, 32, 28.6, 25.6], 2, 3.4]])
    : pens([
        [[12.6, 24.6, 15.6, 33, 26, 33.4, 29.4, 24.6], 1.4, 3],
        [[16.6, 24.2, 18.6, 29, 23.6, 29.2, 25.8, 24.6], 1.3, 2.4],
        [[7.4, 13.4, 9, 17, 10.4, 18.6, 12.4, 20], 1.2, 2],
        [[6.6, 19.4, 8.4, 21.4, 10, 22, 11.6, 22.4], 1.2, 2],
      ]);
  const comb = d(
    "M27.2 9.8C24.6 7 26 4 28.6 4.2C29 1.8 32.4 1.4 33.4 3.8C35.6 2.4 38.2 4.2 37.4 7C38.6 7.8 38.4 9.4 37.6 10.4C34.6 7.4 30.4 7.2 27.2 9.8Z",
  );
  const wattle = ellipse(39.6, 20.4, 2.6, 3.9);
  const red = join(comb, wattle);
  const beak = soften(d("M37.6 11.6L44.4 14.4L37.6 16.8Z"), 0.4);
  const legs = pens(
    [
      [[19, 37.6, 19, 43.6], 2.6, 2],
      [[19, 43.4, 14.8, 45.4], 2, 1.3],
      [[19, 43.4, 22.6, 45.6], 2, 1.3],
      [[27.4, 37, 27.4, 43.6], 2.6, 2],
      [[27.4, 43.4, 24, 45.6], 2, 1.3],
      [[27.4, 43.4, 31.6, 45.4], 2, 1.3],
    ],
    p.k,
  );
  return [
    ["kantarell", wash(body)],
    ["rodbete", red],
    [
      "ink",
      join(
        contour(body, p),
        cut(contour(red, p, 0.6), body),
        wing,
        circle(33.2, 13.4, small ? 1.8 : 1.4),
        beak,
        legs,
      ),
    ],
  ];
}

function ethics(small) {
  const p = weight(small);
  const heart = d(
    "M24 43.6C13.6 35.4 4.2 28 4.2 17.4C4.2 10.4 9.2 5.6 15 5.6C19 5.6 22.4 7.8 24 11.6C25.6 7.8 29 5.6 33 5.6C38.8 5.6 43.8 10.4 43.8 17.4C43.8 28 34.4 35.4 24 43.6Z",
  );
  // Skyggen er tre parallelle strøk som følger kanten, slik en kobberstikker former noe rundt.
  const shade = small
    ? []
    : [
        pen([39.6, 18.4, 38.8, 25, 34, 30.4, 28, 35.4], 1.2, 2),
        pen([35.8, 21, 34.4, 25.4, 31.4, 28.8, 28, 31.6], 1, 1.7),
        pen([31.8, 23, 31, 25, 29.8, 26.4, 28.2, 27.8], 0.8, 1.4),
      ];
  return [
    ["rodbete", wash(heart)],
    ["ink", join(contour(heart, p), ...shade)],
  ];
}

function price(small) {
  const p = weight(small);
  const [x, y, r] = [27, 16.5, 13.2];
  const face = circle(x, y, r);
  const hole = circle(x, y, 3.7);
  // Samme mynt sett rett på og fra siden, slik en håndbok viser et funn.
  const rows = [
    [5, 28],
    [8, 33.4],
    [4.4, 38.8],
  ];
  const stack = rows.map(([sx, sy]) => rect(sx, sy, 32, 5.4, 1.2));
  const reeds = small
    ? []
    : rows.flatMap(([sx, sy]) =>
        [4, 7.4, 10.8, 14.2, 17.6, 21, 24.4, 27.8].map((dx) =>
          pen([sx + dx, sy + 2.6, sx + dx, sy + 4.6], 0.9, 1.2),
        ),
      );
  const rim = small
    ? []
    : [clip(cut(circle(x, y, 9.4), circle(x, y, 8.2)), rect(x - 1, y - 12, 14, 24))];
  const gap = grow(face, p.w / 2 + 0.4);
  return [
    ["kantarell", cut(wash(face), hole)],
    ["kantarell", cut(join(...stack), gap)],
    [
      "ink",
      join(
        contour(face, p),
        contour(hole, p, 0.85),
        ...rim,
        cut(join(...stack.map((s) => contour(s, p, 0.9)), ...reeds), gap),
      ),
    ],
  ];
}

function book(small) {
  const p = weight(small);
  const page = d("M24 12.6C19 9 11.5 8.2 4 9.6V37C11.5 35.8 19 36.8 24 40.4Z");
  const right = flip(page);
  const t = (s) => turn(s, 20, 14, 23);
  const leaf = t(d("M14 13.6C19.2 18.6 19.2 26 14 31.4C8.8 26 8.8 18.6 14 13.6Z"));
  const veins = t(
    small
      ? pen([14, 17, 14, 34], 1.6, 2.4)
      : join(
          pen([14, 16, 14, 35], 1, 2.2),
          pens([
            [[14, 22, 11.4, 19.6], 1.4, 0.8],
            [[14, 22, 16.6, 19.6], 1.4, 0.8],
            [[14, 27, 11, 24.4], 1.6, 0.8],
            [[14, 27, 17, 24.4], 1.6, 0.8],
          ]),
        ),
  );
  const ribbon = d("M31.4 6.4H37.2V29L34.3 26L31.4 29Z");
  return [
    ["kantarell", wash(right, 2.4, 0.4)],
    ["ert", leaf],
    ["rodbete", ribbon],
    [
      "ink",
      join(cut(join(contour(page, p), contour(right, p)), ribbon), contour(ribbon, p, 0.7), veins),
    ],
  ];
}

function ingredient(small) {
  const p = weight(small);
  const t = (s) => move(resize(turn(s, 34, 24, 24), 0.93), -0.5, 1.6);
  const root = d(
    "M15.4 17C16.6 12.6 31.4 12.6 32.6 17C34.4 25 28.6 36 24.9 49C24.5 50.3 23.5 50.3 23.1 49C19.4 36 13.6 25 15.4 17Z",
  );
  const rings = pens([
    [[16.2, 22.4, 18, 23.4, 20, 23.6, 22.4, 23.2], 2.6, 1.3],
    [[31.8, 27.6, 30, 28.8, 28, 29, 25.8, 28.6], 2.6, 1.3],
    [[19.2, 33.4, 20.6, 34.2, 22, 34.4, 23.8, 34], 2.4, 1.2],
  ]);
  const hairs = pens([
    [[28.6, 36.6, 32.6, 39], 1.8, 0.9],
    [[20.2, 38.6, 16.2, 41.4], 1.8, 0.9],
  ]);
  const blade = d("M24 15.4C19.6 10 19.6 2.6 24 -3.4C28.4 2.6 28.4 10 24 15.4Z");
  const sides = both(turn(blade, -44, 24, 15.4));
  const ribs = small
    ? []
    : [pen([24, 12, 24, 3], 1.7, 0.9), both(turn(pen([24, 11, 24, 3], 1.6, 0.9), -44, 24, 15.4))];
  const top = cut(
    join(contour(blade, p, 0.9), cut(contour(sides, p, 0.9), blade), ...ribs),
    shrink(root, 0.4),
  );
  const inked = small ? contour(root, p) : join(contour(root, p), rings, hairs);
  return [
    ["ert", t(cut(join(wash(blade, 1.2, 1), wash(sides, 1.2, 1)), root))],
    ["molte", t(wash(root, 3, 0.8))],
    [
      "ink",
      t(
        small
          ? join(
              inked,
              pens([
                [[16.4, 23, 22.6, 24], 3, 2],
                [[31.6, 28.6, 25.6, 29.4], 3, 2],
              ]),
            )
          : inked,
      ),
    ],
    ["ink", t(top)],
  ];
}

function fridge(small) {
  const p = weight(small);
  const box = rect(4.5, 4.5, 23.5, 38, 2);
  const door = soften(d("M28 4.5L42.5 8.5V46L28 42.5Z"), 0.8);
  const bottle = d(
    "M9.8 24V15.4C9.8 13.6 11.6 13.2 11.6 11.6V9.6H15.6V11.6C15.6 13.2 17.4 13.6 17.4 15.4V24Z",
  );
  const cheese = d("M9 37.4L23.6 29.4V37.4Z");
  const ink = [
    contour(box, p),
    contour(door, p),
    pen([4.5, 24, 28, 24], 2, 2.6),
    pen([33.4, 21.6, 33.4, 29], 1.8, 2.6),
    pens([
      [[9.5, 42.5, 9.5, 45.6], 2.6, 2.2],
      [[23, 42.5, 23, 45.6], 2.6, 2.2],
    ]),
  ];
  if (!small)
    ink.push(contour(bottle, { w: 1.9, skew: 0.3 }), contour(cheese, { w: 1.7, skew: 0.2 }));
  return [
    ["fjord", join(wash(door, 3.2, 1.2), small ? bottle : rect(10.4, 17, 6.4, 6.4))],
    ["rodbete", circle(22.4, 19.4, 3.4)],
    ["molte", cheese],
    ["ink", join(...ink)],
  ];
}

function cart(small) {
  const p = weight(small);
  const bag = d(
    "M12 19C6.4 27 4.4 35 8.6 40.4C12.6 45.4 35.4 45.4 39.4 40.4C43.6 35 41.6 27 36 19Z",
  );
  const step = small ? 16 : 10;
  const strands = [];
  for (let i = -3; i <= 6; i++) {
    const x = 24 + (i - 0.5) * step;
    strands.push(
      line(`M${x - 16} 16L${x + 16} 48`, small ? 2 : 1.6),
      line(`M${x + 16} 16L${x - 16} 48`, small ? 2 : 1.6),
    );
  }
  const handles = join(line("M14 18.5C13.4 1.4 34.6 1.4 34 18.5", p.w * 1.05));
  const tomato = circle(17.6, 33.6, 7.8);
  const leaf = circle(31.4, 34, 7.4);
  return [
    ["ert", leaf],
    ["rodbete", tomato],
    [
      "ink",
      join(contour(bag, p), clip(join(...strands), bag), handles, pen([12, 19, 36, 19], 2.6, 3.4)),
    ],
  ];
}

/** Favoritt. Stjernen er foldet som en julestjerne av strå: hver takk har en lys og en mørk side. */
function favorite(small) {
  const p = weight(small);
  const star = starShape(24, 25.4, 22.2);
  const folds = small
    ? []
    : starPoints(24, 25.4, 22.2)
        .filter((_, i) => i % 2 === 0)
        .map(([x, y]) => pen([24, 25.4, 24 + (x - 24) * 0.74, 25.4 + (y - 25.4) * 0.74], 2.2, 0.9));
  return [
    ["molte", small ? star : wash(star, 2.4, 2), 0.75],
    ["ink", join(contour(star, p), ...folds)],
  ];
}

function pot(small) {
  const p = weight(small);
  const body = d(
    "M8.6 22H39.4V35.4C39.4 39.6 36.6 42.4 32.4 42.4H15.6C11.4 42.4 8.6 39.6 8.6 35.4Z",
  );
  const lid = d("M7 21C9 13 16 10.4 24 10.4C32 10.4 39 13 41 21Z");
  const ears = both(line("M8.6 26.6H5.6C1.6 26.6 1.6 33 5.6 33H8.6", p.w * 1.05));
  const hatch = small
    ? []
    : [
        [35.4, 25.6, 34],
        [32, 25.6, 37.6],
        [28.6, 27.6, 38.6],
        [25.2, 31, 38.6],
      ].map(([x, a, b]) => pen([x, a, x, b], 1.9, 1));
  return [
    ["fjord", join(wash(body), wash(lid, 3.4, 2))],
    [
      "ink",
      join(contour(body, p), contour(lid, p), ears, ...hatch, contour(circle(24, 7, 2.7), p, 0.9)),
    ],
  ];
}

function measuringJug(small) {
  const p = weight(small);
  const body = d(
    "M4 6H33V37.6C33 40.8 31 42.6 28 42.6H15.4C12.4 42.6 10.4 40.8 10.4 37.6V15.6C10.4 11.6 6.4 10 4 6Z",
  );
  const handle = line(
    "M33 11H36.4C40.4 11 42.6 13.4 42.6 17V23.6C42.6 27.4 40.4 29.6 36.4 29.6H33",
    p.w * 1.15,
  );
  const marks = small
    ? [pen([32, 15, 25, 15], 2.8, 2.2), pen([32, 30, 25, 30], 2.8, 2.2)]
    : [
        [12.6, 25],
        [16.8, 28],
        [21, 25],
        [25.2, 28],
        [29.4, 25],
        [33.6, 28],
      ].map(([y, x]) => pen([32, y, x, y], 1.9, 1.1));
  const liquid = clip(shrink(body, 0.6), rect(0, 22.4, 48, 30));
  return [
    ["fjord", liquid],
    ["ink", join(contour(body, p), handle, ...marks, pen([10.4, 22.4, 21, 22.4], 2.2, 1.2))],
  ];
}

function knife(small) {
  const p = weight(small);
  const t = (s) => turn(s, 45, 24, 24);
  const blade = d("M17.6 29V1C17.6 -1 19 -2 20.6 -1C27 4 30.6 14 30.6 29Z");
  const handle = d(
    "M18.4 32H28C27.4 38 28.6 43 29.4 48C29.6 50 28.6 51 27 51H20.6C19 51 18.2 50 18.2 48Z",
  );
  const grain = small
    ? []
    : [
        pen([21.6, 35, 21, 40, 22, 44, 21.4, 48], 1.7, 0.9),
        pen([25.4, 35, 24.8, 39, 26.2, 43, 26, 48], 1.7, 0.9),
      ];
  return [
    ["molte", t(wash(handle, 2, 1.6))],
    ["fjord", t(wash(blade, 5.4, 0))],
    [
      "ink",
      t(
        join(
          contour(blade, p),
          contour(handle, p),
          ...grain,
          pen([17.6, 30.6, 30.6, 30.6], 3.2, 3.2),
        ),
      ),
    ],
  ];
}

/** Favoritt som ikke er lagret: bare omrisset. */
function favoriteOff(small) {
  return [["ink", contour(starShape(24, 25.4, 22.2), weight(small))]];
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
  favorite,
  favoriteOff,
  pot,
  measuringJug,
  knife,
  ...appIcons,
  ...glyphs,
};
export const palette = {
  ink: "#24352D",
  rodbete: "#B04C69",
  ert: "#91AA61",
  molte: "#DE963B",
  kantarell: "#EBC36B",
  fjord: "#7FB0BE",
};
export const monoOpacity = {
  ink: 1,
  rodbete: 0.45,
  ert: 0.4,
  molte: 0.4,
  kantarell: 0.3,
  fjord: 0.35,
};
