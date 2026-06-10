import Link from "next/link";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { CaveatBox, Icon, SourceStatusBadge } from "@etisk-mat/ui";

export const metadata: Metadata = {
  title: "Metode og kilder – Etisk Mat",
};

const CONFIDENCE: [string, number, string][] = [
  ["Sterk", 3, "Flere uavhengige høykvalitetskilder med god dekning."],
  ["Moderat", 2, "Flere kilder, eller én sterk kilde med god dekning."],
  ["Lav", 1, "Enkeltkilde av lav eller ukjent kvalitet."],
  ["Svært usikker", 0, "Foreløpig/placeholder. Skal ikke publiseres som reell."],
];

const STATUSES: [string, string][] = [
  ["approved", "Lisens og bruk er vurdert. Kun disse kan gi reelle, publiserbare tall."],
  ["candidate", "Identifisert, men rettigheter er ikke vurdert. Standard for alt nytt."],
  ["restricted", "Kan brukes, men med begrensninger (f.eks. bare som referanse)."],
  ["rejected", "Vurdert og avvist (opphavsrett, kvalitet eller relevans)."],
];

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="em-card em-card--pad emd-section">
      <h2 className="em-display" style={{ fontSize: 21 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <header>
          <span className="em-eyebrow">Åpenhet</span>
          <h1 className="emd-h1" style={{ fontSize: 38, marginTop: 6 }}>
            Metode og kilder
          </h1>
          <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.5, marginTop: 10 }}>
            Hvordan vi henter data, hva som skiller fakta fra skårer, og hvorfor noe er usikkert
            eller mangler.
          </p>
        </header>

        <CaveatBox warn title="Status nå. ">
          Plattformen er i tidlig fase. Skårene du ser er eksempeldata med lav sikkerhet og uten
          vitenskapelig grunnlag.
        </CaveatBox>

        <Card title="Hvordan data hentes">
          <p style={{ fontSize: 15, lineHeight: 1.55 }}>
            Hver opplysning knyttes til en kilde før den kan vises som reell. Oppskrifter
            standardiseres til norsk bokmål og norske enheter (g, ml, ts, ss). Internt regnes alt om
            til gram og milliliter. Ingen oppskrift eller vurdering publiseres uten en dokumentert
            kilde.
          </p>
        </Card>

        <Card title="Fakta vs. skårer">
          <div className="emd-twocol">
            <div style={{ display: "flex", gap: 10 }}>
              <span style={{ color: "var(--em-data)" }}>
                <Icon name="flask" size={22} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Fakta er mengder</div>
                <p className="em-muted" style={{ fontSize: 13, lineHeight: 1.45 }}>
                  Næring, pris og miljømengder (kg CO₂e, liter vann, m² areal) vises som konkrete tall
                  — ikke normalisert.
                </p>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <span style={{ color: "var(--em-accent)" }}>
                <Icon name="spark" size={22} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Skårer er en tolkning</div>
                <p className="em-muted" style={{ fontSize: 13, lineHeight: 1.45 }}>
                  Helse og etikk normaliseres til et nivå (Lav/Middels/God) via en
                  versjonert formel. De er en vurdering, ikke en måling. Smak skårer vi ikke —
                  den overlates til brukervurderinger.
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card title="Hva sikkerhet (confidence) betyr">
          {CONFIDENCE.map(([label, level, desc], index) => (
            <div
              key={label}
              style={{
                display: "flex",
                gap: 12,
                alignItems: "flex-start",
                padding: "8px 0",
                borderBottom: index < 3 ? "1px solid var(--em-line)" : "none",
              }}
            >
              <span className="em-conf__bars" style={{ marginTop: 3, flexShrink: 0 }}>
                <i className={level >= 1 ? "on" : ""} />
                <i className={level >= 2 ? "on" : ""} />
                <i className={level >= 3 ? "on" : ""} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{label}</div>
                <div className="em-muted" style={{ fontSize: 13 }}>
                  {desc}
                </div>
              </div>
            </div>
          ))}
        </Card>

        <Card title="Hva kildestatusene betyr">
          {STATUSES.map(([status, desc]) => (
            <div key={status} style={{ display: "flex", gap: 11, alignItems: "flex-start", padding: "4px 0" }}>
              <SourceStatusBadge status={status} />
              <p className="em-muted" style={{ fontSize: 13, lineHeight: 1.45, flex: 1 }}>
                {desc}
              </p>
            </div>
          ))}
        </Card>

        <Card title="Slik leser du detaljerte forklaringer">
          <p style={{ fontSize: 15, lineHeight: 1.55 }}>
            På hver vurdering finner du «Hvorfor denne vurderingen?». Den har en <b>enkel</b>{" "}
            forklaring (hva som trekker opp og ned, hva som mangler, og hvilke kilder som er brukt) og
            en <b>teknisk</b> visning (formelversjon, datagrunnlag, faktorer, confidence og
            eksempeldata-status).
          </p>
          <Link
            href="/recipes/rod-linsegryte-med-gulrot"
            className="em-btn em-btn--ghost em-btn--sm"
            style={{ alignSelf: "flex-start" }}
          >
            Se et eksempel <Icon name="chevron" size={14} />
          </Link>
        </Card>

        <div style={{ display: "flex", gap: 18, justifyContent: "center", flexWrap: "wrap", paddingTop: 4 }}>
          <Link href="/admin/sources" className="em-linkbtn">
            <Icon name="flask" size={14} /> Kildevurdering (dev)
          </Link>
          <Link href="/admin/matvaretabellen-import" className="em-linkbtn">
            <Icon name="flask" size={14} /> Matvaretabellen-testimport (dev)
          </Link>
          <Link href="/about" className="em-linkbtn">
            Om prosjektet <Icon name="chevron" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
