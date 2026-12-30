/* Sidene verkstedet viser: ekte sider i appen med ekte innhold, og to prøvesider som bare finnes her. */

export const WORKSHOP_PATH = "/materialverksted";
export interface Screen {
  label: string;
  path: string;
  /** Det som skal skje når siden er klar. Gir `false` til det er mulig. */
  prepare?: (doc: Document) => boolean;
}

function scrollTo(doc: Document, target: Element | null | undefined): boolean {
  if (!target) return false;
  const top = target.getBoundingClientRect().top + (doc.scrollingElement?.scrollTop ?? 0);
  doc.defaultView?.scrollTo({ top: top - 90, behavior: "instant" });
  return true;
}
const heading = (doc: Document, text: RegExp) =>
  [...doc.querySelectorAll("h2, h3")].find((element) => text.test(element.textContent ?? ""));

const RECIPE = "/oppskrifter/bananbrod";
export const SCREENS = {
  list: { label: "Oppskriftene", path: "/oppskrifter" },
  recipe: { label: "En oppskrift", path: RECIPE },
  steps: {
    label: "Fremgangsmåten",
    path: RECIPE,
    prepare: (doc) => scrollTo(doc, heading(doc, /^(Tilbereding|Fremgangsmåte)/)),
  },
  ingredient: { label: "En ingrediens", path: "/ingredienser/havregryn" },
  buttons: { label: "Knapper og filtre", path: `${WORKSHOP_PATH}/side/knapper` },
  drawings: { label: "Illustrasjoner", path: `${WORKSHOP_PATH}/side/tegninger` },
  text: { label: "Mye tekst", path: "/metode" },
  cook: { label: "Matlagingen", path: `${RECIPE}/cook` },
  front: { label: "Forsiden", path: "/" },
} as const satisfies Record<string, Screen>;
export type ScreenId = keyof typeof SCREENS;
export const SCREEN_IDS = Object.keys(SCREENS) as [ScreenId, ...ScreenId[]];
