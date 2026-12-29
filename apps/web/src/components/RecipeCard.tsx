import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import type { RecipeAllergens, Score } from "@etisk-mat/domain";
import { Chip, DETAIL_DIMENSIONS, EmptyInline, Icon, RatingStars, scoreState } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { CompactScores } from "@/app/skarverksted/viz";
import { AllergenInfo } from "@/components/AllergenInfo";

/* Oppskriftskort (lenkebasert, Next-ruting). Tro port av design/app/components2.jsx.
   Kortet holdes bevisst enkelt: tid/pris og ev. kosthold-tagger over, og kvalitative
   symboler for de samme skårene som på oppskriftssiden (ikke pris – anslått pris vises som tall). */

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
  allergens,
  showAllergens = false,
  imageUrl,
}: {
  href: string;
  title: string;
  description?: string;
  meta?: { icon: IconName; label: string }[];
  chips?: RecipeCardChip[];
  rating?: { average: number; count: number };
  scores: readonly Score[];
  /** Allergenene i retten – vises nederst når `showAllergens` er på. */
  allergens?: RecipeAllergens;
  /** «Vis allergeninfo» fra oppskriftsfilteret: når true vises allergenene på kortet. */
  showAllergens?: boolean;
  /** Miniatyrbilde (ADR 0150): fyller toppen av kortet kant til kant. Uten bilde vises et ikon. */
  imageUrl?: string;
}) {
  const allUnscored = DETAIL_DIMENSIONS.every(
    (dimension) => scoreState(scores.find((s) => s.dimension === dimension)).kind === "unscored",
  );
  const stars =
    rating && rating.count > 0 ? (
      <RatingStars average={rating.average} count={rating.count} size={14} />
    ) : null;
  return (
    <Link href={href} className="em-card em-recipecard">
      <div className="em-card__body em-recipecard__body">
        <div>
          <h3 className="em-recipecard__title">{title}</h3>
          {meta.length > 0 ? (
            <div className="em-faint em-recipecard__meta">
              {meta.map((bit, index) => (
                <span key={index}>
                  <Icon name={bit.icon} size={13} />
                  {bit.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {description ? <p className="em-muted em-recipecard__desc">{description}</p> : null}

        {chips.length > 0 ? (
          <div className="em-recipecard__chips">
            {chips.map((chip, index) => (
              <Chip key={index} kind={chip.kind} icon={chip.icon}>
                {chip.label}
              </Chip>
            ))}
          </div>
        ) : null}

        {allUnscored ? (
          <>
            {stars}
            <EmptyInline
              icon="missing"
              title="Ingen vurderinger ennå"
              text="Oppskriften er ny. Vurderingene kommer når vi har sikre nok data."
            />
          </>
        ) : (
          <div className="em-recipecard__scores">
            <CompactScores scores={scores} />
            {stars}
          </div>
        )}

        {showAllergens && allergens ? <AllergenInfo allergens={allergens} /> : null}
      </div>
      {/* Etter teksten i koden, så skjermlesere får navnet først. CSS legger bildet øverst. */}
      <div className="em-recipecard__media">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt=""
            fill
            sizes="(max-width: 600px) 100vw, (max-width: 1080px) 50vw, 380px"
          />
        ) : (
          <Icon name="book" size={40} />
        )}
      </div>
    </Link>
  );
}

/* Memoisert: kortene rendres i en .map fra RecipesList/SearchResults, så uten memo
   re-rendres alle kort på hvert tastetrykk i søkefeltet. Props er primitiver/stabile arrays. */
export const RecipeCard = memo(RecipeCardInner);
