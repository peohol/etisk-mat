import { WorkshopHeader } from "../WorkshopHeader";
import { Families } from "./Families";
import { Gallery } from "./Gallery";

export default function OverviewPage() {
  return (
    <>
      <WorkshopHeader
        current="/ikonverksted/oversikt"
        lede="Alle motivene i de tre nye settene, ved siden av dagens ikoner. Bytt størrelse, ta bort fargene eller skjul navnene for å se hva som fortsatt er lett å kjenne igjen."
      />
      <Gallery />
      <Families />
    </>
  );
}
