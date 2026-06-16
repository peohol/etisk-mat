import Link from "next/link";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { SCORE_DIMENSION_LABELS_NB } from "@etisk-mat/domain";
import type { ScoreDimension } from "@etisk-mat/domain";
import {
  CaveatBox,
  DIMENSION_EXPLAINERS,
  Icon,
  SOURCE_DIMENSION_LABELS_NB,
  SourceStatusBadge,
} from "@etisk-mat/ui";
import { assessedSources } from "@etisk-mat/sources";

export const metadata: Metadata = {
  title: "Metode og kilder – Etisk mat",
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

/** Dimensjonene i rekkefølgen de presenteres, med hvilke kildedimensjoner som hører til. */
const METHOD_DIMENSIONS: { dimension: ScoreDimension; sourceDimensions: string[] }[] = [
  { dimension: "health", sourceDimensions: ["nutrition", "scoring_methodology"] },
  { dimension: "environment", sourceDimensions: ["environment"] },
  { dimension: "welfare", sourceDimensions: ["animal_welfare"] },
  { dimension: "ethics", sourceDimensions: [] },
  { dimension: "price", sourceDimensions: ["price"] },
  { dimension: "availability", sourceDimensions: [] },
];

/**
 * Kort beskrivelse av hver kilde i klartekst – hva slags kilde det er og hva vi bruker den til.
 * Kuratert visningstekst (ikke domenedata); faller tilbake til kildens notater om en id mangler.
 */
const SOURCE_DESCRIPTIONS_NB: Record<string, string> = {
  "src-matvaretabellen":
    "Den offisielle norske oversikten over næringsinnhold i matvarer, utgitt av norske myndigheter. Vår hovedkilde for næringstall.",
  "src-helsedir-kostrad":
    "Nasjonale råd om kosthold fra Helsedirektoratet. Brukes som faglig grunnlag for hvordan vi vurderer helse – ikke som tallkilde.",
  "src-nnr-2023":
    "De felles nordiske ernæringsanbefalingene, med store vitenskapelige kunnskapsoppsummeringer per matgruppe. Faglig grunnlag for helsevurderingen.",
  "src-klima-kostrad":
    "Norsk veiledning fra helse- og miljømyndighetene om klima- og miljøvennlige valg innenfor kostrådene.",
  "src-agribalyse":
    "Fransk åpen database med miljøtall (livsløpsanalyser) for tusenvis av matvarer. Brukes til miljøtall der vi mangler andre kilder.",
  "src-ssb":
    "Norsk offisiell statistikk, blant annet om matpriser og prisutvikling. Aktuell for prisanslagene.",
  "src-poore-nemecek-2018":
    "En stor vitenskapelig studie publisert i tidsskriftet Science, som samler miljøtall for matproduksjon fra rundt 38 000 gårder verden over. Hovedkilde for miljøvurderingen.",
  "src-veterinaerinstituttet-fiskehelse":
    "Veterinærinstituttets årlige rapport om helse og velferd hos oppdrettsfisk i Norge. Brukes i dyrevelferdsvurderingen av fisk.",
  "src-animalia-kjottets-tilstand":
    "Kjøtt- og eggbransjens årlige statusrapport om norsk husdyrhold (storfe, gris, fjørfe og egg). Brukes i dyrevelferdsvurderingen av landdyr – med faglig skjønn, siden den er utgitt av næringen selv.",
  "src-mattilsynet-opendata":
    "Mattilsynets åpne datasett og API-er, samt regelverk og veiledning om dyrevelferd. Grunnlag for dyrevelferdsvurderingen av landdyr, sammen med Animalia.",
  "src-deduce-deforestation":
    "Et åpent forskningsdatasett som kobler varer som soya, kaffe, kakao og storfe til avskoging i produksjonslandene. Brukes som varsel om avskogingsrisiko i miljøvurderingen.",
  "src-fineli":
    "Den finske statens åpne næringsdatabase. Nordisk reserve når Matvaretabellen mangler tall.",
  "src-barentswatch-fiskehelse":
    "Åpne norske overvåkingsdata om lakselus, sykdom og rømming i oppdrettsanlegg. Vurderes som fremtidig kilde for fiskevelferd.",
  "src-openfoodfacts":
    "Verdens største åpne, dugnadsbaserte database over matprodukter. Vurderes som kilde for grad av bearbeiding og produktinformasjon.",
  "src-mattilsynet-pesticid":
    "Norsk offentlig overvåking av rester av plantevernmidler i mat. Aktuell for miljøvurderingen.",
  "src-gbd-ihme":
    "En global helsestudie som tallfester sammenhengen mellom kosthold og sykdom (kosteksponering 1990–2021). Faglig grunnlag for helsevurderingsmetoden. Lisensen tillater bare ikke-kommersiell bruk, så den må revurderes hvis prosjektet en dag blir kommersielt.",
  "src-phyfoodcomp":
    "FAO-database om hvor godt kroppen tar opp jern og sink fra ulik mat. Brukes kun som faglig referanse for metoden.",
};

/** Rekkefølge for status i kildelisten (godkjente først). */
const STATUS_ORDER: Record<string, number> = { approved: 0, candidate: 1, restricted: 2, rejected: 3 };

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
  // Reelle kilder (test-fixtures holdes utenfor), godkjente først.
  const realSources = assessedSources
    .filter(({ assessment }) => !assessment.testOnly)
    .sort(
      (a, b) =>
        (STATUS_ORDER[a.record.approvalStatus] ?? 9) - (STATUS_ORDER[b.record.approvalStatus] ?? 9),
    );
  const sourcesByDimension = (sourceDimensions: string[]) =>
    realSources.filter(({ record }) =>
      record.allowedForDimensions?.some((dimension) => sourceDimensions.includes(dimension)),
    );

  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <header>
          <span className="em-eyebrow">Åpenhet</span>
          <h1 className="emd-h1" style={{ fontSize: 38, marginTop: 6 }}>
            Metode og kilder
          </h1>
          <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.5, marginTop: 10 }}>
            Hvordan vi henter data, hvordan hver vurdering regnes ut, hvilke kilder vi bruker – og
            hvorfor noe er usikkert eller mangler.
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

        <Card title="Slik vurderer vi hver dimensjon">
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            Hver vurdering gjelder retten som helhet: hver ingrediens teller etter hvor mye av den
            retten inneholder. Her er hva hver dimensjon betyr, og hvordan den regnes ut.
          </p>
          {METHOD_DIMENSIONS.map(({ dimension, sourceDimensions }, index) => {
            const explainer = DIMENSION_EXPLAINERS[dimension];
            const dimensionSources = sourcesByDimension(sourceDimensions);
            return (
              <div
                key={dimension}
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                  paddingTop: index === 0 ? 0 : 14,
                  borderTop: index === 0 ? "none" : "1px solid var(--em-line)",
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    flexShrink: 0,
                    background: "var(--em-surface-sunken)",
                    color: "var(--em-ink-2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name={dimension} size={17} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                    {SCORE_DIMENSION_LABELS_NB[dimension]}
                    <span className="em-faint" style={{ fontWeight: 500 }}>
                      {" "}
                      – {explainer.what}
                    </span>
                  </div>
                  <p className="em-muted" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>
                    {explainer.how}
                  </p>
                  <p className="em-faint" style={{ fontSize: 12, lineHeight: 1.5, marginTop: 6 }}>
                    {dimension === "ethics"
                      ? "Bygger på helse-, miljø- og dyrevelferdsvurderingene – har ingen egne kilder."
                      : dimensionSources.length > 0
                        ? `Kilder: ${dimensionSources.map(({ record }) => record.title).join(" · ")}`
                        : "Ingen kilder er koblet på ennå – vurderingen vises som «ikke vurdert»."}
                  </p>
                </div>
              </div>
            );
          })}
        </Card>

        <Card title="Kildene vi bruker">
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            Alle kildene vi har vurdert, med en kort forklaring på hva slags kilde det er og hva vi
            bruker den til. Bare kilder med status <b>Godkjent</b> kan gi reelle, publiserbare tall –
            de øvrige er kandidater under vurdering eller rene referanser.
          </p>
          <div>
            {realSources.map(({ record }) => (
              <div className="em-srcrow" key={record.id}>
                <span className="em-srcrow__icon">
                  <Icon name={record.approvalStatus === "approved" ? "sourced" : "book"} size={16} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="em-srcrow__title">{record.title}</span>
                    <SourceStatusBadge status={record.approvalStatus} />
                  </div>
                  <div className="em-srcrow__meta">
                    {[
                      record.publisher,
                      record.allowedForDimensions && record.allowedForDimensions.length > 0
                        ? `for ${record.allowedForDimensions
                            .map((dimension) => SOURCE_DIMENSION_LABELS_NB[dimension] ?? dimension)
                            .join(", ")}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <p style={{ fontSize: 13, lineHeight: 1.5, marginTop: 4, color: "var(--em-ink-2)" }}>
                    {SOURCE_DESCRIPTIONS_NB[record.id] ?? record.notes}
                  </p>
                </div>
              </div>
            ))}
          </div>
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

        <Card title="Hva «sikkerhet» betyr">
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            Hver vurdering har et eget sikkerhetsnivå som forteller hvor godt belagt den er.
          </p>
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

        <Card title="Slik leser du detaljerte forklaringer">
          <p style={{ fontSize: 15, lineHeight: 1.55 }}>
            På hver vurdering finner du «Hvorfor denne vurderingen?». Den har en <b>enkel</b>{" "}
            forklaring (hva som teller med for retten og ingrediensene, og hva som mangler data) og
            en <b>teknisk</b> visning (hvordan det regnes ut, vekter, sikkerhet og
            eksempeldata-status).
          </p>
          <Link
            href="/oppskrifter/rod-linsegryte-med-gulrot"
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
