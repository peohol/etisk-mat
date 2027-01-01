import type { ReactNode } from "react";
import { estimatedPriceText, priceEstimateLabel, uncorrectedPriceText } from "@/lib/format-price";
import { shoppingWeightText } from "@/lib/format-quantity";
import {
  boughtAmount,
  shoppingAmount,
  type ShoppingItem,
  type ShoppingListView,
} from "@/lib/shopping-list/aggregate";
import { formatDay } from "@/lib/meal-calendar/dates";
import { Notes } from "@/components/Notes";

/* Radene på en handleliste. Felles for lista fra kalenderen og rettene uten dag. */

/** Prisen på en rad: «ca. X–Y kr», eller null når den er ukjent. */
function itemPrice(item: ShoppingItem): string | null {
  if (item.priceCentralNok === undefined) return null;
  return priceEstimateLabel({
    pricePerServingNok: item.priceCentralNok,
    priceRangeLowNok: item.priceLowNok,
    priceRangeHighNok: item.priceHighNok,
  });
}

/** Mengden, og hva som mangler når noe er krysset av fra før. */
function itemAmount(item: ShoppingItem, checked: boolean): string {
  const amount = shoppingAmount(item) ?? "etter behov";
  if (checked || item.boughtGrams === undefined || item.grams === undefined) return amount;
  // Hele pakninger trekkes ikke fra hverandre, for den som er kjøpt, kan ha noe til overs. Oppgir ikke alle rettene
  // en mengde, vet vi heller ikke hvor mye som mangler.
  return item.purchase || item.gramsIncomplete
    ? `${amount}, ${boughtAmount(item)} er handlet`
    : `mangler ${shoppingWeightText(item.grams - item.boughtGrams)} g av ${amount}`;
}

/** Hva en åpnet pakke gjør med innkjøpet, som en egen linje. */
function openPackNote({ openPack }: ShoppingItem): string | null {
  if (openPack?.restFrom)
    return `Rest fra ${formatDay(openPack.restFrom)}${openPack.checkDate ? ". Sjekk datoen" : ""}`;
  return openPack && openPack.extra > 0
    ? `${openPack.extra === 1 ? "Én" : openPack.extra} ekstra, for resten holder ikke til neste rett`
    : null;
}

export function CheckRow({
  checked,
  onToggle,
  children,
  aside,
}: {
  checked: boolean;
  onToggle: () => void;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <li>
      <label className="em-checkrow em-checkrow--line">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className="emd-shoprow__name">{children}</span>
        {aside}
      </label>
    </li>
  );
}

export function ShoppingGroups({
  list,
  isChecked,
  onToggle,
}: {
  list: ShoppingListView;
  isChecked: (item: ShoppingItem) => boolean;
  onToggle: (item: ShoppingItem) => void;
}) {
  return list.groups.map((group) => (
    <div key={group.category}>
      <div className="em-eyebrow em-eyebrow--list">{group.label}</div>
      <ul className="emd-shoplist">
        {group.items.map((item) => (
          <CheckRow
            key={item.ingredientId}
            checked={isChecked(item)}
            onToggle={() => onToggle(item)}
            aside={
              <span className="em-faint em-mono emd-shoprow__price">{itemPrice(item) ?? "–"}</span>
            }
          >
            {item.name}
            <small className="em-faint">{itemAmount(item, isChecked(item))}</small>
            {openPackNote(item) ? <small className="em-faint">{openPackNote(item)}</small> : null}
          </CheckRow>
        ))}
      </ul>
    </div>
  ));
}

/** «Å handle (3/12 handlet)» og summen. */
export function ShoppingSummary({
  list,
  checkedCount,
  heading: Heading = "h3",
}: {
  list: ShoppingListView;
  checkedCount: number;
  heading?: "h2" | "h3";
}) {
  return (
    <div className="emd-shopsum">
      <Heading className="em-listtitle">
        Å handle ({checkedCount}/{list.itemCount} handlet)
      </Heading>
      {list.totalCentralNok > 0 ? (
        <span>
          Anslått sum:{" "}
          <strong>
            {priceEstimateLabel({
              pricePerServingNok: list.totalCentralNok,
              priceRangeLowNok: list.hasBand ? list.totalLowNok : undefined,
              priceRangeHighNok: list.hasBand ? list.totalHighNok : undefined,
            })}
          </strong>
          {list.hasUnpricedItems ? <span className="em-faint"> +</span> : null}
        </span>
      ) : null}
    </div>
  );
}

export function ShoppingNotes({
  list,
  amounts,
}: {
  list: ShoppingListView;
  /** Hva mengdene gjelder. */
  amounts: string;
}) {
  return (
    <Notes
      label={list.hasUnpricedItems ? "Minstemål: om mengdene og prisen" : "Om mengdene og prisen"}
    >
      <p className="em-faint">
        {amounts} Prisene er de samme som på oppskriftssidene, men her for det du kjøper. Grovt
        anslag; varierer med butikk, merke og sesong.
        {list.hasUnpricedItems
          ? " Noen ingredienser mangler pris eller mengde og er ikke med i summen (markert med +)."
          : ""}
        {list.uncorrectedPriceItems.length > 0
          ? ` ${uncorrectedPriceText(list.uncorrectedPriceItems)}`
          : ""}
        {list.estimatedPriceItems.length > 0
          ? ` ${estimatedPriceText(list.estimatedPriceItems)}`
          : ""}
      </p>
    </Notes>
  );
}
