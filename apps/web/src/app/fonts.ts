import localFont from "next/font/local";

/* Skriftene i appen (se design/typografi.md). Filene ligger hos oss, så ingenting hentes fra andre. Hver skrift gis
 * videre som en CSS-variabel, og tokenene i globals.css bestemmer hvor den brukes. */

const literata = localFont({
  src: "./fonts/literata.woff2",
  weight: "400 600",
  variable: "--font-literata",
  adjustFontFallback: "Times New Roman",
});

const sourceSans = localFont({
  src: [
    { path: "./fonts/source-sans-3.woff2", weight: "200 900", style: "normal" },
    { path: "./fonts/source-sans-3-italic.woff2", weight: "200 900", style: "italic" },
  ],
  variable: "--font-source-sans",
  // Skriften er tegnet mindre enn andre. Slik blir den like stor som teksten ellers, uten egne størrelser i hele appen.
  declarations: [{ prop: "size-adjust", value: "108.5%" }],
  adjustFontFallback: false,
});

const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-mono-600.woff2", weight: "600" },
  ],
  variable: "--font-plex-mono",
  adjustFontFallback: false,
  preload: false,
});

export const fontVariables = [literata, sourceSans, plexMono]
  .map(({ variable }) => variable)
  .join(" ");
