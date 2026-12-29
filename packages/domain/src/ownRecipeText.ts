import { z } from "zod";
import { Id, IsoDate } from "./common";
import type { RecipeIngredient } from "./recipe";
import { textsWithNumbersNotInSource } from "./sourceText";

/**
 * Teksten til en av eierens egne oppskrifter, med det eieren har svart i ettertid (ADR 20261229-tgz1, #978).
 * Eieren har skrevet kilden, så et svar retter kildeteksten i stedet for å bli en mengde kilden ikke oppgir.
 * Teksten regnes alltid ut fra den første versjonen og alle svarene, så den blir den samme hver gang.
 */

const Line = z.string().max(1000);

const OwnerAnswer = z
  .object({
    statedOn: IsoDate,
    /** Hvor svaret står, så kontrolløren kan slå det opp. */
    reference: z.string().trim().min(3).max(500),
    /** Eierens ord, ordrett. */
    quote: z.string().trim().min(3).max(2000),
    /** Hver linje i teksten som endres. `becomes` kan ha flere linjer, så en ny linje kan settes inn. */
    changes: z
      .array(
        z
          .object({
            line: z.string().trim().min(1).max(1000),
            /** Overskriften linjen står under («Hvit saus»). Trengs når den samme linjen står i flere deler. */
            under: z.string().trim().min(1).max(200).optional(),
            becomes: z.array(Line).min(1).max(10),
          })
          .strict(),
      )
      .min(1)
      .max(40),
  })
  .strict();

export const OwnRecipeText = z
  .object({
    candidateId: Id,
    /** Teksten slik eieren først leverte den, linje for linje. Endres aldri. */
    originalText: z.array(Line).min(1).max(1000),
    /** I den rekkefølgen de ble gitt. Et brukt svar endres ikke; en ny rettelse er et nytt svar. */
    answers: z.array(OwnerAnswer).min(1).max(50),
  })
  .strict();
export type OwnRecipeText = z.infer<typeof OwnRecipeText>;

/** Overskriften over en linje: den nærmeste linjen foran som verken er tom, et punkt i en liste eller et steg. */
const headingAbove = (lines: readonly string[], position: number): string | undefined =>
  lines
    .slice(0, position)
    .map((text) => text.trim())
    .filter((text) => text !== "" && !/^(?:[*•-]|\d+[.)])/u.test(text))
    .at(-1);

/**
 * Teksten etter hvert svar, den første uten noen: `versions.at(-1)` er dagens tekst. Et tall i en ny linje må stå
 * i svaret eller i linjen den erstatter. Kan et svar ikke brukes, kommer alt som må rettes i stedet.
 */
export function ownRecipeVersions({
  originalText,
  answers,
}: OwnRecipeText): { versions: string[] } | { problems: string[] } {
  const lines = [...originalText];
  const versions = [lines.join("\n")];
  const problems: string[] = [];
  answers.forEach(({ quote, changes }, index) => {
    for (const { line, under, becomes } of changes) {
      const where = `Svar ${index + 1}, «${line}»${under ? ` under «${under}»` : ""}`;
      const [position, another] = lines.flatMap((text, at) =>
        text.trim() === line && (!under || headingAbove(lines, at) === under) ? [at] : [],
      );
      if (position === undefined) {
        problems.push(`${where}: linjen finnes ikke i teksten.`);
      } else if (another !== undefined) {
        problems.push(
          `${where}: linjen står flere ganger, så det er uklart hvilken som skal endres. Oppgi overskriften i «under».`,
        );
      } else {
        for (const text of textsWithNumbersNotInSource(becomes, `${quote}\n${line}`)) {
          problems.push(`${where}: «${text}» har et tall som ikke står i svaret.`);
        }
        lines.splice(position, 1, ...becomes);
      }
    }
    versions.push(lines.join("\n"));
  });
  return problems.length > 0 ? { problems } : { versions };
}

/** Sier kildelinjen selv at vekten er anslått («16 lasagneplater (300 g, anslått vekt)»), sier notatet det også. */
export function withStatedEstimate(line: RecipeIngredient): RecipeIngredient {
  const { canonicalQuantity, canonicalUnit, displayUnit, note, sourceLines = [] } = line;
  if (
    displayUnit !== "stk" ||
    canonicalUnit !== "g" ||
    canonicalQuantity === undefined ||
    !sourceLines.some((text) => /anslått vekt/iu.test(text)) ||
    /anslått vekt/iu.test(note ?? "")
  ) {
    return line;
  }
  const own = `anslått vekt, ${canonicalQuantity} g til sammen`;
  return { ...line, note: note ? `${own}; ${note}` : own };
}
