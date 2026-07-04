import { buildEnteredEvidence, type EvidenceItem } from "@etisk-mat/domain";
import { buildPooreNemecekEvidence } from "@etisk-mat/impact";
import type { AgentGapFillEntry } from "./agent-gap-fill-suggestions";

/**
 * Bygger de DETERMINISTISKE, kildebelagte bevisene et godkjent «fyll hull»-forslag skal legge inn
 * (ADR 0113/0147). Verdien kommer ALLTID fra kode mot en godkjent kilde – hentet deterministisk allerede
 * ved forslags-tidspunktet (`acquisition`), aldri fra modellen (prinsipp 9). Admin gjør bare selve
 * godkjenningen; her materialiseres tallet til `EvidenceItem`-er som skåringen leser LIVE.
 *
 * Ærlig per dimensjon:
 *  - **pris** → ett `nok`/`per_kg`-bevis (kr/kg fra Kassalapp, `buildEnteredEvidence`), med «typisk
 *    spenn» (ADR 0080) når innhentingen fant flere sammenlignbare varer. KILDEN er «Kassalapp» (ikke ett
 *    enkeltprodukt) – hovedtallet står for et vareutvalg, ikke én bestemt vare (prinsipp om kildehenvisning).
 *  - **miljø** → de fem P&N-per-kg-bevisene fra produktkategorien (`buildPooreNemecekEvidence`).
 *  - **velferd / næring** → håndteres IKKE her (egne spor: kildedyr-registeret / kanonisering-datalån);
 *    returnerer tom liste så de aldri feilaktig materialiseres som enter_data.
 *
 * Returnerer tom liste når kandidaten mangler det nødvendige tallet/mappingen (da kan ingenting legges
 * inn – godkjenning avvises trygt av kalleren).
 */
export function buildGapFillEvidence(entry: AgentGapFillEntry, now: string): EvidenceItem[] {
  const acquisition = entry.acquisition;
  if (entry.dimension === "price") {
    if (!acquisition || acquisition.nokPerKg === undefined) return [];
    // Kilden er Kassalapp (et vareutvalg), ikke ett enkeltprodukt. Hovedtallet + «typisk spenn» kommer
    // fra flere sammenlignbare hverdagsvarer (ADR 0080), så vi refererer Kassalapp – ikke «Hasat Bulgur
    // 1kg». Det representative produktet nevnes kun som spor i claim-teksten.
    const hasBand =
      acquisition.nokPerKgLow !== undefined && acquisition.nokPerKgHigh !== undefined;
    const bandText = hasBand
      ? `, typisk ${acquisition.nokPerKgLow}–${acquisition.nokPerKgHigh} kr/kg`
      : "";
    const productNote = acquisition.productName ? `, repr. «${acquisition.productName}»` : "";
    return [
      buildEnteredEvidence(
        {
          ingredientId: entry.ingredientId,
          value: acquisition.nokPerKg,
          ...(hasBand
            ? { valueLow: acquisition.nokPerKgLow, valueHigh: acquisition.nokPerKgHigh }
            : {}),
          ...(hasBand && acquisition.bandSampleSize !== undefined
            ? { valueSampleSize: acquisition.bandSampleSize }
            : {}),
          valueUnit: "nok",
          valueBasis: "per_kg",
          // Tallet er deterministisk hentet fra Kassalapp (ikke avlest av en modell), så kryssjekken er
          // en formalitet: kildeutdraget inneholder verdien og `crossCheckMatched` er sann.
          freeText: `${acquisition.nokPerKg} kr/kg${bandText} (Kassalapp${productNote})`,
          sourceTitle: "Kassalapp",
          confidence: 0.6,
        },
        { now, crossCheckMatched: true },
      ),
    ];
  }
  if (entry.dimension === "environment") {
    if (!acquisition || !acquisition.product) return [];
    return buildPooreNemecekEvidence({
      ingredientId: entry.ingredientId,
      product: acquisition.product,
      label: entry.ingredientName,
    });
  }
  return [];
}

/** Kan forslaget materialiseres til bevis i admin-flaten (pris/miljø), eller hører det til et annet spor? */
export function isApprovableInAdmin(entry: AgentGapFillEntry): boolean {
  return buildGapFillEvidence(entry, "2026-01-01T00:00:00.000Z").length > 0;
}
