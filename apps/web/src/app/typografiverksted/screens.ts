/* Stedene i appen verkstedet kan vise. Noen er samme side, rullet til riktig sted. */

export interface Recipe {
  slug: string;
  title: string;
}

export interface Screen {
  id: string;
  label: string;
  /** Vises for oppskriften som er valgt. */
  usesRecipe?: boolean;
  path: (slug: string) => string;
  /** Det som skal skje når siden er klar. Gir `false` til det er mulig. */
  prepare?: (doc: Document) => boolean;
}

function scrollToHeading(doc: Document, ...titles: string[]): boolean {
  const heading = [...doc.querySelectorAll("h2")].find((h2) =>
    titles.includes(h2.textContent?.trim() ?? ""),
  );
  if (!heading) return false;
  const top = heading.getBoundingClientRect().top + (doc.scrollingElement?.scrollTop ?? 0);
  doc.defaultView?.scrollTo({ top: top - 96, behavior: "instant" });
  return true;
}

function scrollToTop(doc: Document): boolean {
  doc.defaultView?.scrollTo({ top: 0, behavior: "instant" });
  return true;
}

function click(doc: Document, text: string): void {
  const button = [...doc.querySelectorAll("button")].find((element) =>
    element.textContent?.includes(text),
  );
  button?.click();
}

function openExplanation(doc: Document): boolean {
  if (doc.querySelector(".em-sheet")) return true;
  scrollToHeading(doc, "Vurderinger");
  click(doc, "Hvorfor?");
  return false;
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

export const SCREENS: readonly Screen[] = [
  { id: "forside", label: "Forsiden", path: () => "/" },
  { id: "oppskrifter", label: "Alle oppskriftene", path: () => "/oppskrifter" },
  {
    id: "oppskrift",
    label: "Hele oppskriften",
    usesRecipe: true,
    path: recipePath,
    prepare: scrollToTop,
  },
  {
    id: "ingredienser",
    label: "Ingredienser",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Ingredienser"),
  },
  {
    id: "fremgangsmate",
    label: "Fremgangsmåte",
    usesRecipe: true,
    path: recipePath,
    prepare: (doc) => scrollToHeading(doc, "Fremgangsmåte", "Forberedelser", "Tilbereding"),
  },
  {
    id: "skar",
    label: "Skår med forklaring",
    usesRecipe: true,
    path: recipePath,
    prepare: openExplanation,
  },
  {
    id: "finn-frem",
    label: "Matlaging: finn frem",
    usesRecipe: true,
    path: (slug) => `${recipePath(slug)}/cook`,
    prepare: restartCooking,
  },
  {
    id: "matlaging",
    label: "Matlaging: et steg",
    usesRecipe: true,
    path: (slug) => `${recipePath(slug)}/cook`,
    prepare: openFirstCookingStep,
  },
  { id: "sok", label: "Søk", path: () => "/sok?q=tomat" },
  { id: "metode", label: "Lang tekst (Metode)", path: () => "/metode" },
  { id: "prove", label: "Vanskelig tekst", path: () => "/typografiverksted/prove" },
];
