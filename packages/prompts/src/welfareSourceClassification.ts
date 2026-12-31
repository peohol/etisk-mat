import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/** Ett kildedyr-alternativ agenten kan velge, med en kort forklaring av hva det dekker. */
export interface WelfareSourceAnimalOption {
  /** Verdien som skal returneres (må matche `WelfareSourceAnimal`-vokabularet i @etisk-mat/domain). */
  value: string;
  /** Kort beskrivelse av hvilke ingredienser dyret dekker (for agenten). */
  description: string;
}

/**
 * Det rubrikk-dekte kildedyr-vokabularet (speiler `WelfareSourceAnimal`, ADR 0136/0137/0141/0151/20261226-rch8). Agenten
 * skal KUN velge en `value` herfra, eller «usikker» (null) når opphavet er tvetydig. Holdes her (ikke i
 * domenet) så prompten kan gi en forklaring per dyr uten å lekke domeneavhengighet inn i prompts.
 */
export const WELFARE_SOURCE_ANIMAL_OPTIONS: readonly WelfareSourceAnimalOption[] = [
  {
    value: "melkeku",
    description: "Kumelkprodukter: melk, fløte, smør, ost, rømme, yoghurt fra ku. Ikke kjøtt.",
  },
  { value: "verpehøne", description: "Egg og eggprodukter (eggeplomme, eggehvite)." },
  {
    value: "oppdrettslaks",
    description: "Oppdrettet laks/ørret (sjøfase). Ikke villaks eller andre fiskeslag.",
  },
  {
    value: "sau",
    description: "Sauekjøtt/fårekjøtt og sauemelkprodukter (f.eks. fårikålkjøtt, pinnekjøtt).",
  },
  { value: "lam", description: "Lammekjøtt (lam er ungdyr av sau; samme driftssystem)." },
  {
    value: "geit",
    description: "Geitekjøtt og geitemelkprodukter (f.eks. geitost, brunost av geitemelk).",
  },
  {
    value: "gris",
    description: "Svinekjøtt og svineprodukter: koteletter, ribbe, bacon, skinke, svinekjøttdeig.",
  },
  {
    value: "slaktekylling",
    description:
      "Kyllingkjøtt fra slaktekylling: kyllingfilet/-bryst/-lår/-vinger, kyllingkjøttdeig.",
  },
  {
    value: "kalkun",
    description: "Kalkunkjøtt: kalkunfilet/-bryst/-lår, kalkunkjøttdeig, kalkunpålegg.",
  },
  { value: "and", description: "Andekjøtt: andebryst, andelår, confit og andre andeprodukter." },
  {
    value: "storfe",
    description:
      "Storfe- og kalvekjøtt: oksekjøtt, biff, entrecôte, karbonadedeig. Ikke melk og meieri.",
  },
  {
    value: "villfisk",
    description:
      "Villfanget fisk: torsk, sei, hyse, lysing, sild, makrell, villaks. Ikke oppdrettsfisk, skalldyr eller blekksprut.",
  },
];

export interface WelfareSourceClassificationContext {
  /** Ingrediensen som klassifiseres. */
  ingredientId: string;
  name: string;
  /** Ingredienskategori, f.eks. «meieri», «kjøtt». */
  category?: string;
  /** Eventuell beskrivelse av ingrediensen (kontekst). */
  description?: string;
}

/**
 * Versjonert prompt for å la en agent klassifisere HVILKET kildedyr en ingrediens stammer fra
 * (ADR 0138). Bygger KUN tekst – ingen API-kall.
 *
 * Dette er REN tekst-tolkning (prinsipp 9): agenten velger bare hvilket dyr (og dermed hvilken
 * velferdsrubrikk) som gjelder. Velferdstallene produseres deterministisk av kode, aldri av agenten.
 * Output er en MODELL-VURDERING og går gjennom review/auto-innhenting før det fester en
 * `IngredientWelfareSource`. `status` skal alltid være `needs_review`.
 */
export function welfareSourceClassificationPrompt(ctx: WelfareSourceClassificationContext): string {
  const category = ctx.category ? `\n- Kategori: ${ctx.category}` : "";
  const description = ctx.description ? `\n- Beskrivelse: ${ctx.description}` : "";
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.welfareSourceClassification})`,
    "Avgjør hvilket DYR ingrediensen under stammer fra, slik at riktig dyrevelferdsrubrikk kan velges.",
    "Produser ETT JSON-objekt med formen beskrevet under «Utdata-form», der `suggestion` validerer mot",
    "WelfareSourceSuggestionResult-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    "## Avgrensning (viktig)",
    "- Dette er KUN tekst-tolkning: avgjør hvilket dyr ingrediensen kommer fra. IKKE produser",
    "  velferdstall eller andre faktatall – slike tall hentes deterministisk av kode fra kilder.",
    "- Velg ETT kildedyr fra «Kildedyr» under, eller sett `sourceAnimal` til null («usikker») når",
    "  opphavet er tvetydig eller dyret ikke er i listen.",
    "- VÆR FORSIKTIG: er du i tvil om hvilket dyr (f.eks. «ost» uten dyreslag, importvarer, eller et dyr",
    "  som ikke står i listen), svar `null`. Det er bedre å la den stå «usikker» enn å gjette feil dyr –",
    "  en usikker ingrediens går til manuell vurdering, ikke til feil velferdsdata.",
    "- Bruk KUN `value`-ene fra listen. Ikke dikt opp dyr.",
    "",
    "## Felt (WelfareSourceSuggestion)",
    "- `ingredientId`: gjenta ingrediensens id (uendret).",
    "- `sourceAnimal`: én `value` fra «Kildedyr», eller null ved usikkerhet.",
    "- `rationale`: kort begrunnelse på norsk bokmål, f.eks. «matfløte er et kumelkprodukt».",
    "- `confidence`: 0–1, din tiltro til klassifiseringen.",
    "",
    "## Utdata-form",
    "Returner ETT JSON-objekt:",
    "{",
    '  "suggestion": { "ingredientId": "...", "sourceAnimal": "melkeku" | null, "rationale": "...", "confidence": 0.0 },',
    '  "status": "needs_review"      // livssyklus; aldri "published" direkte',
    "}",
    "",
    "## Kildedyr (velg `sourceAnimal` herfra, ellers null)",
    ...WELFARE_SOURCE_ANIMAL_OPTIONS.map((o) => `  - ${o.value}: ${o.description}`),
    "",
    "## Ingrediens",
    `- id: ${ctx.ingredientId}`,
    `- Navn: ${ctx.name}${category}${description}`,
  ].join("\n");
}
