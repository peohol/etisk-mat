import { CATALOGUE_UNAVAILABLE_DIGEST } from "@/lib/supabase/catalogue-unavailable";

/** Teksten feilsidene viser. Felles for hele nettstedet, så samme feil forklares likt overalt. */
export function describePageError(error: Error & { digest?: string }): {
  title: string;
  text: string;
} {
  if (error.digest === CATALOGUE_UNAVAILABLE_DIGEST) {
    return {
      title: "Oppskriftene kan ikke hentes nå",
      text: "Vi får ikke kontakt med databasen. Det går som regel over av seg selv. Prøv igjen om litt.",
    };
  }
  // Nettleseren hadde en eldre versjon åpen da en ny ble publisert. Da hjelper det å laste på nytt.
  if (
    /server action/i.test(error.message) ||
    /was not found on the server/i.test(error.message) ||
    error.name === "UnrecognizedActionError"
  ) {
    return {
      title: "Siden ble oppdatert",
      text: "En nyere versjon av siden er tilgjengelig. Last inn siden på nytt, så kan du fortsette. Det du fylte inn, ble ikke lagret.",
    };
  }
  return {
    title: "Noe gikk galt",
    text: "Vi klarte ikke å vise siden akkurat nå. Prøv å laste den inn på nytt.",
  };
}
