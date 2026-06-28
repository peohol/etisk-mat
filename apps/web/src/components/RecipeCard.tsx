import { memo } from "react";
import Link from "next/link";
import { ALLERGEN_LABELS_NB } from "@etisk-mat/domain";
import type { Allergen, Score } from "@etisk-mat/domain";
import { Chip, CompactScores, EmptyInline, Icon, RatingStars, scoreState } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";

/* Oppskriftskort (lenkebasert, Next-ruting). Tro port av design/app/components2.jsx.
   Kortet holdes bevisst enkelt: tid/pris og ev. kosthold-tagger over, og kvalitative
   symboler for helse, miljø og etikk (ikke pris – anslått pris vises som tall). */

const CARD_SCORE_DIMS = ["health", "environment", "ethics"] as const;

export interface RecipeCardChip {
  kind?: "neutral" | "data" | "accent" | "good" | "warn" | "missing";
  icon?: IconName;
  label: string;
}

function RecipeCardInner({
  href,
  title,
  description,
  meta = [],
  chips = [],
  rating,
  scores,
  allergens = [],
  showAllergens = false,
}: {
  href: string;
  title: string;
  description?: string;
  meta?: { icon: IconName; label: string }[];
  chips?: RecipeCardChip[];
  rating?: { average: number; count: number };
  scores: readonly Score[];
  /** Allergenene retten inneholder – vises som røde piller nederst når `showAllergens` er på. */
  allergens?: readonly Allergen[];
  /** «Vis allergeninfo» fra oppskriftsfilteret: når true vises allergen-pillene på kortet. */
  showAllergens?: boolean;
}) {
  const allUnscored = CARD_SCORE_DIMS.every(
    (dimension) => scoreState(scores.find((s) => s.dimension === dimension)).kind === "unscored",
  );
  return (
    <Link
      href={href}
      className="em-card"
      style={{ textDecoration: "none", color: "inherit", display: "block" }}
    >
      <div className="em-card__body">
        <div>
          <h3 className="em-display" style={{ fontSize: 18.5, lineHeight: 1.12 }}>
            {title}
          </h3>
          {meta.length > 0 ? (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 7 }}>
              {meta.map((bit, index) => (
                <span
                  key={index}
                  className="em-faint"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12 }}
                >
                  <Icon name={bit.icon} size={13} />
                  {bit.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {description ? (
          <p
            className="em-muted"
            style={{
              fontSize: 13,
              lineHeight: 1.45,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {description}
          </p>
        ) : null}

        {chips.length > 0 ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {chips.map((chip, index) => (
              <Chip key={index} kind={chip.kind} icon={chip.icon}>
                {chip.label}
              </Chip>
            ))}
          </div>
        ) : null}

        {allUnscored ? (
          <>
            {rating && rating.count > 0 ? (
              <RatingStars average={rating.average} count={rating.count} size={14} />
            ) : null}
            <EmptyInline
              icon="missing"
              title="Ingen vurderinger ennå"
              text="Oppskriften er ny. Vurderingene kommer når vi har sikre nok data."
            />
          </>
        ) : (
          <div
            style={{
              marginTop: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <CompactScores scores={scores} dims={[...CARD_SCORE_DIMS]} />
            {rating && rating.count > 0 ? (
              <RatingStars average={rating.average} count={rating.count} size={14} />
            ) : null}
          </div>
        )}

        {showAllergens && allergens.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
            {allergens.map((allergen) => (
              <Chip key={allergen} kind="danger" icon="ban">
                {ALLERGEN_LABELS_NB[allergen]}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>
    </Link>
  );
}

/* Memoisert: kortene rendres i en .map fra RecipesList/SearchResults, så uten memo
   re-rendres alle kort på hvert tastetrykk i søkefeltet. Props er primitiver/stabile arrays. */
export const RecipeCard = memo(RecipeCardInner);
