import { describe, expect, it } from "vitest";
import {
  completeEquipmentList,
  EQUIPMENT_CATEGORIES,
  equipmentCategoryOf,
  groupEquipment,
  isSameEquipment,
  unknownEquipmentNames,
} from "./equipmentCategory";

const names = (equipment: string[], containers: string[] = []) =>
  completeEquipmentList(equipment, containers).map((item) => item.name);

describe("equipmentCategoryOf", () => {
  // Navn fra ekte oppskrifter, med kategorien satt for hånd.
  it.each([
    ["Kniver og skjæreutstyr", ["Kniv", "Skjærefjøl", "Potetskreller", "Rivjern", "mandolin"]],
    [
      "Redskaper",
      [
        "Hullsleiv",
        "Spiseskje",
        "Potetpresse eller potetstapper",
        "Dørslag",
        "sil",
        "Gaffel",
        "2 grytekluter",
      ],
    ],
    ["Måleutstyr", ["2 målebegre", "Måleskjeer", "Kjøkkenvekt", "Steketermometer", "eddikbeger"]],
    [
      "Boller, skåler og fat",
      [
        "Eggebolle",
        "Små skåler",
        "hvitløksskålen",
        "Bolle til brunet middagsdeig",
        "Tallerken med husholdningspapir",
        "Lite glass",
        "Serveringsfat",
      ],
    ],
    ["Gryter og panner", ["Kjele med lokk", "Liten slippbelagt stekepanne", "Stor gryte"]],
    [
      "Former og stekebrett",
      ["Brødform", "Ildfast form (2 liter)", "Langpanne", "Rist", "Stekebrett"],
    ],
    ["Kjøkkenapparater", ["Stekeovn", "Brødrister", "Stavmikser", "Foodprosessor", "airfryer"]],
    [
      "Annet",
      ["Bakepapir", "lokk eller plastfolie", "klede", "Tannpirker", "bestemors spesialdings", ""],
    ],
  ])("%s", (label, equipment) => {
    for (const name of equipment)
      expect([name, equipmentCategoryOf(name).label]).toEqual([name, label]);
  });

  it("skiller ukjent utstyr fra utstyr som hører til «Annet»", () => {
    expect(unknownEquipmentNames(["Kniv", "Bakepapir", "bestemors spesialdings"])).toEqual([
      "bestemors spesialdings",
    ]);
  });
});

describe("isSameEquipment", () => {
  it("kjenner igjen samme beholder skrevet på to måter, men ikke to ulike", () => {
    expect(isSameEquipment("Liten bolle til løk", "løkbolle")).toBe(true);
    expect(isSameEquipment("Stor blandebolle", "blandebollen")).toBe(true);
    expect(isSameEquipment("Eggebolle", "løkbolle")).toBe(false);
    expect(isSameEquipment("Stor bolle", "Liten bolle")).toBe(false);
    expect(isSameEquipment("Krydderskål", "krydderbolle")).toBe(false);
  });
});

describe("completeEquipmentList", () => {
  it.each([
    ["Liten skål til revet parmesan", "liten skål til revet gulost"],
    ["Bolle til løk og gulrot", "bolle til smør og mel"],
    ["Bolle til løk og gulrot", "bolle til løk og selleri"],
    ["Bolle til hakket løk", "bolle til hakket hvitløk"],
  ])("«%s» dekker ikke «%s»", (listed, container) => {
    expect(isSameEquipment(listed, container)).toBe(false);
    expect(names([listed], [container])).toEqual([listed, container]);
  });

  it("beholder navnene ordrett, med antall, størrelse og kvalifikasjoner", () => {
    const equipment = ["1 stor bolle", "2 små skåler", "Kjele med lokk", "Ildfast form (2 liter)"];
    expect(names(equipment)).toEqual(equipment);
  });

  it("tar med beholdere fra stegene som mangler på lista, men ikke dem som står der", () => {
    expect(names(["Kniv", "Løkbolle"], ["løkbolle", "krydderskål"])).toEqual([
      "Kniv",
      "Løkbolle",
      "krydderskål",
    ]);
  });

  it("gresk salat: to målebegre trengs, og bollene nevnes bare én gang", () => {
    expect(
      names(
        ["Målebeger", "Stor salatbolle", "Liten bolle til løk", "Liten skål til krydder"],
        ["salatbolle", "løkbolle", "oljebeger", "eddikbeger", "krydderskål"],
      ),
    ).toEqual([
      "Målebeger",
      "Stor salatbolle",
      "Liten bolle til løk",
      "Liten skål til krydder",
      "eddikbeger",
    ]);
  });

  it("gulrotsuppe: «2 målebegre» dekker begge begrene og gjentakelsen", () => {
    expect(
      names(["2 målebegre", "Målebeger"], ["målebeger med vann", "målebeger med matfløte"]),
    ).toEqual(["2 målebegre"]);
  });

  it("en bolle stegene alt bruker til noe, dekker ikke en annen beholder", () => {
    expect(names(["Stor bolle"], ["stor bolle", "løkbolle"])).toEqual(["Stor bolle", "løkbolle"]);
  });

  it("slår sammen like navn uten å flytte plassene avkryssingen bruker", () => {
    expect(completeEquipmentList(["Kniv", " kniv", "Visp"], ["eggebolle"])).toEqual([
      { name: "Kniv", position: 0 },
      { name: "Visp", position: 2 },
      { name: "eggebolle", position: 3 },
    ]);
  });
});

describe("groupEquipment", () => {
  it("gir fast rekkefølge, uten tomme kategorier og uten å miste noe", () => {
    const equipment = ["dings", "Blender", "Skreller", "Stekepanne", "Kniv", "Bakepapir"];
    const groups = groupEquipment(completeEquipmentList(equipment));
    expect(groups.map(({ category, items }) => [category.id, items.map((i) => i.name)])).toEqual([
      ["cutting", ["Kniv", "Skreller"]],
      ["pots", ["Stekepanne"]],
      ["appliances", ["Blender"]],
      ["other", ["Bakepapir", "dings"]],
    ]);
  });

  it("er tom uten utstyr", () => {
    expect(groupEquipment([])).toEqual([]);
  });

  it("har unike kategorier med «Annet» til slutt", () => {
    expect(new Set(EQUIPMENT_CATEGORIES.map((c) => c.icon)).size).toBe(EQUIPMENT_CATEGORIES.length);
    expect(EQUIPMENT_CATEGORIES.at(-1)?.label).toBe("Annet");
  });
});
