/* Lager de ferdige tegningene: én SVG per tegning i `svg/`, og de samme lagene som data til verkstedet.
 *
 *   node design/illustrasjonsverksted/bygg.mjs
 */
/* global console */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";
import { URL } from "node:url";
import { optimize } from "svgo";
import { shrink, toPath } from "../ikonverksted/shapes.mjs";
import * as botanisk from "./botanisk.mjs";
import * as naturhandbok from "./naturhandbok.mjs";
import * as retro from "./retro.mjs";
import * as sesong from "./sesong.mjs";
import * as trykk from "./trykk.mjs";

const at = (path) => new URL(path, import.meta.url);
const APP_DATA = "../../apps/web/src/app/illustrasjonsverksted/data/";
const COLORS = JSON.parse(readFileSync(at("farger.json"), "utf8"));

/** Retningene, med fargene de er tegnet for. `thin` er hvor mye streken kan slankes. Den botaniske er alt tynn. */
export const FAMILIES = {
  a: {
    folder: "a-naturhandbok",
    palette: "natur",
    thin: 0.45,
    drawings: { ...naturhandbok.drawings, ...sesong.drawings },
  },
  b: { folder: "b-botanisk", palette: "dempet", drawings: botanisk.drawings },
  c: { folder: "c-retro", palette: "natur", thin: 0.55, drawings: retro.drawings },
  d: { folder: "d-naturhandbok-i-trykk", palette: "natur", thin: 0.45, drawings: trykk.drawings },
};

/** Filnavnene Peder ser når han laster ned. */
const FILE_NAMES = {
  bagEmpty: "tom-handleliste",
  book: "ingen-favoritter",
  noResults: "ingen-treff",
  calendar: "tom-kalender",
  fridge: "hva-kan-jeg-lage",
  pot: "ferdig-matlaging",
  bagFull: "alt-er-handlet",
  brokenEgg: "feilside",
  unplugged: "uten-nett",
  spring: "var",
  summer: "sommer",
  autumn: "host",
  winter: "vinter",
  springWide: "var-bred",
  summerWide: "sommer-bred",
  autumnWide: "host-bred",
  winterWide: "vinter-bred",
};

/** En desimal er en tidel av en tusendel av bredden. Mer synes ikke, og gjør bare filene større. */
const compact = (path) => {
  const { data } = optimize(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path}"/></svg>`, {
    floatPrecision: 1,
    plugins: [{ name: "convertPathData", params: { floatPrecision: 1 } }],
  });
  return /\sd="([^"]*)"/.exec(data)?.[1] ?? "";
};

function build(sheet, thin) {
  const layers = sheet.layers.flatMap(({ tone, shape, group, detail, opacity }) => {
    const path = compact(typeof shape === "string" ? shape : toPath(shape));
    if (!path) return [];
    const slim =
      thin && tone === "ink" && typeof shape !== "string"
        ? compact(toPath(shrink(shape, thin)))
        : "";
    return [
      {
        tone,
        d: path,
        ...(slim && { thin: slim }),
        ...(group && { group }),
        ...(detail && { detail }),
        ...(opacity && { opacity }),
      },
    ];
  });
  return { viewBox: sheet.viewBox ?? "0 0 320 240", layers };
}

/** Redigerbar SVG: deler som hører sammen, ligger i en gruppe med navn. */
function toSvg({ viewBox, layers }, tones) {
  let open = null;
  const body = layers.map(({ tone, d, group = null, opacity }) => {
    const path = `<path fill="${tones[tone]}"${opacity ? ` opacity="${opacity}"` : ""} d="${d}"/>`;
    const step =
      group === open ? "" : `${open ? "</g>\n" : ""}${group ? `<g data-part="${group}">\n` : ""}`;
    open = group;
    return `${step}${path}\n`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill-rule="evenodd">\n${body.join("")}${open ? "</g>\n" : ""}</svg>\n`;
}

export function buildFamily(id) {
  const { drawings, thin } = FAMILIES[id];
  return Object.fromEntries(
    Object.entries(drawings).map(([name, draw]) => [name, build(draw(), thin)]),
  );
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  mkdirSync(at(APP_DATA), { recursive: true });
  rmSync(at("svg/"), { recursive: true, force: true });
  for (const [id, { folder, palette }] of Object.entries(FAMILIES)) {
    const built = buildFamily(id);
    mkdirSync(at(`svg/${folder}/`), { recursive: true });
    for (const [name, drawing] of Object.entries(built)) {
      writeFileSync(
        at(`svg/${folder}/${FILE_NAMES[name]}.svg`),
        toSvg(drawing, COLORS[palette].tones),
      );
    }
    // Årstidene er store og brukes få steder, så de hentes for seg.
    const [seasons, motifs] = [true, false].map((wanted) =>
      Object.fromEntries(
        Object.entries(built).filter(([name]) => name in sesong.drawings === wanted),
      ),
    );
    writeFileSync(at(`${APP_DATA}${id}.generated.json`), `${JSON.stringify(motifs)}\n`);
    if (Object.keys(seasons).length > 0)
      writeFileSync(at(`${APP_DATA}${id}-sesong.generated.json`), `${JSON.stringify(seasons)}\n`);
    console.log(id, Object.keys(built).length, "tegninger");
  }
  writeFileSync(at(`${APP_DATA}colors.generated.json`), `${JSON.stringify(COLORS, null, 2)}\n`);
}
