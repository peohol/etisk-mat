import { z } from "zod";

/** Vekten av et stykke når oppskriften sier at det er stort eller lite (#918, ADR 0092). */
export const GramPerPieceBySize = z
  .object({ liten: z.number().positive().optional(), stor: z.number().positive().optional() })
  .strict();
export type GramPerPieceBySize = z.infer<typeof GramPerPieceBySize>;

/**
 * Vekten til en variant som er samme ingrediens, men veier noe annet: en bakepotet er større enn en vanlig potet, og
 * makaroni pakker tettere enn annen pasta. Næring, klima og pris er de samme. Leses med `weightFactsOfLine`.
 */
export const VariantWeight = z
  .object({
    /** Navnet på varianten, slik leseren ser det. */
    name: z.string().min(1),
    /** Ordene i oppskriften som sier at det er varianten, med alle bøyninger, på norsk og engelsk. */
    words: z.array(z.string().min(1)).min(1),
    densityGramPerMl: z.number().positive().optional(),
    gramPerPiece: z.number().positive().optional(),
    gramPerPieceBySize: GramPerPieceBySize.optional(),
  })
  .strict();
export type VariantWeight = z.infer<typeof VariantWeight>;

/** Tekstene om linjen som kan si hvilken variant det er. */
export interface VariantText {
  note?: string | null;
  sourceLines?: readonly string[];
}

export interface VariantWeightFacts {
  densityGramPerMl?: number | undefined;
  gramPerPiece?: number | undefined;
  gramPerPieceBySize?: GramPerPieceBySize | undefined;
  variantWeights?: VariantWeight[] | undefined;
}

const mentions = (text: string, words: readonly string[]): boolean => {
  const lower = text.toLowerCase();
  return words.some((word) => {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + 1)) {
      const isLetter = (char: string | undefined) => char !== undefined && /\p{L}/u.test(char);
      if (!isLetter(lower[at - 1]) && !isLetter(lower[at + word.length])) return true;
    }
    return false;
  });
};

/**
 * Vektene som gjelder linjen: variantens egne når oppskriften nevner nettopp én variant, ellers ingrediensens. Har
 * varianten stykkvekt, følger målene for små og store stykker med den, så to varer aldri blandes. Ren funksjon.
 */
export function weightFactsOfLine<T extends VariantWeightFacts>(line: VariantText, facts: T): T {
  if (!facts.variantWeights?.length) return facts;
  const texts = [line.note ?? "", ...(line.sourceLines ?? [])];
  const [variant, ...others] = facts.variantWeights.filter(({ words }) =>
    texts.some((text) => mentions(text, words)),
  );
  if (variant === undefined || others.length > 0) return facts;
  const { densityGramPerMl, gramPerPiece, gramPerPieceBySize } = variant;
  return {
    ...facts,
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece, gramPerPieceBySize } : {}),
  };
}
