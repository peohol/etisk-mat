/* Parametrisk geometri for Etisk mat-monogrammet (U-modulen).
 *
 * Dette er den delte kilden til sannhet for selve formen: både det statiske brandmerket
 * (`BrandMark`) og den animerte lasteindikatoren bygges herfra, slik at logoen defineres
 * ett sted. Tro port av `drawUnit` i design/logo_parametrisk_app.html.
 *
 * Logoen bygges av tre parallelle rektangler (linjene), to halvsirkelformede U-svinger og
 * to halvsirkelformede endekapper (tegnet som hele sirkler bak rektanglene). Hele symbolet
 * settes sammen av to slike moduler der den andre er punktspeilet (180°-symmetri), og roteres
 * −45° i `BrandMark`/indikatoren.
 */

export type BrandMarkParams = {
  /** Linjetykkelse i logoens interne koordinatsystem (logo-appens «Linjetykkelse»). */
  thickness: number;
  /** Rektangellengde (logo-appens «Rektangellengde»). */
  lineLength?: number;
  /** Ytre svingdiameter (logo-appens «Svingdiameter»). */
  turnDiameter?: number;
};

export type Rect = { x: number; y: number; width: number; height: number };
export type Circle = { cx: number; cy: number; r: number };

export type UModuleGeometry = {
  /** De to U-svingene som SVG-`d`-attributter (tegnes med `fill-rule="evenodd"`). */
  paths: [string, string];
  /** De tre rektanglene (linjene). */
  rects: Rect[];
  /** De to endekappene. */
  circles: Circle[];
};

/** Logo-appens standardinnstillinger: tykkelse 50, lengde 150, diameter 200. */
export const BRAND_MARK_DEFAULTS = {
  thickness: 50,
  lineLength: 150,
  turnDiameter: 200,
} as const;

/** Venstrevendt halvring: ytre halvsirkel ned, så indre (negativ) halvsirkel opp igjen. */
function halfAnnulusPath(cx: number, cy: number, outerR: number, innerR: number): string {
  return [
    `M ${cx} ${cy - outerR}`,
    `A ${outerR} ${outerR} 0 0 0 ${cx} ${cy + outerR}`,
    `L ${cx} ${cy + innerR}`,
    `A ${innerR} ${innerR} 0 0 1 ${cx} ${cy - innerR}`,
    "Z",
  ].join(" ");
}

/**
 * Bygger geometrien for én U-modul ved en gitt linjetykkelse. Svingdiameteren holdes konstant,
 * så symbolets ramme (og dermed bredden) vokser lite med tykkelsen – det er linjene som blir
 * tykkere. Forutsetning: `turnDiameter` > 2 × `thickness` (ellers blir den indre svingen negativ).
 */
export function buildUModule({
  thickness,
  lineLength = BRAND_MARK_DEFAULTS.lineLength,
  turnDiameter = BRAND_MARK_DEFAULTS.turnDiameter,
}: BrandMarkParams): UModuleGeometry {
  const t = thickness;
  const L = lineLength;
  const outerR = turnDiameter / 2;
  const innerR = outerR - t;
  const spacing = turnDiameter - t;
  // Liten overlapp så delene møtes uten synlige skjøter.
  const overlap = Math.max(0.5, t * 0.015);

  return {
    paths: [
      halfAnnulusPath(0, spacing / 2, outerR, innerR),
      halfAnnulusPath(0, spacing * 1.5, outerR, innerR),
    ],
    rects: [
      { x: -overlap, y: -t / 2, width: L + overlap, height: t },
      { x: -overlap, y: spacing - t / 2, width: L + overlap, height: t },
      { x: -overlap, y: 2 * spacing - t / 2, width: L + 2 * overlap, height: t },
    ],
    circles: [
      { cx: L, cy: 0, r: t / 2 },
      { cx: L, cy: spacing, r: t / 2 },
    ],
  };
}

/**
 * Transformasjonen som lager den andre (punktspeilede) U-modulen. Translasjonen avhenger av
 * tykkelsen via `spacing`, så den må regnes ut på nytt når tykkelsen animeres.
 */
export function uModuleMirror({
  thickness,
  lineLength = BRAND_MARK_DEFAULTS.lineLength,
  turnDiameter = BRAND_MARK_DEFAULTS.turnDiameter,
}: BrandMarkParams): string {
  const spacing = turnDiameter - thickness;
  return `matrix(-1 0 0 -1 ${2 * lineLength} ${4 * spacing})`;
}
