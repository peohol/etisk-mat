/**
 * Det som avgjør om en fremgangsmåte er god å lage mat etter. Delt mellom agenten som skriver stegene, og den
 * uavhengige kontrollen, så de aldri måler etter hver sin målestokk. Endres noe her, økes versjonen på begge promptene.
 */

/** Målet med fremgangsmåten. Alt annet i reglene er råd om hvordan man når det. */
export const COOKING_GOAL = [
  "Målet er å minimere den samlede praktiske og mentale belastningen for den som lager maten: arbeid, tidspress, ting å",
  "huske, ting som kan gå galt, uventede oppgaver, rot på benken og oppvask. Oppmerksomhet er en knapp ressurs. Færrest",
  "mulig steg, ord eller boller er ikke et mål i seg selv.",
];

/** Spørsmålene enhver fremgangsmåte skal tåle. */
export const HOME_COOK_QUESTION =
  "Ville en erfaren hjemmekokk som ønsker å lage denne retten så enkelt og effektivt som mulig, faktisk ha fulgt fremgangsmåten slik den er beskrevet?";
export const FIRST_TIME_QUESTION =
  "Har en bruker som aldri har laget denne retten før, fått alle opplysningene som er nødvendige for å lykkes?";

/** Gjennomgangen som avslører det setningene hver for seg ikke viser. */
export const KITCHEN_WALKTHROUGH = [
  "Gå gjennom stegene ett for ett i denne situasjonen: Du står alene på et vanlig hjemmekjøkken med begrenset benkeplass",
  "og én normalstor skjærefjøl. Du har bare lest instruksjonene frem til og med det aktuelle steget. Du kjenner ikke de",
  "kommende stegene. Vurder fortløpende om du har nok plass, tid, utstyr og ferdig klargjorte ingredienser til å",
  "gjennomføre hvert steg rolig og uten uventede avbrytelser. Hold øye med dette:",
  "- Hvor er hver ingrediens nå, og hvordan kommer den i pannen eller gryten? Er skjærefjølen ledig når den trengs?",
  "- Er kniv, dørslag, boller og kokekar ledige når steget trenger dem, eller i bruk til noe annet?",
  "- Er alt et varmt eller tidskritisk steg trenger, gjort klart før det begynner? Dukker det opp noe å kutte, åpne,",
  "  skylle eller måle mens noe annet krever oppmerksomhet?",
  "- Er to ting satt til samme tid uten at den ene passer seg selv? Blir tilbehør og hovedrett ferdige samtidig?",
  "- Gjør noe steg det lista krever (revet, hakket, avrent), og får du vite ting i tide uten å lese fremover?",
  "- Er det beholdere, flyttinger eller steg som ikke gjør noe enklere?",
];
