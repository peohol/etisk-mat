import type { IconName } from "@etisk-mat/ui";

/* Dagens ikoner og Naturhåndbok, familien som er valgt. Tegningene lages i design/ikonverksted/. */

export type IconSetId = "today" | "nature";

export const SET_LABELS: Record<IconSetId, string> = {
  today: "I dag",
  nature: "Naturhåndbok",
};

export interface Motif {
  id: string;
  name: string;
  /** Ikonet appen bruker til dette i dag. */
  today: IconName;
  /** Siden motivet hører til, når ikonet i dag også brukes til noe annet. */
  page?: string;
  /** Vises når motivet er byttet, og ikke bare tegnet på nytt. */
  note?: string;
}

const GROUPS = [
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
    name: "Meny og sider",
    motifs: [
      { id: "home", name: "Forside", today: "home" },
      { id: "search", name: "Utforsk og søk", today: "search" },
      { id: "book", name: "Oppskrifter", today: "book" },
      { id: "ingredient", name: "Ingredienser", today: "ingredient" },
      {
        id: "fridge",
        name: "Hva kan jeg lage?",
        today: "search",
        page: "/hva-kan-jeg-lage",
        note: "Låner søkeikonet i dag.",
      },
      { id: "scoring", name: "Metode", today: "monitor", note: "Fra skjerm til skålvekt." },
      {
        id: "sources",
        name: "Kilder",
        today: "sourced",
        note: "Fra skjold til dokument med segl.",
      },
      { id: "user", name: "Konto", today: "user" },
      { id: "favorite", name: "Favoritt, lagret", today: "heart", note: "Fra hjerte til stjerne." },
      { id: "favoriteOff", name: "Favoritt, ikke lagret", today: "heart" },
      {
        id: "ratings",
        name: "Brukervurderinger",
        today: "star",
        note: "Stjernen er flyttet til favoritter. Her står den i en snakkeboble.",
      },
      {
        id: "allergens",
        name: "Allergener",
        today: "ban",
        page: "/allergener",
        note: "Peanøtt med strek over, bare på siden og i menyen.",
      },
      { id: "cart", name: "Handleliste", today: "cart" },
    ],
  },
  {
    name: "Oppskrift og matlaging",
    motifs: [
      { id: "clock", name: "Tid", today: "clock" },
      { id: "portions", name: "Porsjoner", today: "portions" },
      { id: "leaf", name: "Vegetar og vegansk", today: "leaf" },
      { id: "energy", name: "Energi", today: "spark" },
      { id: "guide", name: "Veiledet matlaging", today: "method" },
      { id: "play", name: "Start veiledning", today: "play" },
      { id: "sound", name: "Les opp", today: "sound" },
    ],
  },
  {
    name: "Utstyr",
    motifs: [
      { id: "knife", name: "Kniver og skjæreutstyr", today: "knife" },
      { id: "utensils", name: "Redskaper", today: "utensils" },
      { id: "measuringJug", name: "Måleutstyr", today: "measuringJug" },
      { id: "bowl", name: "Boller, skåler og fat", today: "bowl" },
      { id: "pot", name: "Gryter og panner", today: "pot" },
      { id: "bakingTin", name: "Former og stekebrett", today: "bakingTin" },
      { id: "blender", name: "Kjøkkenapparater", today: "blender" },
      { id: "more", name: "Annet", today: "more" },
    ],
  },
  {
    name: "Beskjeder",
    motifs: [
      { id: "info", name: "Informasjon", today: "info" },
      { id: "help", name: "Hjelp", today: "help" },
      { id: "alert", name: "Advarsel", today: "alert" },
      { id: "missing", name: "Ikke vurdert", today: "missing" },
      {
        id: "ban",
        name: "Allergen i en liste",
        today: "ban",
        note: "Uten peanøtt, så «Melk» ikke kan leses som «uten nøtter».",
      },
    ],
  },
  {
    name: "Handlinger",
    motifs: [
      { id: "back", name: "Tilbake", today: "back" },
      { id: "chevron", name: "Videre", today: "chevron" },
      { id: "chevronDown", name: "Åpne", today: "chevronDown" },
      { id: "close", name: "Lukk", today: "close" },
      { id: "check", name: "Ferdig", today: "check" },
      { id: "plus", name: "Legg til", today: "plus" },
      { id: "minus", name: "Trekk fra", today: "minus" },
      { id: "swap", name: "Bytt", today: "swap" },
      { id: "restart", name: "Start på nytt", today: "restart" },
      { id: "external", name: "Åpne nettsted", today: "external" },
    ],
  },
  {
    name: "Redaksjonen",
    motifs: [
      { id: "gear", name: "Admin", today: "gear" },
      { id: "camera", name: "Bilder", today: "camera" },
    ],
  },
] as const satisfies readonly { name: string; motifs: readonly Motif[] }[];

export type MotifId = (typeof GROUPS)[number]["motifs"][number]["id"];

export const MOTIF_GROUPS: readonly {
  name: string;
  motifs: readonly (Motif & { id: MotifId })[];
}[] = GROUPS;

const ALL_MOTIFS = MOTIF_GROUPS.flatMap((group) => group.motifs);

export const MOTIFS = Object.fromEntries(ALL_MOTIFS.map((motif) => [motif.id, motif])) as Record<
  MotifId,
  Motif
>;

export function isMotifId(name: string): name is MotifId {
  return name in MOTIFS;
}

/** Motivet som erstatter et av dagens ikoner, eller motivet til en side når adressen er kjent. */
export function motifFor(icon: IconName, href?: string): MotifId | undefined {
  const candidates = ALL_MOTIFS.filter((motif) => motif.today === icon);
  const own = candidates.find((motif) => motif.page !== undefined && motif.page === href);
  return (own ?? candidates.find((motif) => motif.page === undefined))?.id;
}
