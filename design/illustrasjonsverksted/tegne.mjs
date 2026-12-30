/* Tegneverktøyet illustrasjonene deler. Formene bygger på verktøyet til ikonene, så familiene har samme grunnlag. */
import { clip, cut, d, grow, join, move, shrink } from "../ikonverksted/shapes.mjs";

const UNIT = 200;

/* ── Kurver gjennom punkter ─────────────────────────────────────────────────────────────────────────────────────── */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = ([x, y]) => Math.hypot(x, y);
const unit = (v) => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l];
};
const f = (n) => Number(n.toFixed(2));

/** Bézier-ledd gjennom punktene. Et punkt med et tredje ledd (`[x, y, 1]`) er et hjørne. */
function segments(points, closed) {
  const n = points.length;
  const at = (i) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  const result = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p, q] = [at(i), at(i + 1)];
    const reach = len(sub(q, p)) / 2.8;
    const out = p[2] || (!closed && i === 0) ? null : unit(sub(q, at(i - 1)));
    const into = q[2] || (!closed && i === n - 2) ? null : unit(sub(at(i + 2), p));
    const a = out ? [p[0] + out[0] * reach, p[1] + out[1] * reach] : null;
    const b = into ? [q[0] - into[0] * reach, q[1] - into[1] * reach] : null;
    // Et ende- eller hjørnepunkt peker mot håndtaket til naboen, så buen ikke knekker.
    const third = (from, to) => [from[0] + (to[0] - from[0]) / 3, from[1] + (to[1] - from[1]) / 3];
    result.push([a ?? third(p, b ?? q), b ?? third(q, a ?? p), q]);
  }
  return result;
}
const trace = (points, closed) =>
  segments(points, closed)
    .map((s) => `C${s.map(([x, y]) => `${f(x)} ${f(y)}`).join(" ")}`)
    .join("");
export const curve = (points) => `M${f(points[0][0])} ${f(points[0][1])}${trace(points, false)}`;
/** Lukket, myk form gjennom punktene. */
export const blob = (...points) =>
  d(`M${f(points[0][0])} ${f(points[0][1])}${trace(points, true)}Z`);

/** Penselstrøk gjennom punktene. Bredden går jevnt gjennom verdiene i `widths`. */
export function brush(points, ...widths) {
  return d(brushPath(points, widths));
}
export function brushPath(points, widths) {
  const n = points.length;
  const width = (i) => {
    if (widths.length === 1) return widths[0];
    const t = (i / (n - 1)) * (widths.length - 1);
    const k = Math.min(widths.length - 2, Math.floor(t));
    return widths[k] + (widths[k + 1] - widths[k]) * (t - k);
  };
  const side = (sign) =>
    points.map((p, i) => {
      const [tx, ty] = unit(sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]));
      const w = (sign * width(i)) / 2;
      return [p[0] - ty * w, p[1] + tx * w];
    });
  const [left, right] = [side(1), side(-1).reverse()];
  const cap = (w, [x, y]) => `A${f(w / 2)} ${f(w / 2)} 0 0 0 ${f(x)} ${f(y)}`;
  return `M${f(left[0][0])} ${f(left[0][1])}${trace(left, false)}${cap(width(n - 1), right[0])}${trace(right, false)}${cap(width(0), left[0])}Z`;
}

/* ── Fra form til punkter ───────────────────────────────────────────────────────────────────────────────────────── */

const bez = (p, t) => {
  const u = 1 - t;
  const k =
    p.length === 3 ? [u * u, 2 * u * t, t * t] : [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
  return [0, 1].map((axis) => p.reduce((sum, q, i) => sum + q[axis] * k[i], 0));
};
/** Formen som mangekanter, én per ledd. */
export function polygons(shape) {
  const rings = [];
  let ring = [];
  for (const [verb, ...v] of shape.toCmds()) {
    const xy = [];
    for (let i = 0; i + 1 < v.length; i += 2) xy.push([v[i] / UNIT, v[i + 1] / UNIT]);
    const last = ring[ring.length - 1];
    if (verb === 0) {
      if (ring.length > 2) rings.push(ring);
      ring = [xy[0]];
    } else if (verb === 1) ring.push(xy[0]);
    else if (verb === 2 || verb === 4) {
      const p = [last, ...xy];
      const steps = Math.max(2, Math.ceil(len(sub(p[p.length - 1], p[0])) / 3));
      for (let i = 1; i <= steps; i++) ring.push(bez(p, i / steps));
    } else if (verb === 3) {
      const w = v[4];
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const k = [(1 - t) ** 2, 2 * w * t * (1 - t), t * t];
        const s = k[0] + k[1] + k[2];
        ring.push([0, 1].map((a) => (last[a] * k[0] + xy[0][a] * k[1] + xy[1][a] * k[2]) / s));
      }
    }
  }
  if (ring.length > 2) rings.push(ring);
  return rings;
}

export function random(seed) {
  let a = seed * 0x9e3779b1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parallelle linjer i `angle` grader med `gap` mellom, klippet til formen. Gir endepunkter. */
export function scan(shape, angle, gap, offset = 0) {
  const a = (angle * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const rings = polygons(shape).map((ring) =>
    ring.map(([x, y]) => [x * c + y * s, -x * s + y * c]),
  );
  const ys = rings.flat().map(([, y]) => y);
  const result = [];
  if (ys.length === 0) return result;
  for (let y = Math.min(...ys) + gap * (0.5 + offset); y < Math.max(...ys); y += gap) {
    const hits = [];
    for (const ring of rings) {
      ring.forEach(([x1, y1], i) => {
        const [x2, y2] = ring[(i + 1) % ring.length];
        if (y1 > y !== y2 > y) hits.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      });
    }
    hits.sort((p, q) => p - q);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const back = (x) => [x * c - y * s, x * s + y * c];
      if (hits[i + 1] - hits[i] > 0.8) result.push([back(hits[i]), back(hits[i + 1])]);
    }
  }
  return result;
}

/** Skravering: tilspissede strøk fra den ene kanten av formen og innover. */
export function hatch(
  shape,
  {
    angle = 90,
    gap = 6,
    w = 2,
    tip = 0.6,
    reach = 1,
    vary = 0.25,
    bend = 0,
    flip = false,
    seed = 1,
  },
) {
  const next = random(seed);
  const strokes = scan(shape, angle, gap).map(([p, q]) => {
    const [from, to] = flip ? [q, p] : [p, q];
    const part = reach * (1 - vary * next());
    const end = [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
    const l = len(sub(end, from));
    const [nx, ny] = unit([-(end[1] - from[1]), end[0] - from[0]]);
    const mid = [(from[0] + end[0]) / 2 + nx * bend * l, (from[1] + end[1]) / 2 + ny * bend * l];
    return brushPath([from, mid, end], [w, (w + tip) / 2, tip]);
  });
  return strokes.length ? d(strokes.join("")) : null;
}

export const union = (...shapes) => join(shapes.flat().filter(Boolean));
export const mirror = (points, cx) => points.map(([x, y, k]) => [2 * cx - x, y, k]);

/** Kontur som er tynn mot lyset oppe til venstre og tykk i skyggen, som i ikonene. */
export const contour = (shape, w, skew = w * 0.27) =>
  cut(grow(shape, w / 2), move(shrink(shape, w / 2), -skew, -skew));
export const wash = (shape, dx, dy) => clip(shape, move(shape, dx, dy));

/* ── Lag ────────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** Samler lagene i en tegning, bakfra og fram. */
export class Sheet {
  layers = [];
  #group = null;
  #detail = false;
  add(tone, shape, { opacity } = {}) {
    if (shape) {
      this.layers.push({ tone, shape, group: this.#group, detail: this.#detail, opacity });
    }
    return this;
  }
  /** Lagene som beveger seg sammen. */
  group(name, draw) {
    const before = this.#group;
    this.#group = name;
    draw();
    this.#group = before;
    return this;
  }
  /** Lagene som er borte i den forenklede utgaven. */
  detail(draw) {
    this.#detail = true;
    draw();
    this.#detail = false;
    return this;
  }
}
