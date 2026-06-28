/**
 * Matching av et ingrediensnavn (norsk bokmål) mot en Matvaretabellen-matvare (ADR 0073).
 *
 * REN logikk – ingen nettverk. Heuristikken foretrekker basis-/råvaren: eksakt navn, så basisnavnet
 * (delen før komma, f.eks. «Gulrot» i «Gulrot, norsk, rå»), så «rå», og straffer sammensatte/bearbeidede
 * navn (barnemat, kokt, saus, «… og …»). Kortere navn vinner ved likhet. Et substring-treff alene gir
 * IKKE auto-match (ellers ville «gulrot» matchet «Barnemat … gulrot og potet»). Usikre treff skal til
 * menneskelig review – mappingen (matvarekode → ingrediens) er kvalitetsgaten (jf. INGREDIENT_SELECTION).
 */

/** Den delen av en API-matvare matchingen trenger. */
export interface MatchableFood {
  foodId: string;
  foodName: string;
  searchKeywords?: string[];
}

export interface FoodMatch {
  foodId: string;
  foodName: string;
  score: number;
}

import { foldDiacritics as fold } from "@etisk-mat/domain";

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFC").trim();
}

// Diakritikk-folding (ADR 0086-oppfølging): ingrediens-id-er/slugger er ASCII («rodvinseddik» for
// «rødvinseddik»), så slug-utledede søkenavn må sammenlignes diakritikk-uavhengig mot de aksentuerte
// katalognavnene. Vi folder KUN i likhets-/prefiks-/substring-testene; «rå»/«norsk»-bonusene beholdes
// på de UFOLDEDE tokenene (ellers ville «rå»→«ra» mistet råvare-bonusen).

/** Bearbeidings-/sammensetnings-markører som gjør en matvare til et dårligere basisvare-treff. */
const PROCESSED_MARKERS =
  /(barnemat|baby|tilberedt|kokt|stekt|bakt|grillet|fryst|frossen|hermetis|soltørk|tørket|tørr\b|innlag|marinert|lake|avrent|konsentr|gratin|puré|pure\b|pulver|saus|gryte|suppe|paté|røkt|salt(et)?|panert| og )/;

/** Ord-tokens i et matvarenavn (norsk-bevisst: æ/ø/å teller som bokstaver). */
function words(value: string): Set<string> {
  return new Set(value.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

/** Scorer én matvare mot et normalisert navn. 0 = ingen relevans. */
function scoreFood(food: MatchableFood, normalizedName: string): number {
  const foodName = normalize(food.foodName);
  const base = foodName.split(",")[0]?.trim() ?? foodName;
  const keywords = (food.searchKeywords ?? []).map(normalize);

  // Diakritikk-uavhengig sammenligning (slug-utledede ASCII-navn ↔ aksentuerte katalognavn).
  const foldedName = fold(normalizedName);
  const foldedFoodName = fold(foodName);
  const foldedBase = fold(base);
  const foldedKeywords = keywords.map(fold);

  let score = 0;
  if (foldedFoodName === foldedName) score += 100;
  else if (foldedBase === foldedName) score += 80;
  else if (foldedBase.startsWith(`${foldedName} `)) score += 35;
  else if (foldedKeywords.includes(foldedName)) score += 30;
  else if (foldedFoodName.includes(foldedName)) score += 8;
  else return 0;

  // VIKTIG: token-sjekk, IKKE /\brå\b/ – «å» er ikke et \w-tegn, så ordgrense-regexen bommer på «rå».
  const tokens = words(foodName);
  if (tokens.has("rå")) score += 25; // foretrekk råvaren
  if (tokens.has("norsk")) score += 4; // norsk kontekst, lett vekt
  // Ikke straff bearbeidings-markøren når SELVE søkeordet er en slik vare (chilisaus, bakepulver):
  // straffen finnes for å hindre at en RÅVARE-spørring matcher et bearbeidet produkt («gulrot» →
  // «gulrotsuppe»), ikke for å utelukke produktet når det er nettopp det man søker etter.
  if (PROCESSED_MARKERS.test(foodName) && !PROCESSED_MARKERS.test(normalizedName)) score -= 22;
  return score;
}

/** Rangerte kandidat-treff (synkende score), begrenset til `limit`. */
export function rankFoodMatches(
  foods: readonly MatchableFood[],
  name: string,
  limit = 5,
): FoodMatch[] {
  const normalizedName = normalize(name);
  if (normalizedName.length === 0) return [];
  return (
    foods
      .map((food) => ({
        foodId: food.foodId,
        foodName: food.foodName,
        score: scoreFood(food, normalizedName),
      }))
      .filter((match) => match.score > 0)
      // Synkende score; ved lik score vinner det korteste/enkleste navnet (tie-break).
      .sort((a, b) => b.score - a.score || a.foodName.length - b.foodName.length)
      .slice(0, limit)
  );
}

export interface AutoMatchResult {
  /** Beste treff, eller `null` når ingenting er relevant. */
  best: FoodMatch | null;
  /** Trygt nok til å auto-hente uten review? (tydelig basisvare-treff med margin) */
  confident: boolean;
  /** Topp-kandidatene (for review når `confident` er false). */
  candidates: FoodMatch[];
}

/**
 * Avgjør om vi trygt kan auto-hente: topptreffet må være et tydelig basisvare-treff (score ≥ 80,
 * dvs. eksakt navn eller basisnavn) OG ha klar margin (≥ 15) til nest beste. Ellers → review.
 */
export function bestAutoMatch(foods: readonly MatchableFood[], name: string): AutoMatchResult {
  const candidates = rankFoodMatches(foods, name);
  const best = candidates[0] ?? null;
  const second = candidates[1];
  const confident =
    best !== null && best.score >= 80 && (second === undefined || best.score - second.score >= 15);
  return { best, confident, candidates };
}
