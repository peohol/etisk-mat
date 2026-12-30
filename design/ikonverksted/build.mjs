/* Tegner ikonene og skriver den samlede ikonfila appen bruker. Se README.md. */
import { mkdirSync, writeFileSync } from "node:fs";
import { optimize } from "svgo";
import { flatten, grow, join, outline, toPath } from "./shapes.mjs";
import { icons, monoOpacity, palette } from "./icons.mjs";

const target = new URL("../../packages/ui/src/icons/", import.meta.url);
/** Desimaler i banene. Ikonene tegnes på 48 × 48 og vises på høyst 32 piksler. */
const PRECISION = 1;
/** Den lyse kanten rundt ikonet i mørk modus. */
const EDGE = 1;

const paths = (layers) =>
  layers.map(([attributes, shape]) => `<path ${attributes} d="${toPath(shape)}"/>`).join("");
const inColor = (layers) =>
  paths(layers.map(([tone, shape]) => [`fill="${palette[tone]}"`, shape]));
/** Lys bunn i omrisset av ikonet. Synes bare når `--em-drawing-paper` er satt, altså i mørk modus. */
const paper = (layers) =>
  paths([
    [
      'fill="var(--em-drawing-paper, none)"',
      grow(outline(join(...layers.map(([, shape]) => shape))), EDGE),
    ],
  ]);
/** En tone er dus i ensfarget utgave, med mindre laget selv sier noe annet. */
const inMono = (layers) =>
  paths(
    flatten(layers).map(([tone, shape, opacity = monoOpacity[tone]]) => [
      `fill="currentColor"${opacity === 1 ? "" : ` opacity="${opacity}"`}`,
      shape,
    ]),
  );

/** Kortere baner, samme tegning. */
const compact = (content) =>
  optimize(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${content}</svg>`, {
    floatPrecision: PRECISION,
    plugins: [{ name: "convertPathData", params: { floatPrecision: PRECISION } }],
  }).data.replace(/^<svg[^>]*>|<\/svg>$/g, "");

const symbols = [];
const drawings = {};
for (const [id, motif] of Object.entries(icons)) {
  const [regular, small] = [motif(false), motif(true)];
  const inkOnly = regular.every(([tone]) => tone === "ink");
  const simplified = inColor(small) !== inColor(regular);
  const add = (suffix, content) =>
    symbols.push(
      `<symbol id="${id}${suffix}" viewBox="0 0 48 48" overflow="visible" fill-rule="evenodd">${compact(content)}</symbol>`,
    );

  const draw = (layers) => (inkOnly ? inMono(layers) : paper(layers) + inColor(layers));
  add("", draw(regular));
  if (simplified) add("-small", draw(small));
  if (!inkOnly) add("-mono", inMono(small));
  drawings[id] = { simplified, inkOnly };
}

mkdirSync(target, { recursive: true });
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">\n${symbols.join("\n")}\n</svg>\n`;
writeFileSync(new URL("icons.svg", target), sprite);
writeFileSync(new URL("drawings.generated.json", target), `${JSON.stringify(drawings, null, 2)}\n`);
console.log(`${Object.keys(drawings).length} ikoner, ${Math.round(sprite.length / 1024)} kB.`);
