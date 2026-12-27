import { cloneElement, isValidElement } from "react";
import type { ComponentProps, FunctionComponent, ReactElement, ReactNode } from "react";
import { CaveatBox, Chip, CompactScores, Icon, ScoreRow } from "@etisk-mat/ui";
import { AllergenInfo } from "@/components/AllergenInfo";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { RecipeCard } from "@/components/RecipeCard";
import { SetIcon } from "./SetIcon";
import { motifFor, type IconSetId } from "./sets";

/* Bytter ikonene i appens egne komponenter uten å endre dem.
 *
 * Komponentene i lista under bruker ingen hooks, så de kan kalles direkte. Da får vi elementtreet de ville
 * tegnet, og kan bytte ut `Icon`. Alt annet er uendret. */
const EXPANDABLE = new Map<unknown, FunctionComponent<never>>([
  [RecipeCard, RecipeCard.type as FunctionComponent<never>],
  [CompactScores, CompactScores as FunctionComponent<never>],
  [ScoreRow, ScoreRow as FunctionComponent<never>],
  [EquipmentGroups, EquipmentGroups as FunctionComponent<never>],
  [Chip, Chip as FunctionComponent<never>],
  [CaveatBox, CaveatBox as FunctionComponent<never>],
  [AllergenInfo, AllergenInfo as FunctionComponent<never>],
]);

export function swapIcons(node: ReactNode, set: IconSetId, mono = false): ReactNode {
  if (set === "today") return node;
  if (Array.isArray(node)) return node.map((child: ReactNode) => swapIcons(child, set, mono));
  if (!isValidElement(node)) return node;

  if (node.type === Icon) {
    const { name, size = 18, style, className } = node.props as ComponentProps<typeof Icon>;
    const motif = motifFor(name);
    if (!motif) return node;
    return <SetIcon key={node.key} {...{ motif, size, style, className, mono }} />;
  }

  const component = EXPANDABLE.get(node.type);
  if (component) {
    // Brikkene på kortet har skårens farge som bakgrunn, så ikonet må være ensfarget der, som i dag.
    const onTile = node.type === CompactScores;
    const rendered = (component as (props: unknown) => ReactNode)(node.props);
    return withKey(swapIcons(rendered, set, mono || onTile), node.key);
  }

  const { children } = node.props as { children?: ReactNode };
  if (children === undefined || typeof children === "function") return node;
  const swapped = Array.isArray(children)
    ? children.map((child: ReactNode) => swapIcons(child, set, mono))
    : [swapIcons(children, set, mono)];
  return cloneElement(node as ReactElement, undefined, ...swapped);
}

function withKey(node: ReactNode, key: string | null): ReactNode {
  return key !== null && isValidElement(node) ? cloneElement(node, { key }) : node;
}
