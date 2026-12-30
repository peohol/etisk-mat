/** Alt et materiale kan stilles på. 1 er slik materialet er laget. Hvert materiale bruker bare noen av dem. */
export interface Params {
  strength: number;
  scale: number;
  relief: number;
  particles: number;
  fibres: number;
  fibreLength: number;
  flecks: number;
  clouds: number;
  /** Bredden på de langsomme variasjonene, i CSS-piksler. */
  cloudSize: number;
  uneven: number;
  /** Keramikk: hvor blank glasuren er, hvor samlet refleksen er, og hvor tykk kanten ser ut. */
  gloss: number;
  focus: number;
  rim: number;
  /** Filmkorn: se film.ts. */
  clump: number;
  tonal: number;
  chroma: number;
  protect: number;
  seed: number;
}

export const BASE_PARAMS: Params = {
  strength: 1,
  scale: 1,
  relief: 1,
  particles: 1,
  fibres: 1,
  fibreLength: 1,
  flecks: 1,
  clouds: 1,
  cloudSize: 340,
  uneven: 1,
  gloss: 1,
  focus: 1,
  rim: 1,
  clump: 0.2,
  tonal: 0,
  chroma: 0,
  protect: 0.85,
  seed: 7,
};
export type ParamKey = keyof Params;
