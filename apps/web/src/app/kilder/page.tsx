import Link from "next/link";
import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { assessedSources } from "@etisk-mat/sources";

export const metadata: Metadata = {
  title: "Kilder – Etisk mat",
};

/* «Kilder»: ett kort per kilde vi faktisk bruker, i klartekst – hva slags kilde det er, og hva vi
   bruker den til. Hvert kort har en lenke til kilden og en egen id (#src-…), slik at kildemerkene
   ellers i appen kan lenke rett hit. Vi viser kun godkjente kilder (ikke kandidater) og merker dem
   bevisst ikke med «Godkjent» – poenget er å forklare bruken, ikke vise en intern status. */

/** Klartekst-beskrivelse per kilde: hva det er, og hvordan vi bruker den. */
const SOURCE_DESCRIPTIONS_NB: Record<string, string> = {
  "src-etisk-mat-egne-oppskrifter":
    "Oppskrifter vi har laget selv. Vi eier dem fullt ut og kan dele dem fritt.",
  "src-wikibooks-cookbook":
    "En åpen, gratis kokebok på nett som hvem som helst kan bidra til – fra de samme folkene som lager Wikipedia. Vi henter oppskrifter herfra og oversetter og rydder dem til norsk.",
  "src-matvaretabellen":
    "Den offisielle norske tabellen over hva som er i maten vår – kalorier, protein, fett, salt og så videre. Laget av norske myndigheter. Dette er hovedkilden vår for næringsinnhold.",
  "src-helsedir-referanseverdier":
    "Helsedirektoratets offisielle referanseverdier for hvor mye energi og næringsstoffer en voksen trenger per dag. Vi bruker dem til å vise hvor stor andel av anbefalt daglig inntak en porsjon eller 100 g dekker, ved siden av de faktiske tallene.",
  "src-fineli":
    "Finlands offisielle tabell over næringsinnhold i mat. Vi bruker den som reserve når Matvaretabellen ikke har tall for en råvare.",
  "src-usda-fooddata-central":
    "Den offisielle amerikanske tabellen over næringsinnhold i mat. Vi bruker den bare når de andre kildene mangler tall, for eksempel for vekten av en liten løk. Ingredienssiden sier fra når tallene kommer herfra.",
  "src-helsedir-kostrad":
    "Helsedirektoratets offisielle kostråd – myndighetenes anbefalinger om hva som er sunt å spise. Vi bruker dem til å bestemme hvordan vi vurderer helse, ikke som tallkilde.",
  "src-nnr-2023":
    "De felles nordiske kostrådene, basert på store gjennomganger av forskning. Vi bruker dem som faglig grunnlag for hvordan vi vurderer helse.",
  "src-gbd-ihme":
    "En stor internasjonal helsestudie som måler hvordan ulik mat henger sammen med sykdom. Vi bruker den som faglig grunnlag for helsevurderingen.",
  "src-poore-nemecek-2018":
    "En stor forskningsstudie som samlet miljøtall fra rundt 38 000 gårder over hele verden. Dette er hovedkilden vår for miljøtall som klimagassutslipp og arealbruk.",
  "src-agribalyse":
    "En åpen fransk database med miljøtall for tusenvis av matvarer. Vi bruker den til miljøtall der vi mangler andre kilder.",
  "src-deduce-deforestation":
    "Et åpent forskningsdatasett som kobler varer som soya, kaffe, kakao og storfe til avskoging der de produseres. Vi bruker det til å varsle om risiko for avskoging.",
  "src-klima-kostrad":
    "Råd fra norske helse- og miljømyndigheter om hvilke matvalg som er bra for klima og miljø. Vi bruker dem som faglig grunnlag for miljøvurderingen.",
  "src-veterinaerinstituttet-fiskehelse":
    "Veterinærinstituttets årlige rapport om hvordan oppdrettsfisk i Norge har det. Vi bruker den når vi vurderer dyrevelferd for oppdrettsfisk.",
  "src-animalia-kjottets-tilstand":
    "En årlig rapport om norsk husdyrhold (storfe, gris, fjørfe og egg). Den er laget av kjøtt- og eggbransjen selv, så vi bruker den med et kritisk blikk – som ett av grunnlagene for dyrevelferd for landdyr.",
  "src-mattilsynet-opendata":
    "Mattilsynets åpne data og regelverk om dyrevelferd. Vi bruker det som grunnlag for å vurdere dyrevelferd for landdyr, sammen med rapporten fra Animalia.",
  "src-meld-st-8-dyrevelferd":
    "Regjeringens gjennomgang av hvordan dyr har det i Norge. Vi bruker den når vi vurderer dyrevelferd for villfanget fisk.",
  "src-havforskningsinstituttet-dyrevelferd":
    "Havforskningsinstituttets innspill til stortingsmeldingen om dyrevelferd. Vi bruker det til å vurdere hva fangsten gjør med fisken.",
  "src-ssb":
    "Statistisk sentralbyrå – Norges offisielle statistikkbyrå. Når vi ikke har en fersk butikkpris, justerer vi den siste prisen med tall derfra om hvordan matprisene har utviklet seg. Slike priser er merket «anslått».",
  "src-kassalapp":
    "En norsk tjeneste som samler priser fra dagligvarebutikker. Vi bruker den til å anslå hva ingrediensene koster.",
  "src-fao-infoods-density":
    "En internasjonal tabell fra FN-organisasjonen FAO over hvor mye ulike matvarer veier i forhold til volum. Vi bruker den til å regne om mellom mål som desiliter og spiseskjeer og vekt i gram.",
};

/** Gruppene kildene sorteres i, i lesrekkefølge, med en klartekst-overskrift og kort forklaring. */
const GROUPS: { dimension: string; title: string; blurb: string }[] = [
  { dimension: "recipe", title: "Oppskrifter", blurb: "Her henter vi selve oppskriftene." },
  {
    dimension: "nutrition",
    title: "Næringsinnhold",
    blurb: "Her henter vi tall for hva som er i maten – kalorier, protein, fett og så videre.",
  },
  {
    dimension: "scoring_methodology",
    title: "Faglig grunnlag for helsevurderingen",
    blurb: "Disse bruker vi til å bestemme hvordan vi vurderer hvor sunn maten er.",
  },
  {
    dimension: "environment",
    title: "Miljø",
    blurb: "Her henter vi tall for hvordan maten påvirker miljøet.",
  },
  {
    dimension: "animal_welfare",
    title: "Dyrevelferd",
    blurb: "Disse bruker vi når vi vurderer hvordan dyra har hatt det.",
  },
  { dimension: "price", title: "Pris", blurb: "Her henter vi tall for hva maten koster." },
  {
    dimension: "density",
    title: "Omregning mellom mål og vekt",
    blurb:
      "Denne bruker vi til å regne om mellom mål (som desiliter og spiseskjeer) og vekt i gram.",
  },
  {
    dimension: "shelf_life",
    title: "Holdbarhet",
    blurb: "Her henter vi råd om hvor lenge maten holder seg.",
  },
];

const GROUP_ORDER = GROUPS.map((group) => group.dimension);

export default function KilderPage() {
  // Kun kilder vi faktisk bruker: godkjente og ikke test-fixtures.
  const approved = assessedSources
    .filter(
      ({ record, assessment }) => record.approvalStatus === "approved" && !assessment.testOnly,
    )
    .map(({ record }) => record);

  // Plasser hver kilde i den første gruppen den hører til (etter rekkefølgen over).
  const primaryGroup = (dimensions: string[]): string =>
    GROUP_ORDER.find((group) => dimensions.includes(group)) ?? "recipe";

  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <header>
          <h1 className="emd-h1">
            <Icon name="sources" size={26} />
            Kilder
          </h1>
          <p className="em-muted" style={{ fontSize: 16, marginTop: 10 }}>
            Alt vi viser om en oppskrift bygger på kilder vi kan stå for. Her er hver enkelt kilde
            vi bruker, hva slags kilde det er, og hva vi bruker den til. Vil du sjekke selv, kan du
            klikke deg videre til kilden.
          </p>
        </header>

        {GROUPS.map((group) => {
          const sources = approved.filter(
            (record) => primaryGroup(record.allowedForDimensions ?? []) === group.dimension,
          );
          if (sources.length === 0) return null;
          return (
            <section
              key={group.dimension}
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <div>
                <h2 className="em-display" style={{ fontSize: 22 }}>
                  {group.title}
                </h2>
                <p className="em-muted" style={{ fontSize: 14, marginTop: 2 }}>
                  {group.blurb}
                </p>
              </div>
              {sources.map((record) => (
                <article key={record.id} id={record.id} className="em-card em-card--pad em-srccard">
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: "var(--em-r)",
                        flexShrink: 0,
                        background: "var(--em-data-soft)",
                        color: "var(--em-data-ink)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="sources" size={22} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h3 style={{ fontSize: 16, margin: 0 }}>{record.title}</h3>
                      {record.publisher ? (
                        <p className="em-faint" style={{ fontSize: 12.5, margin: "2px 0 0" }}>
                          {record.publisher}
                        </p>
                      ) : null}
                      <p className="em-srccard__desc">
                        {SOURCE_DESCRIPTIONS_NB[record.id] ?? record.notes ?? ""}
                      </p>
                      {record.url ? (
                        <a
                          href={record.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="em-linkbtn"
                          style={{ marginTop: 10 }}
                        >
                          Besøk kilden <Icon name="external" size={13} />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </section>
          );
        })}

        <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
          <Link href="/metode" className="em-linkbtn">
            Slik blir en oppskrift til <Icon name="chevron" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
