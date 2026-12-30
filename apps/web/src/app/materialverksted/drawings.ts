import canMake from "./drawings/hva-kan-jeg-lage.svg";
import winter from "./drawings/vinter.svg";
import winterBand from "./drawings/vinter-bred.svg";

/** Tegninger i stilen som er valgt (Naturhåndbok i trykk). Årstidene er ikke i bruk i appen, og ligger bare her. */
export const DRAWINGS = {
  canMake: canMake.src,
  winter: winter.src,
  winterBand: winterBand.src,
} as const;
