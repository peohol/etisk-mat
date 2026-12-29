import type { GroupId } from "./settings";

/* Stedene verkstedet kan vise: ekte sider i appen, og prøvesider som bare finnes her. */

export const RECIPE_KINDS = [
  { id: "weak", label: "Med svakt grunnlag" },
  { id: "uneven", label: "Store forskjeller mellom skårene" },
  { id: "low", label: "Med en lav skår" },
  { id: "high", label: "Gode skårer hele veien" },
  { id: "other", label: "Andre" },
] as const;
export type RecipeKind = (typeof RECIPE_KINDS)[number]["id"];

export interface Recipe {
  slug: string;
  title: string;
  kind: RecipeKind;
}

export const SCREEN_SECTIONS = {
  lab: "Prøv skårene",
  pages: "Ekte sider i appen",
  recipe: "En ekte oppskrift",
  ideas: "Der skårene kan brukes senere",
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

function scrollTo(doc: Document, target: Element | null | undefined): boolean {
  if (!target) return false;
  const top = target.getBoundingClientRect().top + (doc.scrollingElement?.scrollTop ?? 0);
  doc.defaultView?.scrollTo({ top: top - HEADER_ROOM, behavior: "instant" });
  return true;
}
const scrollToRatings = (doc: Document) => scrollTo(doc, doc.querySelector("#vurderinger"));

function scrollToTop(doc: Document): boolean {
  doc.defaultView?.scrollTo({ top: 0, behavior: "instant" });
  return true;
}

const findButton = (doc: Document, text: string) =>
  [...doc.querySelectorAll("button")].find((element) => element.textContent?.includes(text));

function openExplanation(doc: Document): boolean {
  if (doc.querySelector(".em-sheet")) return true;
  scrollToRatings(doc);
  findButton(doc, "Hvorfor?")?.click();
  return false;
}

/** På smale skjermer må filteret åpnes. På brede står det alltid framme. */
function showScoreFilter(doc: Document): boolean {
  const filter = [...doc.querySelectorAll("[data-skar=filter]")].find(
    (element) => element.getClientRects().length > 0,
  );
  if (!filter) {
    const toggle = [...doc.querySelectorAll<HTMLElement>("button")].find(
      (element) =>
        /filtrer/i.test(element.textContent ?? "") && element.getClientRects().length > 0,
    );
    if (toggle && toggle.getAttribute("aria-expanded") !== "true") toggle.click();
    return false;
  }
  filter.scrollIntoView({ block: "center" });
  return true;
}

const recipePath = (slug: string) => `/oppskrifter/${slug}`;
const lab = (view: string) => () => `/skarverksted/side/${view}`;

export const SCREENS: readonly Screen[] = [
  { id: "galleri", label: "Alle designene samlet", section: "lab", path: lab("galleri") },
  { id: "verdier", label: "Prøv egne verdier", section: "lab", path: lab("verdier") },
  {
    id: "tilstander",
    label: "Gode, dårlige og manglende",
    section: "lab",
    path: lab("tilstander"),
  },
  { id: "oppgaver", label: "Test deg selv (fem oppgaver)", section: "lab", path: lab("oppgaver") },

  { id: "forside", label: "Forside", section: "pages", path: () => "/" },
  { id: "oppskrifter", label: "Alle oppskriftene", section: "pages", path: () => "/oppskrifter" },
  {
    id: "filter",
    label: "Filteret for skårer",
    section: "pages",
    path: () => "/oppskrifter?skarverksted=filter",
    prepare: showScoreFilter,
  },
  { id: "sok", label: "Søk", section: "pages", path: () => "/sok?q=tomat" },
  {
    id: "ingredienser",
    label: "Alle ingrediensene",
    section: "pages",
    path: () => "/ingredienser",
  },
  {
    id: "ingrediens",
    label: "Ingrediens: kikerter",
    section: "pages",
    path: () => "/ingredienser/kikerter",
  },
  {
    id: "ingrediens-dyr",
    label: "Ingrediens: egg",
    section: "pages",
    path: () => "/ingredienser/egg",
  },

  {
    id: "oppskrift",
    label: "Toppen av oppskriften",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: scrollToTop,
  },
  {
    id: "vurderinger",
    label: "Vurderingene",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: scrollToRatings,
  },
  {
    id: "forklaring",
    label: "«Hvorfor?»",
    section: "recipe",
    usesRecipe: true,
    path: recipePath,
    prepare: openExplanation,
  },

  {
    id: "sammenligning",
    label: "Sammenligne oppskrifter",
    section: "ideas",
    path: lab("sammenligning"),
  },
  {
    id: "ingrediensskarer",
    label: "Ingredienser med skårer",
    section: "ideas",
    path: lab("ingrediensskarer"),
  },
  { id: "kalender", label: "Uke med middager", section: "ideas", path: lab("kalender") },
];

/** Hvor man ser virkningen av en gruppe innstillinger. Gruppene som ikke står her, virker overalt. */
export const SCREENS_FOR: Partial<Record<GroupId, readonly [string, ...string[]]>> = {
  card: [
    "oppskrifter",
    "forside",
    "sok",
    "filter",
    "oppskrift",
    "tilstander",
    "verdier",
    "galleri",
  ],
  list: ["sammenligning", "ingrediensskarer", "kalender", "galleri", "verdier"],
  page: ["vurderinger", "ingrediens", "ingrediens-dyr", "verdier", "tilstander", "galleri"],
  detail: ["forklaring", "ingrediens", "ingrediens-dyr", "galleri", "verdier"],
  filter: ["filter", "oppskrifter", "galleri"],
};
