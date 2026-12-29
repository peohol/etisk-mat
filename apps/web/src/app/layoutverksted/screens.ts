import type { GroupId } from "./settings";

/* Stedene i appen verkstedet kan vise. Noen er samme side, rullet til riktig sted. */

export interface Recipe {
  slug: string;
  title: string;
  /** Skiller korte oppskrifter fra lange i lista. */
  ingredientCount: number;
}

export const SCREEN_SECTIONS = {
  pages: "Sider i appen",
  recipe: "En oppskrift",
  mine: "Mine sider, med eksempler",
  demanding: "Krevende eksempler",
} as const;

export interface Screen {
  id: string;
  label: string;
  section: keyof typeof SCREEN_SECTIONS;
  /** Vises for oppskriften som er valgt. */
  usesRecipe?: boolean;
  path: (slug: string) => string;
  /** Det som skal skje når siden er klar. Gir `false` til det er mulig. */
  prepare?: (doc: Document) => boolean;
}

const HEADER_ROOM = 130;

function scrollToHeading(doc: Document, ...titles: string[]): boolean {
  const heading = [...doc.querySelectorAll("h2")].find((h2) =>
    titles.includes(h2.textContent?.trim() ?? ""),
  );
  if (!heading) return false;
  const top = heading.getBoundingClientRect().top + (doc.scrollingElement?.scrollTop ?? 0);
  doc.defaultView?.scrollTo({ top: top - HEADER_ROOM, behavior: "instant" });
  return true;
}

function scrollToTop(doc: Document): boolean {
  doc.defaultView?.scrollTo({ top: 0, behavior: "instant" });
  return true;
}

const findButton = (doc: Document, text: string) =>
  [...doc.querySelectorAll("button")].find((element) => element.textContent?.includes(text));

const click = (doc: Document, text: string) => findButton(doc, text)?.click();

function openExplanation(doc: Document): boolean {
  if (doc.querySelector(".em-sheet")) return true;
  scrollToHeading(doc, "Vurderinger");
  click(doc, "Hvorfor?");
  return false;
}

function openAllergens(doc: Document): boolean {
  if (doc.querySelector(".lx-avoid")) return true;
  // På mobil kan kontrollen ligge i filteret, som må åpnes først.
  const control = findButton(doc, "Legg til allergen");
  if (control && control.getClientRects().length > 0) control.click();
  else doc.querySelector<HTMLElement>(".lx-toolbar__open")?.click();
  return false;
}

/** Bare mobil har et filter som åpnes. */
function openFilter(doc: Document): boolean {
  const toggle = doc.querySelector<HTMLElement>(".lx-toolbar__open");
  if (
    toggle &&
    toggle.getClientRects().length > 0 &&
    toggle.getAttribute("aria-expanded") !== "true"
  )
    toggle.click();
  return Boolean(toggle);
}

/** Tilbake til «Finn frem». Matlagingsmodus husker ellers hvor man var. */
function restartCooking(doc: Document): boolean {
  if (!doc.querySelector(".emd-cook__stepcard")) return false;
  click(doc, "Start på nytt");
  return true;
}

/** Blar forbi «Finn frem» til første steg der man faktisk lager mat. */
function openFirstCookingStep(doc: Document): boolean {
  const card = doc.querySelector(".emd-cook__stepcard");
  if (!card) return false;
  if (!card.querySelector(".emd-gather")) return true;
  doc.querySelector<HTMLElement>(".emd-cook__next")?.click();
  return false;
}

const recipePath = (slug: string) => `/oppskrifter/${slug}`;
const cookPath = (slug: string) => `${recipePath(slug)}/cook`;
const example = (view: string) => () => `/layoutverksted/side/${view}`;

export const SCREENS: readonly Screen[] = [
  { id: "forside", label: "Forside", section: "pages", path: () => "/" },
  { id: "oppskrifter", label: "Alle oppskriftene", section: "pages", path: () => "/oppskrifter" },
  {
    id: "ingredienser",
    label: "Alle ingrediensene",
    section: "pages",
    path: () => "/ingredienser",
  },
  {
    id: "ingrediens",
    label: "En ingrediens",
    section: "pages",
    path: () => "/ingredienser/kikerter",
  },
  { id: "sok", label: "Søk", section: "pages", path: () => "/sok?q=tomat" },
  { id: "metode", label: "Metode (lang tekst)", section: "pages", path: () => "/metode" },

  {
    id: "oppskrift",
    label: "Oppskrift: toppen",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: scrollToTop,
  },
  {
    id: "ingrediensliste",
    label: "Oppskrift: ingredienser",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Ingredienser"),
  },
  {
    id: "fremgangsmate",
    label: "Oppskrift: fremgangsmåte",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Fremgangsmåte", "Forberedelser", "Tilbereding"),
  },
  {
    id: "vurderinger",
    label: "Oppskrift: skårer",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Vurderinger"),
  },
  {
    id: "forklaring",
    label: "Oppskrift: skår med forklaring",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: openExplanation,
  },
  {
    id: "naring",
    label: "Oppskrift: næring og pris",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Næringsinnhold"),
  },
  {
    id: "finn-frem",
    label: "Matlaging: finn frem",
    section: "recipe",
    usesRecipe: true,
    path: cookPath,
    prepare: restartCooking,
  },
  {
    id: "matlaging",
    label: "Matlaging: et steg",
    section: "recipe",
    usesRecipe: true,
    path: cookPath,
    prepare: openFirstCookingStep,
  },

  {
    id: "dagens-middag",
    label: "Forside med dagens middag",
    section: "mine",
    path: example("dagens-middag"),
  },
  { id: "kjoleskap", label: "Hva kan jeg lage?", section: "mine", path: example("kjoleskap") },
  { id: "favoritter", label: "Favoritter", section: "mine", path: example("favoritter") },
  { id: "handleliste", label: "Handleliste", section: "mine", path: example("handleliste") },
  { id: "kalender", label: "Kalender", section: "mine", path: example("kalender") },

  {
    id: "allergener",
    label: "Allergenvinduet",
    section: "pages",
    path: example("filtre"),
    prepare: openAllergens,
  },
  {
    id: "filtervindu",
    label: "Filteret, åpnet på mobil",
    section: "pages",
    path: example("filtre"),
    prepare: openFilter,
  },
  { id: "filtre", label: "Mange aktive filtre", section: "demanding", path: example("filtre") },
  {
    id: "krevende-kort",
    label: "Lange titler, uten bilde og skår",
    section: "demanding",
    path: example("krevende-kort"),
  },
  {
    id: "krevende-oppskrift",
    label: "Lang oppskrift uten bilde og skår",
    section: "demanding",
    path: example("krevende-oppskrift"),
  },
  {
    id: "ingen-favoritter",
    label: "Tom liste",
    section: "demanding",
    path: example("ingen-favoritter"),
  },
];

/** Hvor man ser virkningen av en gruppe innstillinger. Gruppene som ikke står her, virker overalt. */
export const SCREENS_FOR: Partial<Record<GroupId, readonly [string, ...string[]]>> = {
  home: ["forside", "dagens-middag"],
  card: ["oppskrifter", "forside", "sok", "filtre", "krevende-kort", "dagens-middag"],
  filter: ["oppskrifter", "filtre"],
  recipe: ["oppskrift", "krevende-oppskrift", "ingrediens"],
  ingredients: ["ingrediensliste", "oppskrift", "krevende-oppskrift"],
  steps: ["fremgangsmate", "oppskrift", "krevende-oppskrift"],
  heading: ["ingrediensliste", "oppskrift", "fremgangsmate", "vurderinger", "naring", "ingrediens"],
  facts: ["naring", "vurderinger", "oppskrift", "ingrediens"],
  catalog: ["ingredienser"],
  cook: ["matlaging", "finn-frem"],
  lists: ["handleliste", "favoritter", "kalender", "kjoleskap", "dagens-middag"],
};
