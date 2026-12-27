import { WorkshopHeader } from "./WorkshopHeader";
import { Workshop } from "./Workshop";
import { isIconSetId } from "./sets";

export default async function WorkshopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { vis, mot } = await searchParams;
  return (
    <>
      <WorkshopHeader
        current="/ikonverksted"
        lede="Bytt ikonsett og se hvordan appen endrer seg. Oppskrifter, bilder, skårer og resten av designet er det samme hele tiden."
      />
      <Workshop
        initialSet={isIconSetId(vis) ? vis : "a"}
        initialCompare={isIconSetId(mot) ? mot : null}
      />
    </>
  );
}
