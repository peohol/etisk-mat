/* Tegner ikonene og skriver den samlede ikonfila appen bruker. Se README.md. */
import { mkdirSync, writeFileSync } from "node:fs";
import { optimize } from "svgo";
import { flatten, join, outline, toPath } from "./shapes.mjs";
import { icons, monoOpacity, palette } from "./icons.mjs";

const target = new URL("../../packages/ui/src/icons/", import.meta.url);
/** Ikonene som også står på fargede skårruter. Der trenger de et ark papir bak seg, så den lyse siden blir lys. */
const ON_TILE = ["health", "environment", "welfare", "ethics", "price"];
const PAPER = "#FFFDF7";
/** Desimaler i banene. Ikonene tegnes på 48 × 48 og vises på høyst 32 piksler. */
const PRECISION = 1;

const paths = (layers) =>
  layers.map(([attributes, shape]) => `<path ${attributes} d="${toPath(shape)}"/>`).join("");
const inColor = (layers) =>
  paths(layers.map(([tone, shape]) => [`fill="${palette[tone]}"`, shape]));
/** En tone er dus i ensfarget utgave, med mindre laget selv sier noe annet. */
const inMono = (layers) =>
  paths(
    flatten(layers).map(([tone, shape, opacity = monoOpacity[tone]]) => [
      `fill="currentColor"${opacity === 1 ? "" : ` opacity="${opacity}"`}`,
      shape,
    ]),
  );
const paper = (layers) =>
  paths([[`fill="${PAPER}"`, outline(join(...layers.map(([, shape]) => shape)))]]);

/** Kortere baner, samme tegning. */
const compact = (content) =>
  optimize(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${content}</svg>`, {
    floatPrecision: PRECISION,
    plugins: [{ name: "convertPathData", params: { floatPrecision: PRECISION } }],
  }).data.replace(/^<svg[^>]*>|<\/svg>$/g, "");

const symbols = [];
const drawings = {};
for (const [id, draw] of Object.entries(icons)) {
  const [regular, small] = [draw(false), draw(true)];
  const inkOnly = regular.every(([tone]) => tone === "ink");
  const simplified = inColor(small) !== inColor(regular);
  const add = (suffix, content) =>
    symbols.push(
      `<symbol id="${id}${suffix}" viewBox="0 0 48 48" fill-rule="evenodd">${compact(content)}</symbol>`,
    );

  add("", inkOnly ? inMono(regular) : inColor(regular));
  if (simplified) add("-small", inkOnly ? inMono(small) : inColor(small));
  if (!inkOnly) add("-mono", inMono(small));
  if (ON_TILE.includes(id)) add("-tile", paper(regular) + inColor(regular));
  drawings[id] = { simplified, inkOnly };
}

mkdirSync(target, { recursive: true });
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">\n${symbols.join("\n")}\n</svg>\n`;
writeFileSync(new URL("icons.svg", target), sprite);
writeFileSync(new URL("drawings.generated.json", target), `${JSON.stringify(drawings, null, 2)}\n`);
console.log(`${Object.keys(drawings).length} ikoner, ${Math.round(sprite.length / 1024)} kB.`);
