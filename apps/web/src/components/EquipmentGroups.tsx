import type { ReactNode } from "react";
import type { EquipmentGroup, EquipmentItem } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";

/**
 * Utstyr gruppert i kategorier, med ikon og overskrift (#613). Felles for oppskriftssiden og
 * matlagingsmodusen, så kategorier, ikoner og rekkefølge alltid er like; bare innholdet under hver
 * overskrift er ulikt (ren tekst eller avkryssing).
 */
export function EquipmentGroups({
  groups,
  heading: Heading = "h3",
  children,
}: {
  groups: readonly EquipmentGroup[];
  heading?: "h2" | "h3";
  children: (items: EquipmentItem[]) => ReactNode;
}) {
  return (
    <ul className="em-equip">
      {groups.map(({ category, items }) => (
        <li className="em-equip__group" key={category.id}>
          <Icon name={category.icon} size={22} className="em-equip__icon" />
          <Heading className="em-equip__title">{category.label}</Heading>
          <div className="em-equip__items">{children(items)}</div>
        </li>
      ))}
    </ul>
  );
}
