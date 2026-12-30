/* D Naturhåndbok i trykk: tegningene fra A med flate farger fra C. Omrisset står bare i skyggen. Se formsprak.md. */
import { cut, grow, move, shrink } from "../ikonverksted/shapes.mjs";
import { motifs, Plate } from "./naturhandbok.mjs";
import { seasons } from "./sesong.mjs";

/** Fargen skyggesiden får, som når to farger ligger over hverandre i et trykk. */
const DEEP = {
  fjord: "hav",
  rodbete: "plomme",
  ert: "skog",
  molte: "leire",
  kantarell: "molte",
  paper: "sand",
  blabaer: "ink",
};
const LINE = 4.2;

export class PrintPlate extends Plate {
  pale = "paper";
  part(shape, tone, { w = LINE, dx = 5.5 } = {}) {
    const flat = tone ?? "paper";
    this.add(flat, shape);
    // Små deler får bare streken. To skygger på et tannet blad blir uro.
    const depth = Math.min(5.5, dx + 1.5);
    if (w > 3.3 && DEEP[flat]) this.add(DEEP[flat], cut(shape, move(shape, -depth * 1.15, -depth)));
    // Hvitt på lys bunn trenger en tynn strek hele veien. Fargede flater klarer seg uten.
    if (flat === "paper") this.add("ink", cut(grow(shape, 0.7), shrink(shape, 0.7)));
    // Åpningen til slutt fjerner spisse fliser der skyggen begynner.
    const shade = cut(grow(shape, w * 0.2), move(shape, -w * 0.62, -w * 0.62));
    return this.add("ink", grow(shrink(shade, 0.4), 0.4));
  }
}
export const drawings = { ...motifs(PrintPlate), ...seasons(PrintPlate) };
