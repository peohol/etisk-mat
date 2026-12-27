/* Tegneverktøy for ikonverkstedet. Alle mål er i ikonets rutenett på 48 × 48 enheter.
 *
 * Ikonene bygges av enkle former som slås sammen, trekkes fra og avgrenses her, så de ferdige
 * SVG-ene bare inneholder rene, fylte flater: ingen strek, maske eller utklipp som kan oppføre seg
 * ulikt i ulike programmer.
 */
import initPathKit from "pathkit-wasm/bin/pathkit.js";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PK = await initPathKit({
  wasmBinary: readFileSync(require.resolve("pathkit-wasm/bin/pathkit.wasm")),
});

/** PathKit runder av strek og snitt i hele enheter, så vi regner i stor målestokk og skalerer ned. */
const SCALE = 200;

const scaled = (path, k) => path.transform([k, 0, 0, 0, k, 0, 0, 0, 1]);

/** Form fra en SVG-bane. */
export const d = (data) => scaled(PK.FromSVGString(data), SCALE);
export const circle = (cx, cy, r) => ellipse(cx, cy, r, r);
export const ellipse = (cx, cy, rx, ry) =>
  d(`M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`);
export const rect = (x, y, w, h, r = 0) =>
  r === 0
    ? d(`M${x} ${y}h${w}v${h}h${-w}Z`)
    : d(
        `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}` +
          `h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`,
      );

/** Bane → strek med fast bredde, omgjort til flate. Runde ender som i monogrammet er standard. */
export const line = (data, width, { cap = "ROUND", join = "ROUND" } = {}) =>
  d(data)
    .stroke({
      width: width * SCALE,
      cap: PK.StrokeCap[cap],
      join: PK.StrokeJoin[join],
      miter_limit: 8,
    })
    .simplify();

/** Pennestrøk som går fra bredden w0 til w1 langs en kurve [x0,y0, x1,y1, x2,y2, x3,y3] (eller rett linje). */
export function pen(points, w0, w1) {
  const p = points.length === 4 ? alongLine(points) : points;
  const at = (i) => [p[2 * i], p[2 * i + 1]];
  const normal = (a, b) => {
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(x, y) || 1;
    return [-y / l, x / l];
  };
  const normals = [
    normal(at(0), at(1)),
    normal(at(0), at(2)),
    normal(at(1), at(3)),
    normal(at(2), at(3)),
  ];
  const side = (sign) =>
    [0, 1, 2, 3].map((i) => {
      const w = (sign * (w0 + ((w1 - w0) * i) / 3)) / 2;
      return at(i)
        .map((v, k) => (v + normals[i][k] * w).toFixed(3))
        .join(" ");
    });
  const [a, b] = [side(1), side(-1)];
  const body = d(`M${a[0]}C${a[1]} ${a[2]} ${a[3]}L${b[3]}C${b[2]} ${b[1]} ${b[0]}Z`).simplify();
  return join(body, circle(...at(0), w0 / 2), circle(...at(3), w1 / 2));
}
const alongLine = ([x0, y0, x1, y1]) =>
  [0, 1, 2, 3].flatMap((i) => [x0 + ((x1 - x0) * i) / 3, y0 + ((y1 - y0) * i) / 3]);

/** Gjør lagene adskilte, så ingen flate ligger under en annen (trengs når flatene er halvt gjennomsiktige). */
export const flatten = (layers) =>
  layers.map(([tone, shape, ...rest], i) => {
    const above = layers.slice(i + 1).map((layer) => layer[1]);
    return [tone, above.length ? cut(shape, join(...above)) : shape, ...rest];
  });

const combine =
  (op) =>
  (first, ...rest) =>
    rest.flat().reduce((acc, next) => acc.op(next, op), first.copy());

export const join = (...shapes) => combine(PK.PathOp.UNION)(...shapes.flat());
export const cut = combine(PK.PathOp.DIFFERENCE);
export const clip = combine(PK.PathOp.INTERSECT);

/** Utvider en form med en fast margin (brukes til å lage mellomrom rundt den som ligger foran). */
export const grow = (shape, margin) =>
  join(
    shape,
    shape.copy().stroke({
      width: margin * 2 * SCALE,
      cap: PK.StrokeCap.ROUND,
      join: PK.StrokeJoin.ROUND,
      miter_limit: 4,
    }),
  );
/** Krymper en form med en fast margin. */
export const shrink = (shape, margin) =>
  cut(
    shape,
    shape.copy().stroke({
      width: margin * 2 * SCALE,
      cap: PK.StrokeCap.ROUND,
      join: PK.StrokeJoin.ROUND,
      miter_limit: 4,
    }),
  );
/** Runder av utoverhjørner med radius r. */
export const soften = (shape, r) => grow(shrink(shape, r), r);

const matrix = (a, b, c, e, f, g) => (shape) =>
  shape.copy().transform([a, b, c * SCALE, e, f, g * SCALE, 0, 0, 1]);
export const move = (shape, x, y) => matrix(1, 0, x, 0, 1, y)(shape);
export const turn = (shape, degrees, cx = 24, cy = 24) => {
  const v = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(v), Math.sin(v)];
  return matrix(c, -s, cx - c * cx + s * cy, s, c, cy - s * cx - c * cy)(shape);
};
export const resize = (shape, k, cx = 24, cy = 24) =>
  matrix(k, 0, cx - k * cx, 0, k, cy - k * cy)(shape);
/** Speiler om en loddrett akse. */
export const flip = (shape, cx = 24) => matrix(-1, 0, 2 * cx, 0, 1, 0)(shape);

/** Hele formen sett utenfra, med alle hull fylt. */
export const outline = (shape) =>
  join(
    ...toPath(shape)
      .split(/(?=M)/)
      .map((part) => d(part)),
  );

/** Ferdig bane med to desimaler. Hull tegnes med `fill-rule="evenodd"`. */
export const toPath = (shape) =>
  scaled(shape.copy().simplify(), 1 / SCALE)
    .toSVGString()
    .replace(/-?\d*\.?\d+(?:e-?\d+)?/g, (n) => String(Number(Number(n).toFixed(2))));
