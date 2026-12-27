/* Lager de ferdige SVG-filene og den samlede ikonfila verkstedet i appen bruker. Se README.md. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { flatten, toPath } from "./shapes.mjs";
import { motifs, states } from "./motifs.mjs";

const here = new URL("./", import.meta.url);
const publicDir = new URL("../../apps/web/public/ikonverksted/", here);
const familiesFile = new URL(
  "../../apps/web/src/app/ikonverksted/families.generated.json",
  import.meta.url,
);
const FAMILIES = ["a", "b", "c"];

const paths = (layers) =>
  layers.map(([attributes, shape]) => `<path ${attributes} d="${toPath(shape)}"/>`);
const file = (name, layers) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill-rule="evenodd">\n` +
  `  <title>${name}</title>\n${layers.map((path) => `  ${path}\n`).join("")}</svg>\n`;

rmSync(new URL("svg/", here), { recursive: true, force: true });
const symbols = [];
const families = {};
for (const family of FAMILIES) {
  const { icons, palette, monoOpacity } = await import(`./family-${family}.mjs`);
  families[family] = { palette, smallDrawings: [] };
  const folder = new URL(`svg/${family}/`, here);
  mkdirSync(folder, { recursive: true });
  for (const { id, name, file: fileName } of [...motifs, ...states]) {
    const drawings = [false, true].map((small) => {
      const layers = icons[id](small);
      return {
        color: paths(layers.map(([tone, shape]) => [`fill="${palette[tone]}"`, shape])),
        mono: paths(
          flatten(layers).map(([tone, shape]) => [
            `fill="currentColor"${monoOpacity[tone] ? ` opacity="${monoOpacity[tone]}"` : ""}`,
            shape,
          ]),
        ),
      };
    });
    const hasSmall = drawings[0].color.join() !== drawings[1].color.join();
    if (hasSmall) families[family].smallDrawings.push(id);
    for (const [i, drawing] of drawings.entries()) {
      if (i === 1 && !hasSmall) continue;
      const size = i === 1 ? "small" : "regular";
      writeFileSync(
        new URL(`${fileName}${i === 1 ? "-liten" : ""}.svg`, folder),
        file(name, drawing.color),
      );
      for (const mode of ["color", "mono"]) {
        symbols.push(
          `<symbol id="${family}-${id}-${size}-${mode}" viewBox="0 0 48 48" fill-rule="evenodd">${drawing[mode].join("")}</symbol>`,
        );
      }
    }
  }
}
mkdirSync(publicDir, { recursive: true });
writeFileSync(
  new URL("ikoner.svg", publicDir),
  `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join("\n")}\n</svg>\n`,
);
writeFileSync(familiesFile, `${JSON.stringify(families, null, 2)}\n`);
console.log(`Skrev ${FAMILIES.length * motifs.length} ikoner i ${FAMILIES.length} familier.`);
