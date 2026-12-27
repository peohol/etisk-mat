import { WorkshopHeader } from "./WorkshopHeader";
import { Workshop } from "./Workshop";

export default function WorkshopPage() {
  return (
    <>
      <WorkshopHeader
        current="/ikonverksted"
        lede="Alle ikonene i appen, tegnet i Naturhåndbok. Bytt til «I dag» for å se forskjellen. Oppskrifter, bilder, skårer og resten av designet er det samme hele tiden."
      />
      <Workshop />
    </>
  );
}
