import { FAMILIES, loadDrawing, MOTIFS, type FamilyId, type Layer, type MotifId } from "./drawings";
import { edgeOf, groupRuns, styledLayers, tonesFor, type Style } from "./Illustration";
import { zip } from "./zip";

/* Tegningene som egne SVG-filer, med fargene og streken som er valgt på skjermen. */

async function svgText(style: Style, motif: MotifId): Promise<string> {
  const drawing = await loadDrawing(style.family, motif);
  if (!drawing) throw new Error("Fant ikke tegningen.");
  const tones = tonesFor(style);
  const path = (layer: Layer) => {
    const edge = edgeOf(layer, style);
    const color = tones[layer.tone];
    return `<path fill="${color}"${edge ? ` stroke="${color}" stroke-width="${edge}"` : ""}${layer.opacity ? ` opacity="${layer.opacity}"` : ""} d="${layer.d}"/>`;
  };
  const body = groupRuns(styledLayers(drawing, style)).map(({ part, layers }) => {
    const paths = layers.map(path).join("\n");
    return part ? `<g data-part="${part}">\n${paths}\n</g>` : paths;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${drawing.viewBox}" fill-rule="evenodd" stroke-linejoin="round">\n${body.join("\n")}\n</svg>\n`;
}
const fileName = (family: FamilyId, motif: MotifId) => `${family}-${MOTIFS[motif].file}.svg`;

export function saveFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Safari henter fila etter at klikket er ferdig.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export async function saveIllustration(style: Style, motif: MotifId): Promise<void> {
  const svg = await svgText(style, motif);
  saveFile(fileName(style.family, motif), new Blob([svg], { type: "image/svg+xml" }));
}
export async function saveFamily(style: Style, motifs: readonly MotifId[]): Promise<void> {
  const files = await Promise.all(
    motifs.map(async (motif) => ({
      name: fileName(style.family, motif),
      text: await svgText(style, motif),
    })),
  );
  const { mark, label } = FAMILIES[style.family];
  const name = `${mark}-${label}`.toLowerCase().replace(/[^a-zæøå0-9]+/g, "-");
  saveFile(`illustrasjoner-${name}.zip`, new Blob([zip(files)], { type: "application/zip" }));
}
