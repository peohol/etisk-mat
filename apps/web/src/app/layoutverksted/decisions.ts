import type { LayoutConfig, SettingId } from "./settings";

/* Hva «Din blanding» består av: repo-eiers valg, svarene på spørsmålene i tilbakemeldingen, og Claudes forslag der
 * tilbakemeldingen ikke sier noe. */

export const DECISION_KINDS = {
  chosen: "Ditt valg",
  answer: "Du lurte på",
  proposal: "Mitt forslag",
} as const;

export interface Decision {
  kind: keyof typeof DECISION_KINDS;
  title: string;
  text: string;
  /** Siden i verkstedet der man ser det. */
  screen: string;
  /** Lar brukeren prøve uten. `other` er verdien da, og utelates når det er dagens design. */
  toggle?: { id: SettingId; other?: LayoutConfig[SettingId]; otherLabel: string };
}

export const DECISIONS: readonly { heading: string; items: readonly Decision[] }[] = [
  {
    heading: "Hele appen",
    items: [
      {
        kind: "chosen",
        title: "Form, bakgrunn, kort, knapper og felt",
        text: "Som i Raffinert: små hjørner, ingen skygge og rolig bakgrunn.",
        screen: "oppskrifter",
      },
      {
        kind: "chosen",
        title: "Hovedmenyen",
        text: "Markerer siden du er på, som i dag.",
        screen: "forside",
      },
      {
        kind: "chosen",
        title: "Toppmenyen på mobil er borte",
        text: "Logoen står ved overskriften på forsiden, som nå er «Etisk mat».",
        screen: "forside",
      },
      {
        kind: "proposal",
        title: "Logoen ved overskriften bare på mobil",
        text: "På PC står logoen allerede i menyen rett over.",
        screen: "forside",
      },
    ],
  },
  {
    heading: "Oppskrifter",
    items: [
      {
        kind: "chosen",
        title: "Oppskriftskort",
        text: "Kompakte, med bildet øverst, som i Raffinert.",
        screen: "oppskrifter",
      },
      {
        kind: "chosen",
        title: "Filteret på PC",
        text: "Slutter alltid over bunnen av vinduet, og tones ut der det er mer å se.",
        screen: "oppskrifter",
      },
      {
        kind: "answer",
        title: "Filteret som eget vindu på mobil",
        text: "Ja. Lista blir stående der du var, og knappen nederst viser hvor mange retter du får.",
        screen: "filtervindu",
        toggle: { id: "filterMobile", other: "button", otherLabel: "Over lista" },
      },
      {
        kind: "chosen",
        title: "Allergenvinduet",
        text: "Alt er synlig uten å rulle, også «Husk mine preferanser».",
        screen: "allergener",
      },
    ],
  },
  {
    heading: "Inne i en oppskrift",
    items: [
      {
        kind: "chosen",
        title: "Toppen",
        text: "Tittelen over bildet, og hver opplysning i sin egen etikett på bildet.",
        screen: "oppskrift",
      },
      {
        kind: "answer",
        title: "Rettstype og måltid er tatt bort",
        text: "Ja. Linjen hjelper deg å finne en rett, ikke å lage den. Filteret bruker den fortsatt.",
        screen: "oppskrift",
        toggle: { id: "categories", otherLabel: "Vis linjen" },
      },
      {
        kind: "chosen",
        title: "Skårer og knapper under bildet, og resten av siden",
        text: "Som i Raffinert.",
        screen: "oppskrift",
      },
      {
        kind: "chosen",
        title: "Stegene",
        text: "Store tall, som i Kokebok.",
        screen: "fremgangsmate",
      },
      {
        kind: "proposal",
        title: "En ingrediens har samme topp",
        text: "Tittelen over bildet og etiketter på bildet, som i en oppskrift.",
        screen: "ingrediens",
      },
    ],
  },
  {
    heading: "Hva kan jeg lage?",
    items: [
      {
        kind: "chosen",
        title: "Ingrediensene du har",
        text: "Like tett liste som i dag.",
        screen: "kjoleskap",
      },
      {
        kind: "proposal",
        title: "Panelet på PC",
        text: "Holder seg i vinduet og tones ut, som filteret.",
        screen: "kjoleskap",
      },
      {
        kind: "chosen",
        title: "Forslag til retter",
        text: "Kort uten luft mellom tittelen og det du mangler, og handlelisteikon på knappen.",
        screen: "kjoleskap",
      },
      {
        kind: "answer",
        title: "Sektordiagram for dekningen",
        text: "Ja, med prosenten ved siden av. Diagrammet gjør det lett å sammenligne, tallet gjør det tydelig.",
        screen: "kjoleskap",
      },
    ],
  },
  {
    heading: "Resten",
    items: [
      {
        kind: "chosen",
        title: "Forsiden, ingrediensene, metode, kilder og mine sider",
        text: "Som i Raffinert.",
        screen: "ingredienser",
      },
      {
        kind: "proposal",
        title: "Kalender, handleliste og favoritter",
        text: "Som i Raffinert. Tynne linjer skiller dagene og radene.",
        screen: "kalender",
      },
      {
        kind: "proposal",
        title: "Matlaging steg for steg",
        text: "Raffinert, men «Neste» står fast nederst, så du når den med tommelen.",
        screen: "matlaging",
        toggle: { id: "cookBar", other: "flow", otherLabel: "Under steget" },
      },
    ],
  },
];
