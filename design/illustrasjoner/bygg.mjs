/* Skriver tegningene appen bruker, til `packages/ui/src/illustrations/`.
 *
 *   node design/illustrasjoner/bygg.mjs
 *   node design/illustrasjoner/bygg.mjs /tmp/alle   # alle tegningene, også de som ikke er i bruk
 */
/* global console */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { optimize } from "svgo";
import { toPath } from "../ikonverksted/shapes.mjs";
import { drawings as motifs } from "./naturhandbok.mjs";
import { drawings as seasons } from "./sesong.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const COLORS = JSON.parse(readFileSync(at("farger.json"), "utf8"));

/** Tegningene appen bruker, med filnavn. `moving` er laget som får egen fil fordi det beveger seg i appen. */
const IN_USE = {
  bagEmpty: { file: "tom-handleliste" },
  book: { file: "ingen-favoritter" },
  noResults: { file: "ingen-treff" },
  fridge: { file: "hva-kan-jeg-lage" },
  pot: { file: "ferdig-matlaging", moving: "steam" },
  bagFull: { file: "alt-er-handlet" },
  brokenEgg: { file: "feilside" },
};

const color = (tone) => {
  if (!COLORS[tone]) throw new Error(`Fargen «${tone}» finnes ikke i farger.json`);
  return COLORS[tone];
};

/** Én desimal er nok. Mer synes ikke, og gjør bare filene større. */
const compact = (path) => {
  const { data } = optimize(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path}"/></svg>`, {
    floatPrecision: 1,
    plugins: [{ name: "convertPathData", params: { floatPrecision: 1 } }],
  });
  return /\sd="([^"]*)"/.exec(data)?.[1] ?? "";
};

function toSvg({ viewBox = "0 0 320 240" }, layers) {
  const paths = layers
    .map(({ tone, shape }) => ({ tone, d: compact(toPath(shape)) }))
    .filter(({ d }) => d)
    .map(({ tone, d }) => `<path fill="${color(tone)}" d="${d}"/>\n`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill-rule="evenodd">\n${paths.join("")}</svg>\n`;
}

const everything = process.argv[2];
const target = everything ? resolve(everything) : at("../../packages/ui/src/illustrations/");
const wanted = everything
  ? Object.fromEntries(Object.keys({ ...motifs, ...seasons }).map((name) => [name, { file: name }]))
  : IN_USE;

if (!everything) rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const [name, { file, moving }] of Object.entries(wanted)) {
  const sheet = { ...motifs, ...seasons }[name]();
  const write = (suffix, layers) =>
    writeFileSync(join(target, `${file}${suffix}.svg`), toSvg(sheet, layers));
  write(
    "",
    sheet.layers.filter(({ group }) => !moving || group !== moving),
  );
  if (moving)
    write(
      "-bevegelse",
      sheet.layers.filter(({ group }) => group === moving),
    );
}
console.log(Object.keys(wanted).length, "tegninger i", target);
