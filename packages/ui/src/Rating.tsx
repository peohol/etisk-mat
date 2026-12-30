import type { CSSProperties } from "react";

/* Brukerrating: stjerner (snitt, presis delfylling) + normalisert histogram.
   Tallformat er norsk (komma som desimaltegn). */

const STAR_PATH =
  "M12 2l2.95 5.98 6.6.96-4.78 4.66 1.13 6.57L12 17.77l-5.9 3.1 1.13-6.57L2.45 8.94l6.6-.96z";

/** Én stjerne (ikon). Eksportert for interaktive stjernevelgere i appene. */
export function RatingStarIcon({ size, fill }: { size: number; fill: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ display: "block" }}
    >
      <path d={STAR_PATH} fill={fill} />
    </svg>
  );
}

const Star = RatingStarIcon;

/** Snittet slik det vises (én desimal). Felles for visning og sortering, så likt viste snitt rangeres likt. */
export function displayedRatingAverage(average: number): number {
  return Math.round(average * 10) / 10;
}

function fmtAverage(average: number): string {
  return displayedRatingAverage(average).toFixed(1).replace(".", ",");
}

/** Fem stjerner med presis delfylling etter snittet, fulgt av «snitt (antall)». */
export function RatingStars({
  average,
  count,
  size = 15,
  showCount = true,
}: {
  average: number;
  count: number;
  size?: number;
  showCount?: boolean;
}) {
  const fillPct = count > 0 ? Math.max(0, Math.min(1, average / 5)) * 100 : 0;
  const rowStyle: CSSProperties = { display: "inline-flex", gap: 2 };
  return (
    <span
      style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
      aria-label={
        count > 0 ? `${fmtAverage(average)} av 5 stjerner, ${count} stemmer` : "Ingen stemmer ennå"
      }
    >
      {/* `position: relative` er kun containing block for fyll-overlayet under – ingen egen z-index,
          så stjernene deler kortets stacking-nivå og kan ikke male seg foran modaler/overlay. */}
      <span style={{ position: "relative", display: "inline-block", lineHeight: 0 }}>
        <span style={rowStyle}>
          {[0, 1, 2, 3, 4].map((index) => (
            <Star key={index} size={size} fill="var(--em-line-strong)" />
          ))}
        </span>
        <span
          style={{
            position: "absolute",
            inset: 0,
            width: `${fillPct}%`,
            overflow: "hidden",
            whiteSpace: "nowrap",
          }}
        >
          <span style={rowStyle}>
            {[0, 1, 2, 3, 4].map((index) => (
              <Star key={index} size={size} fill="var(--em-accent-fg)" />
            ))}
          </span>
        </span>
      </span>
      {showCount ? (
        count > 0 ? (
          <span style={{ fontSize: 13, color: "var(--em-ink-2)", fontWeight: 600 }}>
            {fmtAverage(average)}{" "}
            <span className="em-faint" style={{ fontWeight: 500 }}>
              ({count})
            </span>
          </span>
        ) : (
          <span className="em-faint" style={{ fontSize: 12.5 }}>
            Ingen stemmer ennå
          </span>
        )
      ) : null}
    </span>
  );
}

/** Normalisert ratinghistogram: høyeste søyle fyller alltid full bredde, uansett antall stemmer. */
export function RatingHistogram({ distribution }: { distribution: readonly number[] }) {
  const max = Math.max(1, ...distribution);
  const rows = [5, 4, 3, 2, 1];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {rows.map((star) => {
        const value = distribution[star - 1] ?? 0;
        const widthPct = (value / max) * 100;
        return (
          <div key={star} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              className="em-mono"
              style={{
                fontSize: 12,
                color: "var(--em-ink-2)",
                width: 28,
                flexShrink: 0,
                fontWeight: 600,
              }}
            >
              {star}★
            </span>
            <div
              style={{
                flex: 1,
                height: 9,
                borderRadius: 999,
                background: "var(--em-surface-sunken)",
                overflow: "hidden",
              }}
            >
              <span
                style={{
                  display: "block",
                  height: "100%",
                  width: `${widthPct}%`,
                  borderRadius: 999,
                  background: "var(--em-accent-fg)",
                }}
              />
            </div>
            <span
              className="em-mono"
              style={{
                fontSize: 11.5,
                color: "var(--em-ink-3)",
                width: 28,
                textAlign: "right",
                flexShrink: 0,
              }}
            >
              {value}
            </span>
          </div>
        );
      })}
    </div>
  );
}
