import Link from "next/link";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { AnimatedDetails } from "../../components/AnimatedDetails";

export const metadata: Metadata = {
  title: "Metode – Etisk mat",
};

/* «Metode»: en superenkel forklaring av hvordan en oppskrift og tallene rundt den blir til, og hva
   vurderingene betyr. Skrevet for vanlige folk – uten faguttrykk eller teknisk sjargong. Selve
   listen over kildene ligger på «Kilder». */

const STEPS: { title: string; body: string }[] = [
  {
    title: "Vi finner en oppskrift",
    body: "Vi starter med en oppskrift fra et sted vi stoler på – aldri tilfeldige nettsider. Hvor oppskriften kommer fra, kan du alltid se.",
  },
  {
    title: "Vi oversetter og rydder den",
    body: "Vi gjør oppskriften om til norsk, med mål du kjenner igjen (gram, desiliter, teskjeer og spiseskjeer), og skriver tydelige trinn som er lette å følge.",
  },
  {
    title: "Vi finner ut nøyaktig hva som er i retten",
    body: "Vi kobler hver råvare til en fast oppføring i vår egen oversikt over ingredienser. Da vet vi nøyaktig hva det er – også når oppskriften bruker et uvanlig navn på en vare.",
  },
  {
    title: "Vi slår opp fakta om hver råvare",
    body: "For hver råvare henter vi tall fra pålitelige kilder: hva som er i den (næring), hva den koster, og hvordan den påvirker miljøet og dyrene.",
  },
  {
    title: "Vi regner ut vurderingene",
    body: "Ut fra disse tallene regner vi ut hvor sunn, miljøvennlig og etisk retten er. Vi tar hensyn til hvor mye av hver råvare retten inneholder – mye av noe teller mer enn en liten klype.",
  },
  {
    title: "Vi sjekker det før vi viser det",
    body: "Før en oppskrift blir lagt ut, går vi gjennom den. Mangler vi gode nok tall på noe, sier vi tydelig fra i stedet for å gjette.",
  },
];

const DIMENSIONS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "health",
    title: "Helse",
    body: "Vi ser på hva som er i maten – stoffer som er bra for oss (som fiber og protein) og stoffer vi bør få i oss mindre av (som mye salt, sukker og mettet fett) – og veier det sammen.",
  },
  {
    icon: "environment",
    title: "Miljø",
    body: "Vi regner sammen hvor mye hver råvare belaster miljøet, for eksempel klimagassutslipp og hvor mye jord og vann som trengs for å lage den.",
  },
  {
    icon: "welfare",
    title: "Dyrevelferd",
    body: "En helt plantebasert rett får full skår. Animalske ingredienser trekker ned etter hvor stor del av måltidets kalorier de utgjør og hvordan dyra har hatt det – helse, plass, fôr og håndtering. Når vi er usikre, er vi forsiktige og lar tvilen komme dyret til gode.",
  },
  {
    icon: "ethics",
    title: "Etikk",
    body: "En samlet vurdering av helse, miljø og dyrevelferd sett under ett. Er én av delene veldig dårlig, trekker det helheten tydelig ned – du kan ikke veie opp dårlig dyrevelferd med sunn mat.",
  },
];

/* Egne forklaringskort per vurdering, plassert under «Hva vurderingene betyr». Hvert kort forklarer
   prinsippene i vanlig språk – uten tall – og har en utvidbar «Hvordan gjøres vurderingen rent
   teknisk?» nederst med litt mer detalj og noen tall, men fortsatt klart språk for vanlige brukere.
   Den maskinlesbare, drift-sikre kalibrerings-provenansen (tall ↔ kilde) lever fortsatt i
   `@etisk-mat/scoring` (ADR 0101/0109) med egen test; her forklarer vi den med ord. */
type ScoreExplainer = {
  icon: IconName;
  title: string;
  intro: string[];
  technical: string[];
};

const SCORE_EXPLAINERS: ScoreExplainer[] = [
  {
    icon: "health",
    title: "Slik vurderer vi helsen",
    intro: [
      "Helsevurderingen handler om næringsinnholdet i maten. Vi legger sammen det som er bra for oss – som fiber, protein og en rekke vitaminer og mineraler – og trekker fra for det vi bør få i oss mindre av, som mye salt, mettet fett og tilsatt sukker. Vi tar også med hvor energirik maten er.",
      "I tillegg ser vi på hvilken matgruppe råvaren hører til. Mat som de offisielle kostrådene anbefaler mer av – som grønnsaker, belgvekster, fullkorn, fisk og nøtter – løftes opp, mens rødt og bearbeidet kjøtt trekkes ned.",
      "Grensene for hva som er «mye» og «lite» har vi ikke funnet på selv – de følger anerkjente faglige anbefalinger og offentlige merkeordninger. Husk likevel at dette er en hjelp til å sammenligne matvarer, ikke en medisinsk vurdering av kostholdet ditt.",
    ],
    technical: [
      "Modellen er en såkalt næringsprofil og bygger på fire deler: hvor næringsrik maten er (fiber, protein, vitaminer og mineraler), hvor mye den belaster (salt, mettet fett, tilsatt sukker), den generelle balansen mellom karbohydrater, fett og protein, og til slutt hvilken kostråd-matgruppe råvaren hører til. De tre første delene veier mest; matgruppen teller rundt en tidel.",
      "Hver grense er forankret i en etablert standard. «Mye fiber» regnes for eksempel fra omtrent 6 gram per 100 gram – samme grense som brukes i EU. Salt og mettet fett begynner å trekke ned der offentlige merkeordninger setter «rødt» nivå, og energitett mat (mange kalorier per gram) får et lite trekk etter anbefalinger fra kreftforskningen. Saltgrensen per porsjon bygger på Helsedirektoratets råd om høyst rundt fem gram salt om dagen.",
      "Når vi mangler tall for et næringsstoff, senker vi sikkerheten i vurderingen i stedet for å gjette. Modellen er bevisst enkel og kan finjusteres videre – den erstatter ikke en faglig kostholdsvurdering.",
    ],
  },
  {
    icon: "environment",
    title: "Slik vurderer vi miljøet",
    intro: [
      "Miljøvurderingen regner sammen hvor hardt det er for miljøet å produsere hver råvare. Vi ser på flere sider samtidig: utslipp av klimagasser, hvor mye dyrkbar jord og vann som trengs, om produksjonen henger sammen med avskoging eller tap av natur, og forurensning fra gjødsel og sprøytemidler.",
      "Tallene henter vi fra store forskningsstudier som har målt dette på tvers av tusenvis av gårder verden over. En råvare som belaster miljøet på mange av områdene, trekker ned. Mangler vi tall for en råvare, sier vi tydelig fra heller enn å gjette.",
    ],
    technical: [
      "Vurderingen er satt sammen av seks deler: klimagassutslipp veier mest, deretter arealbruk og risiko for avskoging og tap av naturmangfold, og til slutt vannbruk, overgjødsling og forsuring, og belastning fra sprøytemidler. Klima og natur teller altså tyngst.",
      "Finnes det flere anslag for samme råvare – for eksempel fordi den dyrkes på ulike måter – velger vi bevisst det dårligste (mest forsiktige) anslaget og viser spennet. Når anslagene spriker mye, blir vi mindre sikre på vurderingen.",
      "Sikkerheten i vurderingen følger hvor mange av de seks delene vi faktisk har tall for. Noen forhold, som transport og kjøling i Norge, er ikke regnet med ennå fordi vi mangler gode nok tall – det sier vi fra om i stedet for å gjette.",
    ],
  },
  {
    icon: "welfare",
    title: "Slik vurderer vi dyrevelferden",
    intro: [
      "Dyrevelferdsskåren viser i hvilken grad en rett unngår eller begrenser belastning på dyr. En helt plantebasert rett får full skår (100). Animalske ingredienser – kjøtt, fisk, egg, meieri og varer som er laget av dem, og honning – trekker skåren ned etter hvor stor del av måltidets kalorier de utgjør og hvor god velferden i produksjonen har vært. En liten mengde, som en teskje smør, betyr derfor lite; en rett som i hovedsak er kjøtt, betyr mye.",
      "For hvert dyr ser vi på hvordan det faktisk har hatt det: godt og riktig fôr, nok plass og et miljø som passer arten, om det har vært friskt, om det har kunnet leve ut naturlig atferd, og hvordan det er blitt håndtert fram til og under slakt. Når vi mangler sikre opplysninger, er vi forsiktige og lar tvilen komme dyret til gode – særlig for oppdrettsfisk. Mangler vi velferdsdata for en ingrediens i retten, sier vi det under skåren. Betyr ingrediensen lite selv om dyrene skulle ha hatt det svært dårlig, regner vi retten uten den. Ellers låner vi en middels skår fra lignende dyr. Det gjelder også varer der vi ikke vet om innholdet er animalsk. I varer som majones teller bare den delen som kommer fra dyr. Noen varer, som loff, finnes både med og uten melk og egg; da regner vi med varen uten, og sier det.",
    ],
    technical: [
      "For hver enkelt råvare følger velferden en internasjonal modell (Welfare Quality) med fem deler: fôring, miljø og plass, helse, mulighet for naturlig atferd, og håndtering og slakt. God helse veier tyngst. Finnes det flere måter å produsere samme råvare på, viser vi den dårligste. For oppdrettsfisk er vi ekstra strenge: mangler vi data, antar vi lav velferd framfor å gi en grei skår uten dekning.",
      "På rett-nivå vekter vi hver animalsk ingrediens etter kaloribidraget og setter det sammen med et såkalt potensmiddel: lave velferdsskårer straffes hardere enn i et vanlig snitt, men mildere enn et rent produkt. Slik teller en stor kjøttmengde tungt og en liten smørklatt lite. Antall ingredienslinjer straffes ikke i seg selv – bare hvor mye animalsk mat og hvor lav velferd retten faktisk har.",
      "Faller én av delene under et kritisk nivå, settes et eget varsel som følger med videre inn i etikkvurderingen, slik at et alvorlig velferdsproblem ikke kan gjemmes bak gode tall på andre områder. Mangler en ingrediens velferdsdata, regner vi først som om den hadde lavest mulig velferd. Faller både dyrevelferd og etikk mindre enn 5 prosent, holder vi den utenfor. Ellers bruker vi medianen av dyrene vi har data for: høns, kyr, sau og geit for egg, melk og honning, og kjøttdyrene for resten. En lånt skår merkes som foreløpig. Vet vi ikke hvor mye det er av ingrediensen eller hvor mange kalorier den har, viser vi «ikke vurdert».",
    ],
  },
  {
    icon: "ethics",
    title: "Slik vurderer vi etikken",
    intro: [
      "Etikkvurderingen prøver å se helheten: helse, miljø og dyrevelferd under ett. Men den er ikke et vanlig gjennomsnitt. Vi regner på en måte som gjør at en god side ikke kan veie opp for en dårlig – du kan ikke spise deg fri fra dårlig dyrevelferd ved at maten er sunn, eller fra stor miljøbelastning ved at den er næringsrik.",
      "Er én av delene veldig dårlig, trekker det helheten tydelig ned, og ved alvorlige funn settes det i tillegg et tak på hvor god totalvurderingen kan bli. Alle retter vurderes med samme formel – også helt plantebaserte. De får full dyrevelferd (100), så helheten deres avhenger i praksis av helse og miljø.",
    ],
    technical: [
      "Vi bruker et såkalt geometrisk middel av de tre vurderingene – helse, miljø og dyrevelferd – med samme vekting for alle retter (helse teller rundt 30 %, miljø og dyrevelferd rundt 35 % hver). Forskjellen fra et vanlig snitt er at lave verdier straffes hardere – én svak side drar helheten mer ned enn en sterk side klarer å løfte den.",
      "I tillegg har vi noen tak: er dyrevelferden svært dårlig, kan ikke etikkvurderingen bli høyere enn omtrent en firedel av skalaen, og er miljøbelastningen svært høy, settes et lignende tak. Et kritisk velferdsvarsel gir dessuten et eget «veto» som markerer at noe må vurderes nærmere før retten kan publiseres.",
      "Pris og smak holdes bevisst utenfor etikkvurderingen – det er egne ting. Og er vi usikre på en av delene, blir vi tilsvarende usikre på helheten. Mangler dyrevelferdsvurderingen for en animalsk rett, beregner vi ingen samlet etikkskår – vi viser «ikke vurdert» framfor en skår som mangler en av delene.",
    ],
  },
];

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="em-card em-card--pad emd-section">
      <h2 className="em-display" style={{ fontSize: 22 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ScoreExplainerCard({ explainer }: { explainer: ScoreExplainer }) {
  return (
    <section className="em-card em-card--pad emd-section">
      <h2
        className="em-display"
        style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 10 }}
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
          <Icon name={explainer.icon} size={17} />
        </span>
        {explainer.title}
      </h2>
      {explainer.intro.map((paragraph, index) => (
        <p key={index} className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
          {paragraph}
        </p>
      ))}
      <AnimatedDetails
        style={{ marginTop: 2 }}
        summaryStyle={{ fontSize: 14, fontWeight: 600, cursor: "pointer", userSelect: "none" }}
        summary="Hvordan gjøres vurderingen rent teknisk?"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {explainer.technical.map((paragraph, index) => (
            <p
              key={index}
              className="em-muted"
              style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}
            >
              {paragraph}
            </p>
          ))}
        </div>
      </AnimatedDetails>
    </section>
  );
}

export default function MetodePage() {
  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <header>
          <h1 className="emd-h1">
            <Icon name="monitor" size={26} />
            Slik blir en oppskrift til
          </h1>
          <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.55, marginTop: 10 }}>
            Vi vil at du skal kunne stole på det du ser. Her forklarer vi enkelt hvordan en
            oppskrift – og tallene rundt den – blir til hos oss, og hva vurderingene egentlig betyr.
          </p>
        </header>

        <Card title="Veien fra oppskrift til ferdig side">
          <p className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            En oppskrift går gjennom noen enkle steg før den havner på siden du leser:
          </p>
          <ol
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            {STEPS.map((step, index) => (
              <li key={index} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    flexShrink: 0,
                    background: "var(--em-accent-soft)",
                    color: "var(--em-accent-ink)",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {index + 1}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{step.title}</div>
                  <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 3 }}>
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p style={{ fontSize: 14.5, lineHeight: 1.55, marginTop: 4 }}>
            Hele veien tar vi vare på hvor hvert tall kommer fra, så du alltid kan klikke deg videre
            til kilden og se det selv.
          </p>
        </Card>

        <Card title="Hva vurderingene betyr">
          <p className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            For hver rett gir vi noen vurderinger. Hver av dem gjelder hele retten, og hver råvare
            teller etter hvor mye av den retten inneholder.
          </p>
          {DIMENSIONS.map((dimension) => (
            <div
              key={dimension.title}
              style={{ display: "flex", gap: 12, alignItems: "flex-start" }}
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
                <Icon name={dimension.icon} size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{dimension.title}</div>
                <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 3 }}>
                  {dimension.body}
                </p>
              </div>
            </div>
          ))}
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
            Pris, næringsinnhold og miljøtall viser vi i tillegg som konkrete tall (for eksempel
            kroner per porsjon), ikke som en karakter.
          </p>
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
            Under forklarer vi hver vurdering litt nærmere – først med vanlige ord, og så med litt
            mer detalj for deg som vil grave dypere.
          </p>
        </Card>

        {SCORE_EXPLAINERS.map((explainer) => (
          <ScoreExplainerCard key={explainer.title} explainer={explainer} />
        ))}

        <Card title="Når noe er usikkert eller mangler">
          <p style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            Noen ganger har vi ikke gode nok tall til å vurdere alt. Da later vi ikke som. Vi viser
            heller at noe mangler, og en vurdering kan derfor være ufullstendig eller ikke gitt i
            det hele tatt. Etter hvert som vi får inn flere kilder, blir vurderingene sikrere. Vi
            vil heller være ærlige enn å gjette.
          </p>
        </Card>

        <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
          <Link href="/kilder" className="em-linkbtn">
            Se alle kildene vi bruker <Icon name="chevron" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
