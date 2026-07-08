import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { environmentScoreV1 } from "@etisk-mat/scoring";
import { buildGapFillEvidence } from "./gap-fill-evidence";
import { existingEnvironmentEvidence } from "./ingredient-impact";
import type { AgentGapFillEntry } from "./agent-gap-fill-suggestions";

/**
 * Forhåndsvisning av et «fyll hull»-forslag i KLARTEKST (ADR 0147, CLAUDE.md: ikke-teknisk admin): hvilke
 * konkrete verdier en godkjenning faktisk legger inn, om det er nok til å gi ingrediensen en skår, og hva
 * som fortsatt mangler etterpå. Brukes både FØR godkjenning (så admin ser hva som skjer) og til
 * tilbakemeldingen ETTER (samme sannhet begge steder – jf. repo-eiers ønske: forhåndsvis + gi beskjed når
 * dataen ikke er nok til en skår).
 *
 * Ren funksjon: miljø-utfallet regnes ut med den EKTE skåringsformelen (`environmentScoreV1`) på de samme
 * bevisene godkjenningen ville lagt inn, så «gir en skår / mangler fortsatt X» alltid stemmer med det
 * ingredienssiden faktisk viser.
 */
export interface GapFillPreview {
  /** Klartekst-linjer over de konkrete verdiene godkjenningen legger inn (kan være tom). */
  willAdd: string[];
  /** Blir det en synlig skår/verdi på ingrediensen etter godkjenning? */
  willProduceResult: boolean;
  /** Én setning om resultatet, i klartekst («… får en klima- og miljøskår»). */
  resultText: string;
  /** Menneskelige etiketter for det som FORTSATT mangler etterpå (kun miljø har delområder). */
  stillMissing: string[];
}

/** Miljø-delskårens interne etikett → dagligdags norsk (ingen sjargong i admin-UI, CLAUDE.md). */
const ENVIRONMENT_PLAIN_LABEL: Record<string, string> = {
  Klimagassutslipp: "klimagassutslipp",
  Arealbeslag: "arealbruk",
  "Biodiversitet og avskoging": "naturmangfold og avskoging",
  Vannbruk: "vannbruk",
  "Eutrofiering og forsuring": "overgjødsling og forsuring",
  "Pesticid- og økotoksisk belastning": "belastning fra plantevernmidler",
};

/** Norsk desimalkomma for visning. */
function nb(value: number): string {
  return String(value).replace(".", ",");
}

/** Én klartekst-linje for et miljøbevis: «Klimagassutslipp: 0,7 kg CO₂-ekvivalenter per kg». */
function environmentValueLine(evidence: EvidenceItem): string | null {
  if (evidence.value === undefined) return null;
  const v = nb(evidence.value);
  switch (evidence.valueUnit) {
    case "kg_co2e":
      return `Klimagassutslipp: ${v} kg CO₂-ekvivalenter per kg`;
    case "m2_land":
      return `Arealbruk: ${v} m² per kg`;
    case "l_water_scarcity":
      return `Vannbruk: ${v} liter (vektet for vannknapphet) per kg`;
    case "g_so2e":
      return `Forsuring: ${v} g SO₂-ekvivalenter per kg`;
    case "g_po4e":
      return `Overgjødsling: ${v} g PO₄-ekvivalenter per kg`;
    default:
      return null;
  }
}

const PREVIEW_NOW = "2026-01-01T00:00:00.000Z";

/**
 * Bygger forhåndsvisningen for ett forslag. `ingredient` trengs kun for miljø (skåre-utregningen); send
 * `null` når ingrediensen ikke finnes i katalogen (da kan miljø-utfallet ikke regnes ut, men verdiene
 * som ville blitt lagt inn vises fortsatt).
 */
export function buildGapFillPreview(
  entry: AgentGapFillEntry,
  ingredient: Ingredient | null,
): GapFillPreview {
  if (entry.dimension === "price") {
    const acq = entry.acquisition;
    if (!acq || acq.nokPerKg === undefined) {
      return {
        willAdd: [],
        willProduceResult: false,
        resultText: "Vi fant ingen pris å legge inn for denne ingrediensen.",
        stillMissing: [],
      };
    }
    const band =
      acq.nokPerKgLow !== undefined && acq.nokPerKgHigh !== undefined
        ? ` (typisk ${nb(acq.nokPerKgLow)}–${nb(acq.nokPerKgHigh)} kr/kg)`
        : "";
    return {
      willAdd: [`Pris: ${nb(acq.nokPerKg)} kr/kg${band}`],
      willProduceResult: true,
      resultText: `«${entry.ingredientName}» får en pris som vises på ingrediens- og oppskriftssidene.`,
      stillMissing: [],
    };
  }

  if (entry.dimension === "welfare") {
    return {
      willAdd: ["Dyrevelferd følger dyret ingrediensen kommer fra."],
      willProduceResult: true,
      resultText: `«${entry.ingredientName}» får en dyrevelferdsskår.`,
      stillMissing: [],
    };
  }

  if (entry.dimension === "environment") {
    let added: EvidenceItem[];
    try {
      added = buildGapFillEvidence(entry, PREVIEW_NOW);
    } catch {
      added = [];
    }
    const willAdd = added
      .map(environmentValueLine)
      .filter((line): line is string => line !== null);

    if (added.length === 0) {
      return {
        willAdd,
        willProduceResult: false,
        resultText:
          "Vi fant ingen klima- og miljøtall vi kan legge inn automatisk for denne ingrediensen.",
        stillMissing: [],
      };
    }
    if (ingredient === null) {
      // Verdiene legges inn, men vi kan ikke regne ut skår-utfallet uten selve ingrediensen.
      return {
        willAdd,
        willProduceResult: true,
        resultText: `«${entry.ingredientName}» får klima- og miljøtall.`,
        stillMissing: [],
      };
    }

    // Regn ut det FAKTISKE utfallet med den ekte formelen: eksisterende (kildebelagte) miljøbevis som
    // overlever en godkjenning + de nye P&N-bevisene. Live admin-bevis holdes utenfor – de erstattes av
    // godkjenningen, så å ta dem med ville dobbelttelt.
    const combined = [...existingEnvironmentEvidence(entry.ingredientId), ...added];
    const score = environmentScoreV1(
      { ingredient, evidence: combined },
      { computedAt: PREVIEW_NOW },
    );
    const present = score.explanation.factors.filter((factor) => factor.evidenceIds.length > 0);
    const stillMissing = score.explanation.factors
      .filter((factor) => factor.evidenceIds.length === 0)
      .map((factor) => ENVIRONMENT_PLAIN_LABEL[factor.label] ?? factor.label.toLowerCase());
    const willProduceResult = present.length > 0;

    return {
      willAdd,
      willProduceResult,
      resultText: willProduceResult
        ? stillMissing.length > 0
          ? `«${entry.ingredientName}» får en klima- og miljøskår. Den dekker deler av bildet – se hva som fortsatt mangler under.`
          : `«${entry.ingredientName}» får en fullstendig klima- og miljøskår.`
        : "Dette alene er ikke nok til en klima- og miljøskår ennå.",
      stillMissing,
    };
  }

  // Næring (og ev. ukjent) fylles ikke som ett-klikks godkjenning her.
  return { willAdd: [], willProduceResult: false, resultText: "", stillMissing: [] };
}
