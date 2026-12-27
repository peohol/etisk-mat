/* Kontrast mellom to farger etter WCAG 2.2. */

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Fargene i designsystemet som er laget for tekst (se `.em-app` i globals.css). */
export const TEXT_COLORS = [
  { label: "Blekk", variable: "--em-ink" },
  { label: "Dempet blekk", variable: "--em-ink-2" },
  { label: "Svakt blekk", variable: "--em-ink-3" },
  { label: "Terrakotta", variable: "--em-title" },
  { label: "Mørkt fjordgrønt", variable: "--em-accent-ink" },
  { label: "Fjordgrønt", variable: "--em-accent" },
  { label: "Dyp sjøblå", variable: "--em-data-ink" },
  { label: "Brun", variable: "--em-warn-ink" },
  { label: "Rødbete", variable: "--em-danger" },
] as const;

/** Bakgrunnene tekst står på: siden og kortene. */
export const BACKGROUNDS = ["--em-bg", "--em-surface"] as const;
