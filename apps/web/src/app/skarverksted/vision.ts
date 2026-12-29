/* Etterlikning av hvordan sidene ser ut med nedsatt fargesyn. Matrisene er fra Machado, Oliveira og Fernandes (2009) for
 * full svikt i én type tapper, og regnes i lineært lys. */

export const VISIONS = {
  normal: { label: "Vanlig fargesyn", matrix: null },
  gray: {
    label: "Uten farger",
    matrix: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
  },
  protan: {
    label: "Ser ikke rødt (protanopi)",
    matrix: [
      0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
    ],
  },
  deutan: {
    label: "Ser ikke grønt (deuteranopi)",
    matrix: [
      0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
    ],
  },
  tritan: {
    label: "Ser ikke blått (tritanopi)",
    matrix: [
      1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
    ],
  },
} as const satisfies Record<string, { label: string; matrix: readonly number[] | null }>;
export type Vision = keyof typeof VISIONS;
export const VISION_IDS = Object.keys(VISIONS) as [Vision, ...Vision[]];

/** Matrisen slik SVG-filteret vil ha den, med gjennomsiktighet uendret. */
export const filterValues = (matrix: readonly number[]) =>
  [0, 3, 6].map((row) => `${matrix.slice(row, row + 3).join(" ")} 0 0`).join(" ") + " 0 0 0 1 0";
export const visionFilter = (vision: Vision) =>
  VISIONS[vision].matrix ? `url(#syn-${vision})` : undefined;
