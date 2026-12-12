// Vercels «Ignored Build Step» (apps/web/vercel.json, ADR 20261212-d125). Exit 0 = hopp over bygget,
// exit 1 = bygg. Bygger alltid ved tvil: forhåndsvisningsgrener, første utrulling, manglende historikk.
//
// VERCEL_GIT_PREVIOUS_SHA er siste VELLYKKEDE utrulling på grenen. Diffen dekker derfor alle
// endringer som er merget siden da, også når mellomliggende bygg ble hoppet over.

import { execFileSync } from "node:child_process";
import { endredeFiler, lesWorkspace, påvirkerWebDrift, sporedeFiler } from "./omfang.mjs";

const BYGG = 1;
const HOPP_OVER = 0;

function avgjør() {
  const gren = process.env.VERCEL_GIT_COMMIT_REF;
  const forrige = process.env.VERCEL_GIT_PREVIOUS_SHA;
  if (gren !== "main") return [BYGG, `grenen ${gren ?? "(ukjent)"} bygges alltid`];
  if (!forrige) return [BYGG, "ingen tidligere vellykket utrulling å sammenligne med"];

  const rot = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  try {
    execFileSync("git", ["cat-file", "-e", `${forrige}^{commit}`], { cwd: rot, stdio: "ignore" });
  } catch {
    try {
      // Vercel kloner grunt; hent forrige utrullings commit om den mangler.
      execFileSync("git", ["fetch", "--quiet", "--depth=1", "origin", forrige], {
        cwd: rot,
        stdio: "ignore",
      });
    } catch {
      return [BYGG, `fant ikke forrige utrulling (${forrige}) i historikken`];
    }
  }

  const filer = endredeFiler(rot, forrige, "HEAD");
  // Ingen endringer betyr en bevisst ny utrulling (f.eks. etter endrede miljøvariabler).
  if (filer.length === 0) return [BYGG, "ingen nye commits – ny utrulling av samme versjon"];
  if (påvirkerWebDrift(filer, lesWorkspace(rot, sporedeFiler(rot)))) {
    return [
      BYGG,
      `${filer.length} endrede filer siden ${forrige.slice(0, 7)}, minst én påvirker appen`,
    ];
  }
  return [
    HOPP_OVER,
    `${filer.length} endrede filer siden ${forrige.slice(0, 7)} påvirker ikke appen`,
  ];
}

let kode = BYGG;
try {
  const [resultat, grunn] = avgjør();
  kode = resultat;
  console.log(`${resultat === BYGG ? "Bygger" : "Hopper over bygget"}: ${grunn}.`);
} catch (feil) {
  console.log(
    `Bygger (kunne ikke vurdere endringene: ${feil instanceof Error ? feil.message : feil}).`,
  );
}
process.exit(kode);
