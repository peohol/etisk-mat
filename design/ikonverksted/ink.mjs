/* Pennen i Naturhåndbok: kontur, farge og strøk som alle ikonene i familien deler. Se formsprak.md. */
import { clip, cut, d, flip, grow, join, move, pen, shrink, soften } from "./shapes.mjs";

export const both = (shape, cx = 24) => join(shape, flip(shape, cx));
export const pens = (rows, k = 1) => join(...rows.map(([p, a, b]) => pen(p, a * k, b * k)));

/** Tyngre og jevnere pennestrek i liten utgave, så de tynne partiene ikke forsvinner. */
export const weight = (small) =>
  small ? { w: 3, skew: 0.3, k: 1.2 } : { w: 2.4, skew: 0.65, k: 1 };
/** Kontur som er tynnest mot lyset (øvre venstre) og tykkest i skyggen, som i et stikk. */
export const contour = (shape, { w, skew }, scale = 1) =>
  cut(grow(shape, (w * scale) / 2), move(shrink(shape, (w * scale) / 2), -skew, -skew));
/** Fargen dekker ikke helt ut mot lyset: papiret skinner gjennom på øvre venstre side. */
export const wash = (shape, dx = 3.4, dy = 2.6) => clip(shape, move(shape, dx, dy));

/** Bue i flere pennestrøk som henger sammen. Vinklene er i grader med klokka, der 0 er rett til høyre. */
export function arc(cx, cy, r, from, to, w0, w1) {
  const steps = Math.ceil(Math.abs(to - from) / 60);
  const angle = (i) => ((from + ((to - from) * i) / steps) * Math.PI) / 180;
  const k = (4 / 3) * Math.tan((angle(1) - angle(0)) / 4) * r;
  const at = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const handle = (a, sign) => {
    const [x, y] = at(a);
    return [x - sign * k * Math.sin(a), y + sign * k * Math.cos(a)];
  };
  const width = (i) => w0 + ((w1 - w0) * i) / steps;
  return join(
    ...Array.from({ length: steps }, (_, i) =>
      pen(
        [...at(angle(i)), ...handle(angle(i), 1), ...handle(angle(i + 1), -1), ...at(angle(i + 1))],
        width(i),
        width(i + 1),
      ),
    ),
  );
}

/** Hjørnene i en femtakket stjerne, vekselvis ytterst og innerst. */
export const starPoints = (cx, cy, r) =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = ((i * 36 - 90) * Math.PI) / 180;
    const radius = i % 2 === 0 ? r : r * 0.47;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });
export const starShape = (cx, cy, r) =>
  soften(
    d(
      `M${starPoints(cx, cy, r)
        .map((point) => point.join(" "))
        .join("L")}Z`,
    ),
    r * 0.06,
  );
