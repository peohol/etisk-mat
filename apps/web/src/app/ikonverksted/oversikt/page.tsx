import { WorkshopHeader } from "../WorkshopHeader";
import { FormLanguage } from "./FormLanguage";
import { Gallery } from "./Gallery";

export default function OverviewPage() {
  return (
    <>
      <WorkshopHeader
        current="/ikonverksted/oversikt"
        lede="Alle ikonene appen bruker, i dag og i Naturhåndbok. Bytt størrelse, ta bort fargene eller skjul navnene for å se hva som fortsatt er lett å kjenne igjen."
      />
      <Gallery />
      <FormLanguage />
    </>
  );
}
