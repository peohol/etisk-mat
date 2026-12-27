/* Lager de ferdige SVG-filene og den samlede ikonfila verkstedet i appen bruker. Se README.md. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { flatten, join, outline, toPath } from "./shapes.mjs";
import { motifs } from "./motifs.mjs";

const here = new URL("./", import.meta.url);
const publicDir = new URL("../../apps/web/public/ikonverksted/", here);
const drawingsFile = new URL("../../apps/web/src/app/ikonverksted/drawings.generated.json", here);
const FAMILIES = ["a", "b", "c"];
/** Familien Peder valgte. Bare den er med i appen; de to andre ligger som ferdige SVG-filer. */
const CHOSEN = "b";
/** Motivene som også står på fargede skårruter. Der trenger de et ark papir bak seg, så den lyse siden blir lys. */
const ON_TILE = ["health", "environment", "welfare", "ethics", "price"];
const PAPER = "#FFFDF7";

const paths = (layers) =>
  layers.map(([attributes, shape]) => `<path ${attributes} d="${toPath(shape)}"/>`).join("");
const file = (name, content) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill-rule="evenodd">\n` +
  `  <title>${name}</title>\n${content.replaceAll("<path", "  <path").replaceAll("/>", "/>\n")}</svg>\n`;

rmSync(new URL("svg/", here), { recursive: true, force: true });
mkdirSync(publicDir, { recursive: true });

for (const family of FAMILIES) {
  const { icons, palette, monoOpacity } = await import(`./family-${family}.mjs`);
  const folder = new URL(`svg/${family}/`, here);
  mkdirSync(folder, { recursive: true });

  const unnamed = Object.keys(icons).filter((id) => !motifs.some((motif) => motif.id === id));
  if (unnamed.length > 0) throw new Error(`Mangler navn i motifs.mjs: ${unnamed.join(", ")}`);

  /** En tone er dus i ensfarget utgave, med mindre laget selv sier noe annet. */
  const mono = ([tone, shape, opacity = monoOpacity[tone] ?? 1]) => [
    `fill="currentColor"${opacity === 1 ? "" : ` opacity="${opacity}"`}`,
    shape,
  ];
  const draw = (id, small) => {
    const layers = icons[id](small);
    const color = paths(layers.map(([tone, shape]) => [`fill="${palette[tone]}"`, shape]));
    const paper = () => outline(join(...layers.map(([, shape]) => shape)));
    return {
      inkOnly: layers.every(([tone]) => tone === "ink"),
      color,
      tile: ON_TILE.includes(id) ? paths([[`fill="${PAPER}"`, paper()]]) + color : undefined,
      mono: paths(flatten(layers).map(mono)),
    };
  };

  const symbols = [];
  const drawings = {};
  for (const { id, name, file: fileName } of motifs) {
    if (!(id in icons)) continue;
    const regular = draw(id, false);
    const small = draw(id, true);
    const hasSmall = small.color !== regular.color;
    drawings[id] = { small: hasSmall, inkOnly: regular.inkOnly };
    for (const [size, drawing, suffix] of [
      ["regular", regular, ""],
      ...(hasSmall ? [["small", small, "-liten"]] : []),
    ]) {
      writeFileSync(new URL(`${fileName}${suffix}.svg`, folder), file(name, drawing.color));
      for (const mode of drawing.inkOnly ? ["mono"] : ["color", "mono", "tile"]) {
        if (!drawing[mode]) continue;
        symbols.push(
          `<symbol id="${id}-${size}-${mode}" viewBox="0 0 48 48" fill-rule="evenodd">${drawing[mode]}</symbol>`,
        );
      }
    }
  }
  console.log(`${family}: ${Object.keys(drawings).length} ikoner.`);

  if (family === CHOSEN) {
    writeFileSync(
      new URL("ikoner.svg", publicDir),
      `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join("\n")}\n</svg>\n`,
    );
    writeFileSync(drawingsFile, `${JSON.stringify({ palette, drawings }, null, 2)}\n`);
  }
}
