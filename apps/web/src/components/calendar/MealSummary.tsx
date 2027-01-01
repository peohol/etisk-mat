import {
  HISTORY_DAYS,
  type HistoryAverage,
  type HistorySummary,
  type RecentHistory,
} from "@etisk-mat/domain";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { formatNok } from "@/lib/format-price";
import { fmtQty, formatEnvironmentValue } from "@/lib/format-quantity";
import { portionCount } from "@/lib/format-servings";

interface Row {
  label: string;
  text: (period: HistorySummary) => string;
  /** Gjennomsnittet raden viser. Da står det hvor mange matlaginger det bygger på, når det ikke er alle. */
  average?: (period: HistorySummary) => HistoryAverage;
  /** Raden vises bare når minst én av periodene har noe å vise. */
  when?: (period: HistorySummary) => boolean;
  /** Bygger på notatene, som er skjult når brukeren ikke fører dem. */
  isNoted?: boolean;
}

const averageRow = (
  label: string,
  average: (period: HistorySummary) => HistoryAverage,
  format: (value: number) => string,
): Row => ({
  label,
  average,
  text: (period) => {
    const { value } = average(period);
    return value === null ? "For få tall" : `ca. ${format(value)}`;
  },
  when: (period) => average(period).known > 0,
});

const ROWS: readonly Row[] = [
  { label: "Måltider", text: ({ meals }) => String(meals) },
  {
    label: "Laget mat",
    text: ({ cooked }) => `${cooked} ${cooked === 1 ? "gang" : "ganger"}`,
  },
  { label: "Forskjellige retter", text: ({ dishes }) => String(dishes) },
  averageRow(
    "Pris per porsjon",
    ({ priceNok }) => priceNok,
    (nok) => `${formatNok(nok)} kr`,
  ),
  averageRow(
    "Klima per porsjon",
    ({ climateKg }) => climateKg,
    (kg) => formatEnvironmentValue("kg_co2e", kg),
  ),
  {
    ...averageRow(
      "Tid per matlaging",
      ({ minutes }) => minutes,
      (minutes) => `${fmtQty(minutes)} min`,
    ),
    isNoted: true,
  },
  {
    label: "Kastede rester",
    text: ({ discarded }) => (discarded === 0 ? "Ingen registrert" : portionCount(discarded)),
    when: ({ discarded }) => discarded > 0,
  },
];

function Value({ row, period }: { row: Row; period: HistorySummary }) {
  const known = row.average?.(period).known;
  return (
    <td>
      {row.text(period)}
      {known !== undefined && known < period.cooked ? (
        <small>
          {known} av {period.cooked} ganger
        </small>
      ) : null}
    </td>
  );
}

/** Det brukeren har laget og spist i det siste. Én linje, og tallene for den som åpner den. */
export function MealSummary({
  current,
  previous,
  tracksCooking,
}: RecentHistory & { tracksCooking: boolean }) {
  const periods = previous ? [current, previous] : [current];
  const rows = ROWS.filter(
    ({ when, isNoted }) => (tracksCooking || !isNoted) && (!when || periods.some(when)),
  );
  return (
    <section className="emd-history" aria-label="Det du har laget og spist">
      <AnimatedDetails
        summary={`Siste ${HISTORY_DAYS} dager: ${current.meals} måltider`}
        summaryClassName="emd-wishes__more"
      >
        <table>
          {previous ? (
            <thead>
              <tr>
                <td />
                <th scope="col">Siste {HISTORY_DAYS} dager</th>
                <th scope="col">{HISTORY_DAYS} dagene før</th>
              </tr>
            </thead>
          ) : null}
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {periods.map((period, index) => (
                  <Value key={index} row={row} period={period} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Gjelder bare maten du har registrert her, ikke alt du spiser. Pris og klima gjelder
          porsjonen i oppskriften, slik tallene var da du laget maten.
        </p>
      </AnimatedDetails>
    </section>
  );
}
