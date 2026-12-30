import type { MotifId } from "./drawings";
import type { Layout } from "./settings";

/* Stedene i appen der en illustrasjon kan stå, hva som står der, og min vurdering av om den gjør nytte. */

export const SITUATION_IDS = [
  "handleliste",
  "favoritter",
  "sok",
  "kalender",
  "hva-kan-jeg-lage",
  "ferdig",
  "alt-handlet",
  "feil",
  "uten-nett",
  "forside",
  "sesong",
] as const;
export type SituationId = (typeof SITUATION_IDS)[number];

export interface Copy {
  title: string;
  text: string;
  /** Hovedknappen på stedet, når det finnes en. */
  action?: string;
  /** Der meldingen er hele siden. */
  page?: boolean;
}
export interface Situation {
  label: string;
  /** Adressen under `/illustrasjonsverksted/side/`. Matlagingsmodus vises uten meny når adressen slutter på `cook`. */
  path: string;
  /** Teksten ved siden av tegningen. Sesongtegningene står alene. */
  copy?: Copy;
  /** Elementet på siden, og hvor tegningen kommer i forhold til det. */
  anchor: { selector: string; where: "replace" | "before" | "after" | "inside" };
  layout: { motif: MotifId } & Partial<Layout>;
  /** Om jeg ville brukt illustrasjon her. */
  verdict: { use: boolean; text: string };
}

export const SITUATIONS: Record<SituationId, Situation> = {
  handleliste: {
    label: "Tom handleliste",
    path: "handleliste",
    copy: {
      title: "Ingen planlagte retter ennå",
      text: "Gå til «Hva kan jeg lage?» og trykk «Legg til i handleliste» på en rett.",
      action: "Hva kan jeg lage?",
    },
    anchor: { selector: ".em-card section > p.em-muted", where: "replace" },
    layout: { motif: "bagEmpty", size: 176 },
    verdict: {
      use: true,
      text: "Siden er ellers nesten tom, og tegningen sier med én gang hva den er til. Knappen er fortsatt synlig uten å rulle.",
    },
  },
  favoritter: {
    label: "Ingen favoritter",
    path: "favoritter",
    copy: {
      title: "Ingen favoritter ennå",
      text: "Trykk på «Lagre som favoritt» på en oppskrift eller ingrediens for å samle dem her.",
      action: "Se oppskriftene",
    },
    anchor: { selector: ".em-card > p.em-muted", where: "replace" },
    layout: { motif: "book", size: 168 },
    verdict: {
      use: true,
      text: "En invitasjon til å begynne en samling. Stjernen som mangler i boka, forklarer hva som skal inn der.",
    },
  },
  sok: {
    label: "Søk uten treff",
    path: "sok",
    copy: {
      title: "Ingen treff",
      text: "Verken oppskrifter eller ingredienser passer søket. Prøv et annet ord.",
    },
    anchor: { selector: ".em-empty", where: "replace" },
    layout: { motif: "noResults", size: 124, gapTitle: 8 },
    verdict: {
      use: true,
      text: "Bør være liten. Den som søker, skal rett tilbake til søkefeltet, og ser gjerne denne flere ganger på rad.",
    },
  },
  kalender: {
    label: "Tom måltidskalender",
    path: "kalender",
    copy: {
      title: "Ingen middager planlagt denne uka",
      text: "Velg en dag, og legg til en rett.",
    },
    anchor: { selector: ".emd-week", where: "before" },
    layout: { motif: "calendar", size: 104, place: "beside", align: "left", gapTitle: 20 },
    verdict: {
      use: false,
      text: "Bedre uten. Dagene med «Legg til middag» er allerede en tydelig oppfordring, og tegningen skyver dem nedover.",
    },
  },
  "hva-kan-jeg-lage": {
    label: "Hva kan jeg lage?",
    path: "hva-kan-jeg-lage",
    copy: {
      title: "Velg ingrediensene du har",
      text: "Så rangerer vi oppskriftene etter hvor godt de passer med det du har hjemme.",
    },
    anchor: { selector: ".emd-listmain > h2 + div", where: "replace" },
    layout: { motif: "fridge", size: 192 },
    verdict: {
      use: true,
      text: "Fyller en stor, tom flate på PC. På mobil står den under ingredienslista, så den er ikke i veien.",
    },
  },
  ferdig: {
    label: "Ferdig med matlagingen",
    path: "ferdig/cook",
    copy: { title: "Vel bekomme!", text: "" },
    anchor: { selector: ".emd-cook__endmark", where: "replace" },
    layout: { motif: "pot", size: 208, gapTitle: 8 },
    verdict: {
      use: true,
      text: "Det beste stedet for en illustrasjon. Jobben er gjort, og ingenting haster.",
    },
  },
  "alt-handlet": {
    label: "Alle varer er handlet",
    path: "alt-handlet",
    copy: {
      title: "Alt er handlet",
      text: "Fjern rettene øverst når du vil begynne på en ny liste.",
    },
    anchor: { selector: ".em-notes__toggle", where: "before" },
    layout: {
      motif: "bagFull",
      size: 96,
      place: "beside",
      align: "left",
      gapTitle: 18,
      gapText: 2,
    },
    verdict: {
      use: true,
      text: "Liten, og under lista, så ingenting flytter seg mens man krysser av i butikken.",
    },
  },
  feil: {
    label: "Feilside",
    path: "feil",
    copy: {
      title: "Noe gikk galt",
      text: "Vi klarte ikke å vise siden akkurat nå. Prøv å laste den inn på nytt.",
      action: "Prøv igjen",
      page: true,
    },
    anchor: { selector: ".em-empty", where: "replace" },
    layout: { motif: "brokenEgg", size: 160 },
    verdict: {
      use: true,
      text: "Litt humor tar brodden av en feil, og «Prøv igjen» står fortsatt midt på skjermen.",
    },
  },
  "uten-nett": {
    label: "Uten nettforbindelse",
    path: "uten-nett",
    copy: {
      title: "Du er ikke på nett",
      text: "Sjekk forbindelsen, og prøv igjen.",
      action: "Prøv igjen",
      page: true,
    },
    anchor: { selector: "[data-uten-nett]", where: "replace" },
    layout: { motif: "unplugged", size: 160 },
    verdict: {
      use: false,
      text: "Vent. Appen har ingen egen side for dette i dag, og tegningen er klar den dagen den får det.",
    },
  },
  forside: {
    label: "Forsiden med årstid",
    path: "forside",
    anchor: { selector: ".emd-hero", where: "inside" },
    layout: { motif: "winter", size: 176 },
    verdict: {
      use: false,
      text: "Bedre uten til vanlig. Matbildene skal være det første man ser. Den lille vignetten er fin i en kort periode, den brede tar for mye plass.",
    },
  },
  sesong: {
    label: "Sesongsamling (eksempel)",
    path: "sesong",
    anchor: { selector: ".emd-hero", where: "inside" },
    layout: { motif: "winterWide", size: 168 },
    verdict: {
      use: true,
      text: "Her sier tegningen hva samlingen handler om. Passer når appen eventuelt får sesongsamlinger.",
    },
  },
};
/** Stedene der man velger mellom årstidene i stedet for de ni vanlige motivene. */
export const isSeasonal = (id: SituationId) => !SITUATIONS[id].copy;
export const SIDE_ROOT = "/illustrasjonsverksted/side";
export const framePath = (id: SituationId) => `${SIDE_ROOT}/${SITUATIONS[id].path}`;
