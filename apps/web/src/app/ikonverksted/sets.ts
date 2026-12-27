import type { IconName } from "@etisk-mat/ui";

/* Ikonsettene som sammenlignes. Prototype: tegningene lages i design/ikonverksted/. */

export type IconSetId = "today" | "a" | "b" | "c";
export type NewSetId = Exclude<IconSetId, "today">;

export interface IconSet {
  id: IconSetId;
  name: string;
  /** Kort navn til velgeren på mobil. */
  shortName: string;
}

export const ICON_SETS: readonly IconSet[] = [
  { id: "today", name: "I dag", shortName: "I dag" },
  { id: "a", name: "Nordisk kokebok", shortName: "Kokebok" },
  { id: "b", name: "Naturhåndbok", shortName: "Natur" },
  { id: "c", name: "Skandinavisk retro", shortName: "Retro" },
];

export function setLabel({ id, name }: IconSet): string {
  return id === "today" ? name : `${id.toUpperCase()} ${name}`;
}

export function isIconSetId(value: unknown): value is IconSetId {
  return ICON_SETS.some((set) => set.id === value);
}

export type MotifId =
  | "health"
  | "environment"
  | "welfare"
  | "ethics"
  | "price"
  | "book"
  | "ingredient"
  | "fridge"
  | "cart"
  | "heart"
  | "heartOff"
  | "pot"
  | "measuringJug"
  | "knife";

export interface Motif {
  id: MotifId;
  name: string;
  /** Ikonet appen bruker til dette i dag. */
  today: IconName;
  /** Vises når dagens ikon ikke er laget for formålet. */
  note?: string;
}

export const MOTIF_GROUPS: readonly { name: string; motifs: readonly Motif[] }[] = [
  {
    name: "Vurderinger",
    motifs: [
      { id: "health", name: "Helse", today: "health" },
      { id: "environment", name: "Miljø", today: "environment" },
      { id: "welfare", name: "Dyrevelferd", today: "welfare" },
      { id: "ethics", name: "Etikk", today: "ethics" },
      { id: "price", name: "Pris", today: "price" },
    ],
  },
  {
    name: "Funksjoner",
    motifs: [
      { id: "book", name: "Oppskrifter", today: "book" },
      { id: "ingredient", name: "Ingredienser", today: "ingredient" },
      {
        id: "fridge",
        name: "Hva kan jeg lage?",
        today: "search",
        note: "Har ikke eget ikon i dag, låner søk.",
      },
      { id: "cart", name: "Handleliste", today: "cart" },
      { id: "heart", name: "Favoritt, lagret", today: "heart" },
      { id: "heartOff", name: "Favoritt, ikke lagret", today: "heart" },
    ],
  },
  {
    name: "Utstyr",
    motifs: [
      { id: "pot", name: "Gryter og panner", today: "pot" },
      { id: "measuringJug", name: "Måleutstyr", today: "measuringJug" },
      { id: "knife", name: "Kniver og skjæreutstyr", today: "knife" },
    ],
  },
];

export const MOTIFS = Object.fromEntries(
  MOTIF_GROUPS.flatMap((group) => group.motifs.map((motif) => [motif.id, motif])),
) as Record<MotifId, Motif>;

export function isMotifId(name: string): name is MotifId {
  return name in MOTIFS;
}
