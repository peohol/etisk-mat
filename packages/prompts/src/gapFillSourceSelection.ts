import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/**
 * Per-dimensjon veiledning for hva `lookupKey` skal være, og hvilken GODKJENT kilde den slås opp mot.
 * Holdes her (ikke i domenet) så prompten kan forklare hver dimensjon uten å lekke domeneavhengighet
 * inn i prompts (samme mønster som `WELFARE_SOURCE_ANIMAL_OPTIONS`).
 */
export interface GapFillDimensionGuide {
  /** Dimensjonsverdien (må matche `IngredientGapDimension` i @etisk-mat/domain). */
  value: string;
  /** Den godkjente kilden tallet hentes deterministisk fra. */
  source: string;
  /** Hva `lookupKey` skal være for denne dimensjonen (til agenten). */
  lookupKey: string;
}

export const GAP_FILL_DIMENSION_GUIDES: readonly GapFillDimensionGuide[] = [
  {
    value: "nutrition",
    source: "Matvaretabellen (næringsinnhold)",
    lookupKey: "det norske matvarenavnet å søke etter i Matvaretabellen (f.eks. «kremfløte»).",
  },
  {
    value: "environment",
    source: "Poore & Nemecek (miljø-LCA)",
    lookupKey:
      "det norske råvare-/produktnavnet miljø-innhentingen skal matche mot P&N-kategoriene (f.eks. «tomat»).",
  },
  {
    value: "price",
    source: "Kassalapp (norske butikkpriser)",
    lookupKey: "det norske varenavnet å søke opp en butikkpris for i Kassalapp (f.eks. «kremfløte»).",
  },
  {
    value: "welfare",
    source: "Den dyrespesifikke dyrevelferd-rubrikken",
    lookupKey:
      "kildedyret ingrediensen stammer fra (f.eks. «melkeku», «geit», «gris») – rubrikken for det dyret gir velferds-tallene.",
  },
];

export interface GapFillSourceSelectionContext {
  /** Ingrediensen hullet gjelder. */
  ingredientId: string;
  /** Ingrediensens navn (norsk). */
  ingredientName: string;
  /** Dimensjonen hullet gjelder: nutrition/environment/price/welfare. */
  dimension: string;
  /** Ingredienskategori, f.eks. «meieri» (kontekst). */
  category?: string;
  /** Admins fritekst-hint (pekepinn til hvilken vare/hvilket kildedyr som menes). */
  adminComment?: string;
  /** Admins kilde-lenke, hvis oppgitt. KUN en pekepinn – agenten crawler den aldri (ADR 0051). */
  adminSourceUrl?: string;
  /**
   * Er admins kilde-lenke på et domene som er godkjent i kilderegisteret? Beregnes deterministisk av
   * kalleren og gis som kontekst, så agenten vet at en ikke-godkjent URL bare er en pekepinn (aldri
   * en faktakilde). `undefined` når ingen URL er oppgitt.
   */
  adminSourceApproved?: boolean;
}

/**
 * Versjonert prompt for å la en agent VELGE oppslagsnøkkelen/kilden som skal fylle et ingrediens-hull
 * (ADR 0147). Bygger KUN tekst – ingen API-kall.
 *
 * Dette er REN tekst-tolkning (prinsipp 9): agenten tolker admins hint til hvilken vare/hvilket kildedyr
 * som skal slås opp, og velger `lookupKey`. Selve tallet hentes deterministisk av kode fra en godkjent
 * kilde – agenten produserer ALDRI et faktatall og crawler ALDRI admins kilde-lenke. Output er en
 * MODELL-VURDERING (`status: needs_review`, aldri `published`).
 */
export function gapFillSourceSelectionPrompt(ctx: GapFillSourceSelectionContext): string {
  const guide = GAP_FILL_DIMENSION_GUIDES.find((g) => g.value === ctx.dimension);
  const category = ctx.category ? `\n- Kategori: ${ctx.category}` : "";
  const comment = ctx.adminComment
    ? `\n- Admins hint (pekepinn): ${ctx.adminComment}`
    : "\n- Admins hint (pekepinn): (ingen kommentar)";
  const url =
    ctx.adminSourceUrl !== undefined
      ? `\n- Admins kilde-lenke: ${ctx.adminSourceUrl} ` +
        (ctx.adminSourceApproved
          ? "(på et GODKJENT domene – kun en pekepinn, ikke bruk den som faktakilde her)"
          : "(IKKE på et godkjent domene – KUN en pekepinn, aldri en kilde; crawl den ikke)")
      : "";
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.gapFillSourceSelection})`,
    "Systemet mangler data for ÉN dimensjon for ingrediensen under, og en admin har lagt igjen et hint.",
    "Velg OPPSLAGSNØKKELEN (`lookupKey`) som den deterministiske innhentingen skal bruke mot den godkjente",
    "kilden for dimensjonen. Produser ETT JSON-objekt der `suggestion` validerer mot",
    "GapFillSuggestionResult-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    "## Avgrensning (viktig)",
    "- Dette er KUN tekst-tolkning: tolk admins hint til HVILKEN vare / HVILKET kildedyr som skal slås opp.",
    "  IKKE produser tall (næringsverdier, kg CO₂e, kr/kg, velferds-skår) – slike tall hentes",
    "  deterministisk av kode fra den godkjente kilden.",
    "- Admins kilde-lenke er KUN en pekepinn. Ikke hent data fra den, og ikke crawl den – uansett domene.",
    "- Er du i tvil om hvilken vare/hvilket kildedyr hintet peker på, sett `lookupKey` til null («usikker»).",
    "  Det er bedre å la hullet gå til manuell vurdering enn å slå opp feil vare.",
    "",
    "## Felt (GapFillSuggestion)",
    "- `ingredientId`: gjenta ingrediensens id (uendret).",
    "- `dimension`: gjenta dimensjonen (uendret).",
    "- `lookupKey`: oppslagsnøkkelen (se «Dimensjon» under), eller null ved usikkerhet.",
    "- `rationale`: kort begrunnelse på norsk bokmål, f.eks. «admin peker på at varen heter kremfløte».",
    "- `confidence`: 0–1, din tiltro til oppslaget.",
    "",
    "## Utdata-form",
    "Returner ETT JSON-objekt:",
    "{",
    `  "suggestion": { "ingredientId": "...", "dimension": "${ctx.dimension}", "lookupKey": "..." | null, "rationale": "...", "confidence": 0.0 },`,
    '  "status": "needs_review"      // livssyklus; aldri "published" direkte',
    "}",
    "",
    "## Dimensjon",
    guide
      ? `- ${guide.value} → kilde: ${guide.source}\n- lookupKey skal være: ${guide.lookupKey}`
      : `- ${ctx.dimension} (ukjent dimensjon – sett lookupKey til null og forklar i rationale).`,
    "",
    "## Ingrediens",
    `- id: ${ctx.ingredientId}`,
    `- Navn: ${ctx.ingredientName}${category}${comment}${url}`,
  ].join("\n");
}
