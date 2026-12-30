import type { ReactNode } from "react";
import type { SourceType } from "@etisk-mat/domain";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { Illustration } from "./Illustration";
import type { IllustrationName } from "./Illustration";
import { confInfo } from "./score-logic";

/* Etisk Mat — designprimitiver (tro port av design/app/components.jsx til TSX). */

type ChipKind = "neutral" | "data" | "accent" | "good" | "warn" | "danger" | "missing";

export function Chip({
  kind = "neutral",
  icon,
  children,
}: {
  kind?: ChipKind;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={`em-chip em-chip--${kind}`}>
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}

/** Hvor godt grunnlaget for en skår er: tre små stolper og ordet for det. */
export function ConfidenceMeter({ confidence }: { confidence: number | null | undefined }) {
  const { level, label } = confInfo(confidence);
  return (
    <span className="em-conf">
      <span className="em-conf__bars" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <i key={step} className={level >= step ? "on" : ""} />
        ))}
      </span>
      <span>{label}</span>
    </span>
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
  sources = [],
  referenceSource,
  coverage,
}: {
  rows: NutritionRow[] | null;
  /** Kildene for de absolutte næringstallene (f.eks. Matvaretabellen). */
  sources?: readonly SourceLike[];
  /**
   * Kilde for «%»-kolonnen (referanseverdiene for anbefalt daglig inntak, f.eks. Helsedirektoratet).
   * Vises ved siden av `sources` nederst, men kun når minst én rad faktisk har en prosent.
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
      {sources.length > 0 || showReferenceSource ? (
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
          {sources.map((source) => (
            <SourceTag key={source.id} source={source} />
          ))}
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
 * Liten kildemerkelapp (ikon + navn). Når kilden har en id, blir merket en lenke til kildekortet
 * på «Kilder»-siden (#id), så brukeren kan lese mer om kilden og hvordan vi bruker den.
 */
export function SourceTag({ source }: { source: SourceLike }) {
  const approved = source.approvalStatus !== "candidate" && source.approvalStatus !== "rejected";
  const body = (
    <>
      <Icon name={approved ? "sources" : "info"} size={12} />
      {source.title}
    </>
  );
  if (source.id) {
    return (
      <a
        className="em-chip em-chip--data em-srctag"
        href={`/kilder#${source.id}`}
        style={{ height: 22 }}
      >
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
        borderRadius: "var(--em-r)",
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
  illustration,
  beside = false,
  title,
  text,
  action,
  heading: Heading = "h3",
}: {
  icon?: IconName;
  /** Tegningen som står i stedet for ikonet, med høyden i piksler. */
  illustration?: { name: IllustrationName; height: number };
  /** Liten tegning til venstre for teksten, for beskjeder som hører til innholdet over. */
  beside?: boolean;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  /** `h1` når meldingen er hele siden. */
  heading?: "h1" | "h2" | "h3";
}) {
  const className = [
    "em-empty",
    illustration && "em-empty--illustrated",
    beside && "em-empty--beside",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className}>
      {illustration ? (
        <Illustration {...illustration} />
      ) : (
        <span className="em-empty__icon">
          <Icon name={icon} size={24} />
        </span>
      )}
      <div className="em-empty__copy">
        <Heading className="em-display em-empty__title">{title}</Heading>
        {text ? <p className="em-muted em-empty__text">{text}</p> : null}
        {action}
      </div>
    </div>
  );
}

/* `Sheet` (modal/bunn-sheet) bor i sin egen klient-modul `./Sheet`, fordi den bruker
   `createPortal` (klient-only). Den re-eksporteres fra barrelen i `index.ts`. */
