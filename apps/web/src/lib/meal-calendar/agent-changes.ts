import { z } from "zod";
import { IsoDate, type IsoDate as Day } from "@etisk-mat/domain";
import { relativeDay } from "./dates";

/* Det en KI-agent har endret i kalenderen, slik databasen lagrer det, og i ord. Samme ord til agenten og i appen. */

const Row = z.object({
  planned_on: IsoDate,
  recipe_id: z.string(),
  locked: z.boolean(),
  leftovers_of: z.string().nullable(),
});
const Rows = z.record(z.string(), Row);

/** Radene endringen berørte. Bare i `after` er lagt inn, og bare i `before` er tatt bort. */
export const ChangedRows = z.object({ before: Rows, after: Rows });
export type ChangedRows = z.infer<typeof ChangedRows>;

/** «La inn rød linsesuppe i morgen», én linje per rett, i rekkefølgen dagene kommer. */
export function describeChanges(
  { before, after }: ChangedRows,
  titleOf: (recipeId: string) => string,
  today: Day,
): string[] {
  const day = (date: Day) => relativeDay(date, today);
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .flatMap((id): { date: Day; text: string }[] => {
      const [old, now] = [before[id], after[id]];
      const row = now ?? old!;
      const name = (recipeId: string) =>
        `${row.leftovers_of ? "rester av " : ""}«${titleOf(recipeId)}»`;
      const lines = [];
      if (!old) lines.push(`La inn ${name(row.recipe_id)} ${day(row.planned_on)}`);
      else if (!now) lines.push(`Tok bort ${name(row.recipe_id)} ${day(row.planned_on)}`);
      else {
        if (old.recipe_id !== now.recipe_id)
          lines.push(
            `Byttet ${name(old.recipe_id)} med ${name(now.recipe_id)} ${day(now.planned_on)}`,
          );
        if (old.planned_on !== now.planned_on)
          lines.push(
            `Flyttet ${name(now.recipe_id)} fra ${day(old.planned_on)} til ${day(now.planned_on)}`,
          );
        if (old.locked !== now.locked)
          lines.push(`Låste ${now.locked ? "" : "opp "}${name(now.recipe_id)}`);
      }
      return lines.map((text) => ({ date: row.planned_on, text }));
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ text }) => text);
}
