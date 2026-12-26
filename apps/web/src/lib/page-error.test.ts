import { expect, it } from "vitest";
import { describePageError } from "./page-error";
import { CatalogueUnavailableError } from "./supabase/catalogue-unavailable";

it("skiller mellom databasefeil, utdatert side og andre feil", () => {
  // I produksjon er bare `digest` igjen av feilen fra tjeneren.
  const fromServer = Object.assign(
    new Error("An error occurred in the Server Components render."),
    {
      digest: new CatalogueUnavailableError().digest,
    },
  );
  expect(describePageError(fromServer).title).toBe("Oppskriftene kan ikke hentes nå");
  expect(describePageError(new Error('Server Action "x" was not found')).title).toBe(
    "Siden ble oppdatert",
  );
  expect(describePageError(new Error("x")).title).toBe("Noe gikk galt");
});
