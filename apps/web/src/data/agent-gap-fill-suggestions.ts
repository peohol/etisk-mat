import { WelfareSourceAnimal } from "@etisk-mat/domain";
import generated from "./agent-gap-fill-suggestions.generated.json";

/**
 * Leser de innebakte «fyll hull»-forslagene (ADR 0147) og gjør dem om til en ENKEL, dagligdags
 * visningsmodell for admin-flaten (CLAUDE.md: ikke-teknisk admin, ingen sjargong). Ingen interne
 * begreper lekker ut i UI-et – kun «pris», «klima- og miljøtall», ingrediensnavn og en tydelig verdi.
 *
 * Selve tallet i et forslag er alltid deterministisk hentet av kode mot en godkjent kilde (prinsipp 9);
 * admin gjør bare selve godkjenningen (som materialiserer verdien live, se `admin/gaps/gap-fill-actions.ts`).
 */

/** Den deterministiske kandidaten et forslag hentet (formen varierer per dimensjon). */
export interface GapFillAcquisitionView {
  dimension: string;
  status?: string;
  nokPerKg?: number;
  /** «Typisk spenn» (kr/kg) fra sammenlignbare hverdagsvarer (ADR 0080), når et bånd finnes. */
  nokPerKgLow?: number;
  nokPerKgHigh?: number;
  bandSampleSize?: number;
  productName?: string;
  product?: string;
  /** Nærings-kilde-treffet (kun et hint for datalån – aldri et tall). */
  match?: { ingredientId?: string; foodId?: string; foodName?: string; category?: string };
}

/** Ett bundlet gap-fill-forslag, slik det ble bakt inn fra agent-kjøringen. */
export interface AgentGapFillEntry {
  key: string;
  ingredientId: string;
  ingredientName: string;
  dimension: string;
  lookupKey: string;
  confidence: number;
  rationale: string;
  provenanceRunId: string;
  acquisition?: GapFillAcquisitionView;
  category?: string;
  adminComment?: string;
  adminSourceUrl?: string;
  adminSourceApproved?: boolean;
}

/** Én rad admin ser: hvilken ingrediens/hva som mangler, i klartekst, med den foreslåtte verdien. */
export interface GapFillReviewItem {
  ingredientId: string;
  ingredientName: string;
  /** Dimensjoner admin kan godkjenne med ett klikk herfra (pris/miljø/dyrevelferd). */
  dimension: "price" | "environment" | "welfare";
  /** «Pris» / «Klima- og miljøtall» / «Dyrevelferd» – dagligdags etikett. */
  what: string;
  /** «‹Ingefær› mangler pris.» */
  problem: string;
  /** Klartekst-beskrivelse av den foreslåtte verdien. */
  found: string;
  /** Admins egen notat, om noe (vises som «Din merknad»). */
  adminNote?: string;
}

/**
 * Ett nærings-hull vist som en PEKER (ikke ett-klikks godkjenning). Næringsinnhold fylles ikke ved å
 * skrive et nytt tall her: en eksisterende ingrediens får næring ved å «låne» fra en svært lik ingrediens
 * (ADR 0130), og HVILKEN ingrediens som er lik nok er en menneskelig vurdering – ikke noe et maskin-treff
 * kan avgjøre. Derfor peker vi admin til datalån-flaten i stedet, i klartekst.
 */
export interface NutritionGapPointer {
  ingredientId: string;
  ingredientName: string;
  /** «‹Kesam› mangler næringsinnhold.» */
  problem: string;
  /** Dagligdags forklaring av at næring fylles via lån fra en lignende ingrediens. */
  explanation: string;
  /** Navnet systemet fant som ligner (kun et hint – admin velger selv på datalån-flaten). */
  suggestedSimilar?: string;
  /** Admins egen notat, om noe. */
  adminNote?: string;
}

/**
 * Dagligdagse etiketter for kildedyr (ADR 0136/0137/0141), keyet på hele `WelfareSourceAnimal`-
 * vokabularet så en ny enum-verdi tvinger en oppdatering her (kompilerings-feil), aldri en stille tom
 * etikett. Ingen sjargong: admin ser dyret på vanlig norsk.
 */
const WELFARE_ANIMAL_LABELS: Record<WelfareSourceAnimal, string> = {
  melkeku: "ku (kumelk)",
  verpehøne: "høne (egg)",
  oppdrettslaks: "oppdrettslaks",
  sau: "sau",
  lam: "lam",
  geit: "geit",
  gris: "gris",
  slaktekylling: "kylling",
  kalkun: "kalkun",
  and: "and",
};

/** Er oppslagsnøkkelen et kjent kildedyr vi kan vise/godkjenne? (Filtrerer bort «usikker»/ugyldig.) */
export function welfareAnimalLabel(lookupKey: string): string | undefined {
  return WelfareSourceAnimal.safeParse(lookupKey).success
    ? WELFARE_ANIMAL_LABELS[lookupKey as WelfareSourceAnimal]
    : undefined;
}

/** Returnerer de rå, innebakte forslagene. */
export function loadAgentGapFillEntries(): AgentGapFillEntry[] {
  const source = generated as { entries?: AgentGapFillEntry[] };
  return Array.isArray(source.entries) ? source.entries : [];
}

/** Stabil nøkkel for et hull (ingrediens + dimensjon). */
export function gapKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

/**
 * Var verdien ALLEREDE på plass i det committede snapshotet da forslaget ble hentet
 * (`already_present`)? Da finnes det ikke noe hull å fylle: web leser de samme fixturene
 * (Kassalapp-pris/impact-miljø/korpus-næring) direkte, så et slikt forslag ville vist admin et falskt
 * «mangler …» – og en godkjenning ville bare lagret redundante bevis som prisvisningen aldri trenger
 * (Codex P2 på #454). Synk-skriptet filtrerer dette ved bundling; vakten her er defense-in-depth for
 * allerede-committede bundles. Nærings-nyanse: `already_present` dekker hullet kun når den matchede
 * ingrediensen ER hullets ingrediens (pris/miljø nøkler alltid på hullets ingrediens).
 *
 * MERK: dette er kun et STILLBILDE fra bundle-tidspunktet. Data som kommer til ETTERPÅ (f.eks. at en
 * ingrediens får egne Matvaretabellen-tall i stedet for et datalån, ADR 0174-oppfølging) fanges IKKE
 * her – derfor gates forslagene i tillegg av en LIVE dekningssjekk (`coveredKeys`, ADR 0176), som er
 * den autoritative kilden til «finnes dataen nå?».
 */
function isAlreadyCovered(entry: AgentGapFillEntry): boolean {
  if (entry.acquisition?.status !== "already_present") return false;
  if (entry.dimension === "nutrition") {
    return entry.acquisition.match?.ingredientId === entry.ingredientId;
  }
  return true;
}

/**
 * Bygger den ENKLE review-lista: kun forslag admin kan godkjenne herfra (pris/miljø), som ikke allerede
 * er lagt inn (`approvedKeys`) eller skjult (`dismissedKeys`). Ren funksjon – testbar uten I/O.
 */
export function buildGapFillReviewItems(
  entries: readonly AgentGapFillEntry[],
  approvedKeys: ReadonlySet<string> = new Set(),
  dismissedKeys: ReadonlySet<string> = new Set(),
  /**
   * Id-ene til ingredienser som trygt kan få et kildedyr (animalsk, ikke utenlandsk meieri). Når satt,
   * filtreres velferds-forslag for ikke-kvalifiserte ingredienser BORT – så admin aldri ser en «Godkjenn
   * og legg inn»-knapp som ville feilet på klikk (samme vakter som `saveWelfareSource`). Utelatt i tester.
   */
  welfareEligibleIds?: ReadonlySet<string>,
  /**
   * LIVE dekningsnøkler (`gapKey(id, dimensjon)`) for (ingrediens, område) som ALLEREDE har data målt med
   * nøyaktig samme signaler som ingredienssiden (ADR 0176). Et innebakt forslag for en dekket dimensjon
   * er foreldet – dataen kan ha kommet til etter at forslaget ble bakt – og skjules, så admin aldri bes
   * om å reviewe noe som allerede er i orden. Utelatt i tester (defaults til tomt sett).
   */
  coveredKeys: ReadonlySet<string> = new Set(),
): GapFillReviewItem[] {
  const items: GapFillReviewItem[] = [];
  for (const entry of entries) {
    const key = gapKey(entry.ingredientId, entry.dimension);
    if (approvedKeys.has(key) || dismissedKeys.has(key)) continue;
    // Autoritativ, live sjekk: finnes dataen allerede nå? (Fanger data lagt til ETTER bundling.)
    if (coveredKeys.has(key)) continue;
    if (isAlreadyCovered(entry)) continue;

    if (entry.dimension === "price") {
      const acq = entry.acquisition;
      const nokPerKg = acq?.nokPerKg;
      if (nokPerKg === undefined) continue;
      const hasBand = acq?.nokPerKgLow !== undefined && acq?.nokPerKgHigh !== undefined;
      const found = hasBand
        ? `Foreslått pris fra butikkdata: ${nokPerKg} kr/kg (typisk ${acq!.nokPerKgLow}–${acq!.nokPerKgHigh} kr/kg).`
        : `Foreslått pris fra butikkdata: ${nokPerKg} kr/kg.`;
      items.push({
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        dimension: "price",
        what: "Pris",
        problem: `«${entry.ingredientName}» mangler pris.`,
        found,
        ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
      });
    } else if (entry.dimension === "environment") {
      if (!entry.acquisition?.product) continue;
      items.push({
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        dimension: "environment",
        what: "Klima- og miljøtall",
        problem: `«${entry.ingredientName}» mangler klima- og miljøtall.`,
        found: "Foreslåtte klima- og miljøtall for denne råvaren (utslipp, arealbruk og vannbruk).",
        ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
      });
    } else if (entry.dimension === "welfare") {
      // Dyrevelferd følger DYRET ingrediensen kommer fra (ADR 0136). Agentens oppslagsnøkkel ER
      // kildedyret; godkjenning legger det i kildedyr-registeret (ikke som `enter_data`-bevis), der
      // velferds-skåren beregnes deterministisk fra dyrets rubrikk (prinsipp 9). Vis kun når nøkkelen
      // er et kjent kildedyr – «usikker»/ugyldig kan ikke godkjennes trygt.
      const label = welfareAnimalLabel(entry.lookupKey);
      if (!label) continue;
      // Vis kun forslag for ingredienser som faktisk KAN klassifiseres (samme vakter som godkjenningen):
      // en ikke-kvalifisert ingrediens (utenlandsk meieri, ikke-animalsk, ukjent id) ville ellers gitt et
      // kort som dead-ender med en feilmelding når admin trykker «Godkjenn og legg inn».
      if (welfareEligibleIds && !welfareEligibleIds.has(entry.ingredientId)) continue;
      items.push({
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        dimension: "welfare",
        what: "Dyrevelferd",
        problem: `«${entry.ingredientName}» mangler dyrevelferd.`,
        found: `Dyrevelferd følger dyret ingrediensen kommer fra. Systemet foreslår: ${label}.`,
        ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
      });
    }
    // Næring håndteres ikke som ett-klikks godkjenning her (se buildNutritionGapPointers).
  }
  return items.sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, "nb"));
}

/**
 * Bygger de ENKLE nærings-pekerne: hvert nærings-hull vises i klartekst med en henvisning til datalån-
 * flaten (ADR 0130), der admin velger hvilken lignende ingrediens den skal låne næring fra. Vi legger
 * IKKE inn et tall automatisk her: næring for en eksisterende ingrediens krever en likhets-vurdering
 * (er de to ingrediensene like nok?) som bare et menneske kan gjøre – et maskin-treff er ikke bevis nok.
 * Ren funksjon – testbar uten I/O. Skjuler hull som allerede er løst (`approvedKeys`, dvs. et næringslån
 * finnes), som allerede har data live (`coveredKeys`, f.eks. egne Matvaretabellen-tall – ADR 0176), eller
 * som er valgt bort (`dismissedKeys`).
 */
export function buildNutritionGapPointers(
  entries: readonly AgentGapFillEntry[],
  approvedKeys: ReadonlySet<string> = new Set(),
  dismissedKeys: ReadonlySet<string> = new Set(),
  /**
   * LIVE dekningsnøkler (`gapKey(id, "nutrition")`) for ingredienser som ALLEREDE har næringsdata målt med
   * nøyaktig samme signaler som ingredienssiden (ADR 0176). Fanger næring som kom til ETTER at forslaget
   * ble bakt (f.eks. «Yoghurt naturell» som fikk egne Matvaretabellen-tall i stedet for et datalån), så
   * pekeren ikke lenger vises for noe som er i orden. Utelatt i tester (defaults til tomt sett).
   */
  coveredKeys: ReadonlySet<string> = new Set(),
): NutritionGapPointer[] {
  const pointers: NutritionGapPointer[] = [];
  for (const entry of entries) {
    if (entry.dimension !== "nutrition") continue;
    const key = gapKey(entry.ingredientId, entry.dimension);
    if (approvedKeys.has(key) || dismissedKeys.has(key)) continue;
    // Autoritativ, live sjekk: har ingrediensen næringsdata allerede nå?
    if (coveredKeys.has(key)) continue;
    if (isAlreadyCovered(entry)) continue;
    // Navnet på matvaren systemet fant som ligner – kun et hint (admin velger selv utlåner på datalån-
    // flaten). Vises bare når det finnes; aldri en rå id.
    const similar = entry.acquisition?.match?.foodName;
    pointers.push({
      ingredientId: entry.ingredientId,
      ingredientName: entry.ingredientName,
      problem: `«${entry.ingredientName}» mangler næringsinnhold.`,
      explanation:
        "Næringsinnhold fylles ved å la ingrediensen «låne» næring fra en svært lik ingrediens som " +
        "allerede har tall. Du velger selv hvilken ingrediens som er lik nok, på siden «Datalån mellom " +
        "ingredienser».",
      ...(similar ? { suggestedSimilar: similar } : {}),
      ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
    });
  }
  return pointers.sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, "nb"));
}
