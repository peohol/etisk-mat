import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Score, ScoreDimension, SourceType } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import {
  barFillStyle,
  scoreColor,
  readableInk,
  SCALE_GRADIENT_CSS,
  confInfo,
  dimLabel,
  scoreState,
} from "./score-logic";

/* Etisk Mat — designprimitiver (tro port av design/app/components.jsx til TSX). */

type ChipKind = "neutral" | "data" | "accent" | "good" | "warn" | "danger" | "missing";

export function Chip({
  kind = "neutral",
  icon,
  lg,
  children,
}: {
  kind?: ChipKind;
  icon?: IconName;
  lg?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`em-chip em-chip--${kind}${lg ? " em-chip--lg" : ""}`}>
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}

export function ConfidenceMeter({
  confidence,
  showLabel = true,
}: {
  confidence: number | null | undefined;
  showLabel?: boolean;
}) {
  const info = confInfo(confidence);
  return (
    <span
      className="em-conf"
      title={`Sikkerhet: ${confidence != null ? confidence.toFixed(2) : "–"}`}
    >
      <span className="em-conf__bars" aria-hidden="true">
        <i className={info.level >= 1 ? "on" : ""} />
        <i className={info.level >= 2 ? "on" : ""} />
        <i className={info.level >= 3 ? "on" : ""} />
      </span>
      {showLabel ? <span>{info.label}</span> : null}
    </span>
  );
}

/** Full skårrad — brukes i detalj og forklaring. `onWhy` gjør «Hvorfor?»-knappen synlig. */
export function ScoreRow({
  dimension,
  score,
  showNumber = true,
  onWhy,
}: {
  dimension: ScoreDimension;
  score: Score | undefined;
  showNumber?: boolean;
  onWhy?: (dimension: ScoreDimension) => void;
}) {
  const state = scoreState(score);
  const color = scoreColor(state);
  const pct = state.value != null ? Math.max(6, Math.min(100, state.value)) : 0;
  const unscored = state.kind === "unscored";
  const hasExplanation = Boolean(score?.explanation?.summary);
  return (
    <div className="em-scorerow">
      <span
        className="em-scorerow__icon"
        style={{ color: unscored ? "var(--em-ink-3)" : color.ink }}
      >
        <Icon name={dimension as IconName} size={18} />
      </span>
      <div className="em-scorerow__main">
        <div className="em-scorerow__top">
          <span className="em-scorerow__label">{dimLabel(dimension)}</span>
          <span
            className="em-scorerow__band"
            style={{ color: unscored ? "var(--em-ink-3)" : color.ink, fontWeight: unscored ? 500 : 600 }}
          >
            {state.bandLabel}
            {showNumber && state.value != null ? (
              <span
                className="em-mono"
                style={{ fontWeight: 500, marginLeft: 6, fontSize: 11, opacity: 0.7 }}
              >
                ~{Math.round(state.value)}
              </span>
            ) : null}
          </span>
        </div>
        <div className={`em-bar${unscored ? " em-bar--missing" : ""}`}>
          {!unscored ? (
            <span
              className="em-bar__fill"
              style={{
                right: `${100 - pct}%`,
                ...barFillStyle(state),
                opacity: state.kind === "preliminary" ? 0.5 : 1,
              }}
            />
          ) : null}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 6,
            gap: 8,
          }}
        >
          {unscored ? (
            <span className="em-faint" style={{ fontSize: 11 }}>
              Mangler datagrunnlag
            </span>
          ) : (
            <ConfidenceMeter confidence={score?.confidence} />
          )}
          {onWhy && hasExplanation ? (
            <button type="button" className="em-linkbtn" onClick={() => onWhy(dimension)}>
              Hvorfor? <Icon name="chevron" size={12} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Kompakt skåroversikt for oppskriftskort: fargekodede dimensjons-merker. */
export function CompactScores({
  scores,
  dims = ["health", "environment", "price", "ethics"],
}: {
  scores: readonly Score[];
  dims?: ScoreDimension[];
}) {
  return (
    <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
      {dims.map((dimension) => {
        const state = scoreState(scores.find((s) => s.dimension === dimension));
        const color = scoreColor(state);
        const missing = state.band === "missing";
        // Fullmettet bakgrunnsfarge med symbol i den fargen (svart/hvit) som gir best kontrast.
        return (
          <span
            key={dimension}
            title={`${dimLabel(dimension)}: ${state.bandLabel}`}
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: missing ? "transparent" : color.solid,
              color: missing ? "var(--em-ink-3)" : readableInk(color.solid),
              border: missing ? "1px dashed var(--em-line-strong)" : "1px solid transparent",
              opacity: state.band === "prelim" ? 0.7 : 1,
            }}
          >
            <Icon name={dimension as IconName} size={16} />
          </span>
        );
      })}
    </div>
  );
}

export function CaveatBox({
  warn,
  title,
  items,
  icon = "info",
  children,
}: {
  warn?: boolean;
  title?: ReactNode;
  items?: string[];
  icon?: IconName;
  children?: ReactNode;
}) {
  return (
    <div className={`em-caveat${warn ? " em-caveat--warn" : ""}`}>
      <Icon name={icon} size={16} />
      <div>
        {title ? <strong style={{ fontWeight: 700 }}>{title}</strong> : null}
        {children}
        {items && items.length > 0 ? (
          <ul>
            {items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export function DataBanner({ children }: { children?: ReactNode }) {
  return (
    <div className="em-databanner">
      <Icon name="info" size={14} />
      <span>
        {children ?? (
          <>
            Tidlig versjon — alle skårer er <b>eksempeldata</b>, ikke reelle vurderinger.
          </>
        )}
      </span>
    </div>
  );
}

export function StatGrid({
  items,
}: {
  items: { k: string; v: ReactNode; unit?: string }[];
}) {
  return (
    <div className="em-stats">
      {items.map((item, index) => (
        <div className="em-stat" key={index}>
          <div className="em-stat__k">{item.k}</div>
          <div className="em-stat__v">
            {item.v}
            {item.unit ? <small> {item.unit}</small> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface NutritionRow {
  label: string;
  value: string;
  indent?: boolean;
  /**
   * Forhåndsformatert «% av anbefalt daglig inntak» (f.eks. «25 %»), vist svakt til høyre for
   * verdien. Utelatt når næringsstoffet ikke har en referanseverdi i valgt kategori.
   */
  percent?: string;
}

export function NutritionPanel({
  rows,
  source,
  referenceSource,
  coverage,
}: {
  rows: NutritionRow[] | null;
  /** Kilde for de absolutte næringstallene (f.eks. Matvaretabellen). */
  source?: SourceLike | null;
  /**
   * Kilde for «%»-kolonnen (referanseverdiene for anbefalt daglig inntak, f.eks. Helsedirektoratet).
   * Vises ved siden av `source` nederst, men kun når minst én rad faktisk har en prosent.
   */
  referenceSource?: SourceLike | null;
  coverage?: "god" | "delvis" | "mangler" | null;
}) {
  if (!rows || rows.length === 0) {
    return (
      <EmptyInline
        icon="missing"
        title="Næringsdata mangler"
        text="Flere ingredienser mangler kildebelagt næringsdata, så vi viser ingen tall her ennå."
      />
    );
  }
  const showsPercent = rows.some((row) => row.percent != null);
  const showReferenceSource = showsPercent && referenceSource != null;
  return (
    <div>
      <div className="em-nutri">
        {rows.map((row) => (
          <div className="em-nutri__row" key={row.label}>
            <span
              className={row.indent ? "em-muted" : undefined}
              style={row.indent ? { paddingLeft: 10 } : undefined}
            >
              {row.label}
            </span>
            <span className="em-nutri__v">
              <b className="em-mono">{row.value}</b>
              {row.percent != null ? (
                <span className="em-faint em-nutri__pct em-mono">{row.percent}</span>
              ) : null}
            </span>
          </div>
        ))}
      </div>
      {source || showReferenceSource ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            flexWrap: "wrap",
            marginTop: 10,
            gap: 6,
          }}
        >
          {source ? <SourceTag source={source} /> : null}
          {showReferenceSource ? <SourceTag source={referenceSource} /> : null}
        </div>
      ) : null}
      {coverage === "delvis" ? (
        <div style={{ marginTop: 10 }}>
          <CaveatBox icon="info" title="Delvis dekket. ">
            Noen verdier er anslått fordi enkelte ingredienser mangler komplett kildedata.
          </CaveatBox>
        </div>
      ) : null}
    </div>
  );
}

export interface SourceLike {
  /** Kilde-id (f.eks. "src-matvaretabellen"); brukes til å lenke kildemerket til riktig kildekort. */
  id?: string;
  title: string;
  sourceType?: SourceType | string;
  publisher?: string;
  notes?: string;
  approvalStatus?: "candidate" | "approved" | "restricted" | "rejected";
  allowedForDimensions?: string[];
}

/**
 * Liten kildemerkelapp (skjold + navn). Når kilden har en id, blir merket en lenke til kildekortet
 * på «Kilder»-siden (#id), så brukeren kan lese mer om kilden og hvordan vi bruker den.
 */
export function SourceTag({ source }: { source: SourceLike }) {
  const approved = source.approvalStatus !== "candidate" && source.approvalStatus !== "rejected";
  const body = (
    <>
      <Icon name={approved ? "sourced" : "info"} size={12} />
      {source.title}
    </>
  );
  if (source.id) {
    return (
      <a className="em-chip em-chip--data em-srctag" href={`/kilder#${source.id}`} style={{ height: 22 }}>
        {body}
      </a>
    );
  }
  return (
    <span className="em-chip em-chip--data" style={{ height: 22 }}>
      {body}
    </span>
  );
}

const SOURCE_TYPE_LABEL: Record<string, string> = {
  database: "Database",
  scientific_publication: "Vitenskapelig publikasjon",
  official_guideline: "Offentlig retningslinje",
  manufacturer: "Produsent",
  manual_entry: "Manuell registrering",
  other: "Annet",
};

/** Norske etiketter for kildedimensjonene (domenets `SourceDimension`-koder). */
export const SOURCE_DIMENSION_LABELS_NB: Record<string, string> = {
  recipe: "oppskrifter",
  nutrition: "næringsinnhold",
  price: "pris",
  environment: "miljø",
  animal_welfare: "dyrevelferd",
  scoring_methodology: "vurderingsmetode",
  density: "tetthet/omregning",
};

const STATUS_LABEL: Record<string, string> = {
  approved: "Godkjent",
  candidate: "Kandidat",
  restricted: "Begrenset",
  rejected: "Forkastet",
};

export function SourceStatusBadge({ status }: { status: string }) {
  return <span className={`em-srcstatus em-srcstatus--${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function SourceRow({ source, showStatus = true }: { source: SourceLike; showStatus?: boolean }) {
  const approved = source.approvalStatus === "approved";
  const meta = [
    source.sourceType ? (SOURCE_TYPE_LABEL[source.sourceType] ?? source.sourceType) : null,
    source.publisher,
    source.allowedForDimensions && source.allowedForDimensions.length > 0
      ? `for ${source.allowedForDimensions
          .map((dimension) => SOURCE_DIMENSION_LABELS_NB[dimension] ?? dimension)
          .join(", ")}`
      : null,
  ].filter(Boolean);
  return (
    <div className="em-srcrow">
      <span className="em-srcrow__icon">
        <Icon name={approved ? "sourced" : "book"} size={16} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="em-srcrow__title">{source.title}</span>
          {showStatus && source.approvalStatus ? (
            <SourceStatusBadge status={source.approvalStatus} />
          ) : null}
        </div>
        {meta.length > 0 ? <div className="em-srcrow__meta">{meta.join(" · ")}</div> : null}
        {source.notes ? (
          <div className="em-srcrow__meta" style={{ marginTop: 3 }}>
            {source.notes}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyInline({
  icon = "info",
  title,
  text,
}: {
  icon?: IconName;
  title: ReactNode;
  text?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        padding: "14px 14px",
        borderRadius: "var(--em-r-md)",
        border: "1px dashed var(--em-line-strong)",
        color: "var(--em-ink-2)",
        background: "var(--em-surface-2)",
      }}
    >
      <span style={{ color: "var(--em-ink-3)" }}>
        <Icon name={icon} size={18} />
      </span>
      <div>
        <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--em-ink)" }}>{title}</div>
        {text ? <div style={{ fontSize: 12.5, fontWeight: 500, marginTop: 2 }}>{text}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon = "search",
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="em-empty">
      <span className="em-empty__icon">
        <Icon name={icon} size={24} />
      </span>
      <h3 className="em-display" style={{ fontSize: 19 }}>
        {title}
      </h3>
      {text ? (
        <p className="em-muted" style={{ fontSize: 13.5, maxWidth: 280, lineHeight: 1.5 }}>
          {text}
        </p>
      ) : null}
      {action}
    </div>
  );
}

/** Liten fargenøkkel for skår-skalaen: trinnløs gradient fra Lav (rød) til God (grønn). */
export function BandLegend({ compact }: { compact?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: compact ? 10 : 14, flexWrap: "wrap" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12 }}>
        <span className="em-muted">Lav</span>
        <span
          aria-hidden="true"
          style={{
            width: compact ? 84 : 120,
            height: 10,
            borderRadius: 999,
            background: SCALE_GRADIENT_CSS,
            flexShrink: 0,
          }}
        />
        <span className="em-muted">God</span>
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
        <span
          style={{ width: 12, height: 12, borderRadius: 4, border: "1px dashed var(--em-line-strong)", flexShrink: 0 }}
        />
        <span className="em-faint">Ikke vurdert</span>
      </span>
    </div>
  );
}

/** Bunn-sheet (mobil) / sentrert modal (desktop). Presentasjon; lukking styres av forelder. */
export function Sheet({
  title,
  subtitle,
  onClose,
  headRight,
  centered,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  headRight?: ReactNode;
  centered?: boolean;
  children: ReactNode;
}) {
  const headStyle: CSSProperties | undefined = centered ? { paddingTop: 16 } : undefined;
  const overlay = (
    <div
      className={`em-overlay${centered ? " em-overlay--centered" : ""}`}
      onClick={onClose}
      role="presentation"
    >
      <div
        className="em-sheet"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {!centered ? <div className="em-sheet__grab" /> : null}
        <div className="em-sheet__head" style={headStyle}>
          <div style={{ minWidth: 0 }}>
            <h3 className="em-display" style={{ fontSize: 19, lineHeight: 1.15 }}>
              {title}
            </h3>
            {subtitle ? (
              <p className="em-muted" style={{ fontSize: 12.5, marginTop: 3 }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {headRight}
            <button type="button" className="em-sheet__close" onClick={onClose} aria-label="Lukk">
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
        <div className="em-sheet__body">{children}</div>
      </div>
    </div>
  );
  // Portaler overlayet til <body> så modalen alltid ligger øverst i stacking-rekkefølgen,
  // uavhengig av hvor den monteres. Uten dette fanges overlayet i forelderens stacking-kontekst
  // (f.eks. den sticky filter-railen), og positionerte/transformerte kort-elementer – stjernene
  // (position: relative) eller et kort som løftes med transform på hover – kan male seg foran
  // modalen. <body> finnes kun i nettleseren; SSR har ingen, men forelderen rendrer uansett Sheet
  // kun klient-side (når den er åpnet), så vi faller trygt tilbake til inline-rendring der.
  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}
