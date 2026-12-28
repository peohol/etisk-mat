import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import type { RecipeAllergens, Score } from "@etisk-mat/domain";
import { Chip, CompactScores, EmptyInline, Icon, RatingStars, scoreState } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { AllergenInfo } from "@/components/AllergenInfo";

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
  /** Miniatyrbilde (ADR 0150): fyller bunnen av kortet kant til kant, under alt annet innhold. */
  imageUrl?: string;
}) {
  const allUnscored = CARD_SCORE_DIMS.every(
    (dimension) => scoreState(scores.find((s) => s.dimension === dimension)).kind === "unscored",
  );
  return (
    <Link
      href={href}
      className="em-card lx-card"
      // Flex-kolonne (ikke block) så miniatyrbildet kan pinnes til bunnen (marginTop: auto) også
      // når grid-et strekker kortene i samme rad til lik høyde.
      style={{ textDecoration: "none", color: "inherit", display: "flex", flexDirection: "column" }}
    >
      <div className="em-card__body lx-card__body">
        <div className="lx-card__head">
          <h3 className="em-display lx-card__title" style={{ fontSize: 18.5, lineHeight: 1.12 }}>
            {title}
          </h3>
          {meta.length > 0 ? (
            <div
              className="lx-card__meta"
              style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 7 }}
            >
              {meta.map((bit, index) => (
                <span
                  key={index}
                  className="em-faint"
                  data-meta={bit.icon}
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
            className="em-muted lx-card__desc"
            style={{
              fontSize: 13,
              lineHeight: "var(--em-leading-tight)",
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
          <div className="lx-card__chips" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {chips.map((chip, index) => (
              <Chip key={index} kind={chip.kind} icon={chip.icon}>
                {chip.label}
              </Chip>
            ))}
          </div>
        ) : null}

        {allUnscored ? (
          <div className="lx-card__foot lx-contents">
            {rating && rating.count > 0 ? (
              <RatingStars average={rating.average} count={rating.count} size={14} />
            ) : null}
            <EmptyInline
              icon="missing"
              title="Ingen vurderinger ennå"
              text="Oppskriften er ny. Vurderingene kommer når vi har sikre nok data."
            />
          </div>
        ) : (
          <div
            className="lx-card__foot"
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

        {showAllergens && allergens ? <AllergenInfo allergens={allergens} /> : null}
      </div>
      {/* Miniatyrbildet ligger UTENFOR .em-card__body: kant til kant uten margin, og kortets
          overflow:hidden + border-radius lar bildet følge de avrundede hjørnene. Dekorativt
          (alt="") – tittelen står rett over. */}
      {imageUrl ? (
        <div
          className="lx-card__media"
          style={{ position: "relative", aspectRatio: "3 / 2", marginTop: "auto" }}
        >
          <Image
            src={imageUrl}
            alt=""
            fill
            sizes="(max-width: 700px) 100vw, 400px"
            style={{ objectFit: "cover" }}
          />
        </div>
      ) : (
        <div className="lx-only lx-card__media lx-card__media--empty" aria-hidden="true">
          <Icon name="book" size={40} />
        </div>
      )}
    </Link>
  );
}

/* Memoisert: kortene rendres i en .map fra RecipesList/SearchResults, så uten memo
   re-rendres alle kort på hvert tastetrykk i søkefeltet. Props er primitiver/stabile arrays. */
export const RecipeCard = memo(RecipeCardInner);
