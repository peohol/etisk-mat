import { EQUIPMENT_VOCABULARY, equipmentHeadPhrase, equipmentTypeOf } from "./equipment";

/**
 * Utstyrskategoriene (ADR 0154, #613): den ENE kilden for visningsnavn, ikon og rekkefølge, felles for
 * oppskriftsvisningen, matlagingsmodusen og redigeringen. Hvilken kategori et utstyr hører til, står i
 * utstyrsregisteret (`EQUIPMENT_VOCABULARY`), aldri på oppskriften. Ikonene tegnes i `packages/ui`.
 */
export const EQUIPMENT_CATEGORIES = [
  { id: "cutting", label: "Kniver og skjæreutstyr", icon: "knife" },
  { id: "tools", label: "Redskaper", icon: "utensils" },
  { id: "measuring", label: "Måleutstyr", icon: "measuringJug" },
  { id: "bowls", label: "Boller, skåler og fat", icon: "bowl" },
  { id: "pots", label: "Gryter og panner", icon: "pot" },
  { id: "bakeware", label: "Former og stekebrett", icon: "bakingTin" },
  { id: "appliances", label: "Kjøkkenapparater", icon: "blender" },
  { id: "other", label: "Annet", icon: "more" },
] as const;

export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number];
export type EquipmentCategoryId = EquipmentCategory["id"];

const OTHER_CATEGORY = EQUIPMENT_CATEGORIES[EQUIPMENT_CATEGORIES.length - 1]!;

/** Kategorien et utstyrsnavn vises under. Ukjent utstyr havner under «Annet». */
export function equipmentCategoryOf(name: string): EquipmentCategory {
  const id = equipmentTypeOf(name)?.entry.category;
  return EQUIPMENT_CATEGORIES.find((category) => category.id === id) ?? OTHER_CATEGORY;
}

/** Utstyrsnavn registeret ikke kjenner. De vises under «Annet» til de er lagt inn. */
export function unknownEquipmentNames(names: readonly string[]): string[] {
  return names.filter((name) => equipmentTypeOf(name) === undefined);
}

export interface EquipmentItem {
  name: string;
  /** Plassen i den uredigerte lista (utstyr, så beholdere): stabil nøkkel for avkryssing. */
  position: number;
}

export interface EquipmentGroup {
  category: EquipmentCategory;
  items: EquipmentItem[];
}

const nameKey = (name: string): string => name.trim().toLowerCase().normalize("NFC");

/** Bindebokstav i sammensatte navn: «hvitløks|skål», «egge|bolle». */
const withoutJoiner = (word: string): string =>
  word.length > 3 ? word.replace(/[se]$/u, "") : word;

/** Hva utstyret skal brukes til: «liten bolle til løk» og «løkbolle» → «løk». */
function purposesOf(name: string): Set<string> {
  const prefix = equipmentTypeOf(name)?.compoundPrefix ?? "";
  const tail = nameKey(name).match(/\s(?:til|med|for)\s(.+)$/u)?.[1] ?? "";
  return new Set([prefix, ...tail.split(/[^\p{L}]+/u)].filter(Boolean).map(withoutJoiner));
}

/** Antallet et navn dekker: «2 målebegre» → 2, «små skåler» → så mange som trengs. */
export function equipmentCount(name: string): number {
  const key = nameKey(name);
  const digits = key.match(/^\d+/u);
  if (digits) return Number(digits[0]);
  const words: Record<string, number> = { to: 2, tre: 3, fire: 4, fem: 5, seks: 6 };
  const first = key.split(/\s/u)[0] ?? "";
  return words[first] ?? (/^(?:små|noen|flere)$/u.test(first) ? Infinity : 1);
}

/**
 * Er de to navnene samme ting? «Liten bolle til løk» og «løkbolle» er det. Hele bruken må være lik, så
 * «skål til revet parmesan» ikke dekker «skål til revet gulost»: tvil gir to linjer, aldri en bolle for lite.
 */
export function isSameEquipment(a: string, b: string): boolean {
  if (nameKey(a) === nameKey(b)) return true;
  const type = equipmentTypeOf(a)?.entry.id;
  if (type === undefined || type !== equipmentTypeOf(b)?.entry.id) return false;
  const purposesA = purposesOf(a);
  const purposesB = purposesOf(b);
  return (
    purposesA.size > 0 &&
    purposesA.size === purposesB.size &&
    [...purposesA].every((purpose) => purposesB.has(purpose))
  );
}

/**
 * Alt utstyret en oppskrift trenger, hver ting én gang: utstyrslista pluss de navngitte beholderne fra
 * stegene (ADR 0145) som ikke alt står der. En beholder regnes som oppført når lista har samme navn,
 * samme bruk («liten bolle til løk» = «løkbolle») eller en ledig av samme type uten oppgitt bruk
 * («2 målebegre» dekker to). Navnene endres aldri, så antall og størrelse følger med.
 */
export function completeEquipmentList(
  equipment: readonly string[],
  containerLabels: readonly string[] = [],
): EquipmentItem[] {
  const listed: EquipmentItem[] = [];
  const seen = new Set<string>();
  equipment.forEach((raw, position) => {
    const name = raw.trim();
    if (name.length === 0 || seen.has(nameKey(name))) return;
    seen.add(nameKey(name));
    listed.push({ name, position });
  });
  const extra = containerLabels.filter((label) => !seen.has(nameKey(label)));

  // «Målebeger» ved siden av «2 målebegre» er samme ting nevnt i et steg.
  const isRepeated = ({ name }: EquipmentItem) => {
    const type = equipmentTypeOf(name);
    if (!type || equipmentHeadPhrase(name) !== nameKey(name) || purposesOf(name).size > 0)
      return false;
    return listed.some(
      (other) =>
        equipmentTypeOf(other.name)?.entry.id === type.entry.id &&
        equipmentCount(other.name) > 1 &&
        purposesOf(other.name).size === 0,
    );
  };
  const items = listed.filter((item) => !isRepeated(item));

  // Ledige uten oppgitt bruk, per type. De som selv er en beholder i stegene, er opptatt.
  const labelKeys = new Set(containerLabels.map(nameKey));
  const free = new Map<string, number>();
  for (const { name } of items) {
    const type = equipmentTypeOf(name)?.entry.id;
    if (type === undefined || purposesOf(name).size > 0 || labelKeys.has(nameKey(name))) continue;
    free.set(type, (free.get(type) ?? 0) + equipmentCount(name));
  }
  extra.forEach((label, index) => {
    if (items.some((item) => isSameEquipment(item.name, label))) return;
    const type = equipmentTypeOf(label)?.entry.id ?? "";
    const left = free.get(type) ?? 0;
    if (left > 0) free.set(type, left - 1);
    else items.push({ name: label.trim(), position: equipment.length + index });
  });
  return items;
}

const vocabularyRank = ({ name }: EquipmentItem): number => {
  const entry = equipmentTypeOf(name)?.entry;
  return entry ? EQUIPMENT_VOCABULARY.indexOf(entry) : EQUIPMENT_VOCABULARY.length;
};

/**
 * Utstyret gruppert i fast kategorirekkefølge, og i registerets rekkefølge innen kategorien, så samme
 * utstyr står likt i alle oppskrifter. Tomme kategorier utelates.
 */
export function groupEquipment(items: readonly EquipmentItem[]): EquipmentGroup[] {
  const ordered = [...items].sort((a, b) => vocabularyRank(a) - vocabularyRank(b));
  return EQUIPMENT_CATEGORIES.map((category) => ({
    category,
    items: ordered.filter((item) => equipmentCategoryOf(item.name) === category),
  })).filter((group) => group.items.length > 0);
}
