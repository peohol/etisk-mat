import { describe, expect, it } from "vitest";
import { EvidenceItem } from "@etisk-mat/domain";
import {
  buildPooreNemecekEvidence,
  isEnvironmentNotApplicable,
  isEnvironmentDocumentedHole,
  POORE_NEMECEK_PRODUCT_NAMES,
  pooreNemecekProducts,
  suggestPooreNemecekProduct,
} from "./pooreNemecek";
import {
  ACQUIRED_POORE_NEMECEK_SELECTION,
  pipelineEnvironmentEvidenceByIngredientId,
  pooreNemecekEnvironmentEvidenceByIngredientId,
  POORE_NEMECEK_SELECTION,
  searchAgribalyseProducts,
} from "./index";

describe("Poore & Nemecek-snapshot (uttrukket fra datasett S2)", () => {
  it("har de uttrukne produktkategoriene med fem per-kg-metrikker", () => {
    expect(pooreNemecekProducts.length).toBeGreaterThanOrEqual(40);
    for (const p of pooreNemecekProducts) {
      for (const key of [
        "kgCo2ePerKg",
        "m2LandPerKg",
        "gSo2ePerKg",
        "gPo4ePerKg",
        "lWaterScarcityPerKg",
      ] as const) {
        expect(typeof p[key]).toBe("number");
        expect(p[key]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("reproduserer de verifiserte fasitverdiene (regresjon mot «Results - Retail Weight», Mean)", () => {
    const byName = new Map(pooreNemecekProducts.map((p) => [p.product, p] as const));
    expect(byName.get("Root Vegetables")?.kgCo2ePerKg).toBeCloseTo(0.43, 5);
    expect(byName.get("Other Pulses")?.m2LandPerKg).toBeCloseTo(15.57, 5);
    expect(byName.get("Tofu")?.gSo2ePerKg).toBeCloseTo(6.7, 5);
    expect(byName.get("Fish (farmed)")?.gPo4ePerKg).toBeCloseTo(235.12, 5);
    expect(byName.get("Oatmeal")?.lWaterScarcityPerKg).toBeCloseTo(18786.2, 4);
  });
});

describe("buildPooreNemecekEvidence", () => {
  it("bygger fem gyldige miljøbevis (per_kg, environment, godkjent kilde)", () => {
    const evidence = buildPooreNemecekEvidence({
      ingredientId: "ing-test",
      product: "Root Vegetables",
      label: "Gulrot (Root Vegetables)",
    });
    expect(evidence).toHaveLength(5);
    for (const e of evidence) {
      expect(() => EvidenceItem.parse(e)).not.toThrow();
      expect(e.dimension).toBe("environment");
      expect(e.valueBasis).toBe("per_kg");
      expect(e.subjectId).toBe("ing-test");
      expect(e.source.sourceRecordId).toBe("src-poore-nemecek-2018");
    }
    expect(evidence.map((e) => e.valueUnit).sort()).toEqual(
      ["g_po4e", "g_so2e", "kg_co2e", "l_water_scarcity", "m2_land"].sort(),
    );
    const climate = evidence.find((e) => e.valueUnit === "kg_co2e");
    expect(climate?.value).toBeCloseTo(0.43, 5);
  });

  it("kaster på ukjent P&N-produktkategori", () => {
    expect(() =>
      buildPooreNemecekEvidence({ ingredientId: "x", product: "Finnes Ikke", label: "x" }),
    ).toThrow(/Ukjent P&N-produktkategori/);
  });
});

describe("suggestPooreNemecekProduct", () => {
  it("foreslår kategori fra norske nøkkelord", () => {
    expect(suggestPooreNemecekProduct("Squash")).toBe("Other Vegetables");
    expect(suggestPooreNemecekProduct("Løk")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("Hvitløk")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("Melk")).toBe("Milk");
    expect(suggestPooreNemecekProduct("Olivenolje")).toBe("Olive Oil");
    expect(suggestPooreNemecekProduct("Hvetemel")).toBe("Wheat & Rye (Bread)");
  });

  it("faller tilbake på ingredienskategorien når navnet ikke treffer et nøkkelord", () => {
    expect(suggestPooreNemecekProduct("Ukjentkornvare", "korn")).toBe("Wheat & Rye (Bread)");
    expect(suggestPooreNemecekProduct("Ukjentmeieri", "meieri")).toBe("Milk");
  });

  it("gir undefined uten treff (krever da eksplisitt --product)", () => {
    expect(suggestPooreNemecekProduct("Zxcvbnm")).toBeUndefined();
  });

  it("matcher ASCII-slugnavn (diakritikk-folding, ADR 0086-oppfølging)", () => {
    // Auto-innhentingen mater nå slug-utledede ASCII-navn; folding gjør at de treffer aksentreglene.
    expect(suggestPooreNemecekProduct("lok")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("hvitlok")).toBe("Onions & Leeks");
    // Dokumenterte hull skal fortsatt avvises på den foldede formen (smor → /smør/).
    expect(suggestPooreNemecekProduct("smor", "meieri")).toBeUndefined();
  });

  it("foreslår ALDRI for dokumenterte hull (salt/krydder/urter/meierifett), selv med kategori (ADR 0074)", () => {
    // Regresjon (Codex P2): matcheren skal ikke fabrikkere en kategori for varer ADR 0074 lister
    // som hull – heller eksplisitt --product-review enn et auto-mappet, oppdiktet miljøbevis.
    expect(suggestPooreNemecekProduct("Salt", "annet")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Pepper", "krydder_urter")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Muskatnøtt", "krydder_urter")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Basilikum", "grønnsak")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Smør", "meieri")).toBeUndefined();
  });

  it("matcher norske BØYNINGER (entall/flertall/bestemt form), ikke bare grunnformen (ADR 0091)", () => {
    // Selve bugen som blåste opp en demo-skår: «kikerter» bommet før (\b sperret -er), så
    // belgvekstene (~22 % masse) fikk null miljøbelastning. Nå treffer bøyningene riktig kategori.
    expect(suggestPooreNemecekProduct("kikerter")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("kikert")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("linser")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("bønner")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("bønne")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("belgfrukter")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("belgvekster")).toBe("Other Pulses");
    expect(suggestPooreNemecekProduct("erter")).toBe("Peas");
    expect(suggestPooreNemecekProduct("ert")).toBe("Peas");
    // Flere regelrette bøyninger på tvers av kategorier:
    expect(suggestPooreNemecekProduct("tomater")).toBe("Tomatoes");
    expect(suggestPooreNemecekProduct("poteter")).toBe("Potatoes");
    expect(suggestPooreNemecekProduct("epler")).toBe("Apples");
    // Bestemt form av regelrette ord:
    expect(suggestPooreNemecekProduct("tomaten")).toBe("Tomatoes");
  });

  it("klassifiserer oster som «Cheese» – også de uten «ost»-stamme i navnet (ADR 0159)", () => {
    // Bugen: nøkkelord-matcheren traff bare «ost|parmesan|gulost», så oster uten «ost» i navnet
    // (feta, mozzarella, brie …) bommet og falt tilbake på meieri→«Milk». Da fikk de melkas
    // (for gunstige) miljøavtrykk i stedet for ostens. Lås at de nå ruter til «Cheese».
    for (const cheese of [
      "feta",
      "fetaost",
      "mozzarella",
      "brie",
      "ricotta",
      "halloumi",
      "cheddar",
      "camembert",
      "parmesan",
      "gulost",
      "chevre",
      "chèvre",
      "cottage cheese",
      "geitost",
      "blåmuggost",
      "kremost",
    ]) {
      expect(suggestPooreNemecekProduct(cheese, "meieri")).toBe("Cheese");
    }
    // Bøyninger/flertall skal også treffe.
    expect(suggestPooreNemecekProduct("oster")).toBe("Cheese");
  });

  it("fanger ENHVER «-ost»-sammensetning – også låneost-kompound uten egen stamme (ADR 0159)", () => {
    // Codex P2: låneord-stammene (brie/camembert/…) har et avsluttende `\b`, så «brieost»/«camembertost»
    // traff dem ikke og falt tilbake på meieri→«Milk». Den generelle «-ost»-suffiksregelen fanger dem.
    for (const cheese of [
      "brieost",
      "camembertost",
      "halloumiost",
      "goudaost",
      "gammelost",
      "nøkkelost",
      "mysost",
      "pultost",
    ]) {
      expect(suggestPooreNemecekProduct(cheese, "meieri")).toBe("Cheese");
    }
  });

  it("tomatsorter skrevet i ett ord er tomat, ikke «Other Vegetables»", () => {
    for (const tomato of ["cherrytomat", "Cherrytomater", "plommetomat", "bifftomat"]) {
      expect(suggestPooreNemecekProduct(tomato, "grønnsak"), tomato).toBe("Tomatoes");
    }
    expect(suggestPooreNemecekProduct("aubergine", "grønnsak")).toBe("Other Vegetables");
  });

  it("mel og nudler følger råvaren, ikke kornkategorien (#1112)", () => {
    for (const [name, product] of [
      ["kikertmel", "Other Pulses"],
      ["Linsemel", "Other Pulses"],
      ["ertemel", "Peas"],
      ["havremel", "Oatmeal"],
      ["maismel", "Maize (Meal)"],
      ["rismel", "Rice"],
      ["risnudler", "Rice"],
      ["rugmel", "Wheat & Rye (Bread)"],
      ["hvetemel", "Wheat & Rye (Bread)"],
    ] as const) {
      expect(suggestPooreNemecekProduct(name, "korn"), name).toBe(product);
    }
    // Stivelse, soya, nøtter og kokos har ikke et produkt som svarer til melet.
    for (const name of ["potetmel", "soyamel", "mandelmel", "kokosmel"]) {
      expect(suggestPooreNemecekProduct(name, "korn"), name).toBeUndefined();
    }
  });

  it("ghee er klaret smør og får ikke melkens tall (#1112)", () => {
    expect(suggestPooreNemecekProduct("ghee", "meieri")).toBeUndefined();
    expect(suggestPooreNemecekProduct("ghee", "fett_olje")).toBeUndefined();
  });

  // Produktene agentene valgte da det automatiske forslaget var for grovt (#1112).
  it("vårløk, pepperrot, nepe, hodekål og kokebanan følger planten de er", () => {
    expect(suggestPooreNemecekProduct("nepe", "grønnsak")).toBe("Root Vegetables");
    expect(suggestPooreNemecekProduct("hodekal", "grønnsak")).toBe("Brassicas");
    expect(suggestPooreNemecekProduct("tomatpure", "grønnsak")).toBe("Tomatoes");
    expect(suggestPooreNemecekProduct("varlok", "grønnsak")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("Pepperrot", "grønnsak")).toBe("Root Vegetables");
    expect(suggestPooreNemecekProduct("kokebanan", "frukt")).toBe("Bananas");
  });

  it("«-most»-juice (eplemost/druemost) klassifiseres ALDRI som ost (ADR 0159)", () => {
    // Kritisk vakt mot den generelle «-ost»-regelen: fruktjuice ender også på «ost». «m»-unntaket i
    // CHEESE_OST_SUFFIX sørger for at «-most» aldri blir «Cheese» – det ville gitt juice ostens
    // (helt feil) miljøavtrykk. De faller trygt til undefined (→ review), ikke ost.
    expect(suggestPooreNemecekProduct("eplemost")).not.toBe("Cheese");
    expect(suggestPooreNemecekProduct("druemost")).not.toBe("Cheese");
    expect(suggestPooreNemecekProduct("eplemost", "meieri")).not.toBe("Cheese");
    expect(suggestPooreNemecekProduct("eplemost")).toBeUndefined();
    expect(suggestPooreNemecekProduct("druemost")).toBeUndefined();
  });

  it("holder flytende meieri (melk/fløte/rømme/yoghurt/kefir) på «Milk», ikke «Cheese» (ADR 0159)", () => {
    // Motstykket til ost-fiksen: de flytende meieriproduktene MÅ fortsatt til «Milk» (via melk-
    // nøkkelordet eller meieri-fallbacken) – ellers ville en for vid ost-regel feilklassifisert dem.
    expect(suggestPooreNemecekProduct("melk")).toBe("Milk");
    expect(suggestPooreNemecekProduct("lettmelk", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("helmelk", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("fløte", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("kremfløte", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("rømme", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("yoghurt", "meieri")).toBe("Milk");
    expect(suggestPooreNemecekProduct("kefir", "meieri")).toBe("Milk");
    // Smør er et dokumentert hull (meierifett) – verken «Milk» eller «Cheese».
    expect(suggestPooreNemecekProduct("smør", "meieri")).toBeUndefined();
  });

  it("bevarer spesifikk→generell-ruting (rekkefølge): bøyning sluker ikke en ny ordstamme (ADR 0091)", () => {
    // KRITISK: en for vid suffiks (f.eks. [a-z]*) ville latt «kål» (Brassicas, tidligere i lista)
    // sluke «kålrot» og feilrute den vekk fra Root Vegetables. De avgrensede bøyningssuffiksene
    // hindrer det. Disse må holde uansett bøynings-fiksen:
    expect(suggestPooreNemecekProduct("kålrot")).toBe("Root Vegetables"); // IKKE Brassicas
    expect(suggestPooreNemecekProduct("kål")).toBe("Brassicas");
    expect(suggestPooreNemecekProduct("gulrot")).toBe("Root Vegetables");
    expect(suggestPooreNemecekProduct("sjokolade")).toBe("Dark Chocolate"); // IKKE Milk
    expect(suggestPooreNemecekProduct("kakao")).toBe("Dark Chocolate"); // IKKE Milk
    expect(suggestPooreNemecekProduct("melk")).toBe("Milk");
    expect(suggestPooreNemecekProduct("tomat")).toBe("Tomatoes");
    expect(suggestPooreNemecekProduct("løk")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("hvitløk")).toBe("Onions & Leeks");
  });
});

describe("isEnvironmentNotApplicable (regel a76136bb, ADR 20261214-0rc7)", () => {
  it("er sant for salt, vann og tørket krydder (de godkjente «ikke aktuelt»-merkingene)", () => {
    for (const name of [
      "Salt",
      "Havsalt",
      "Pepper",
      "Vann",
      "Chilipulver",
      "Kajennepepper",
      "Korianderfrø",
      "Laurbærblad",
      "Muskatnøtt",
      "Spisskummen",
      "Vaniljeekstrakt",
      "Italiensk krydder",
      "Pepper, sort, malt",
      "Hvit pepper",
    ]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(true);
    }
  });

  it("er sant for chiliflak og andre tørkede krydder med eget navn (#683)", () => {
    for (const name of ["Chiliflak", "Chiliflakes", "Gurkemeie", "Karri", "Stjerneanis, hel"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(true);
      expect(isEnvironmentDocumentedHole(name), name).toBe(true);
    }
    // Ferske varer med beslektet navn har et klimaavtrykk som skal med.
    for (const name of ["Chili", "Chili, rød, rå", "Chilisaus", "Ingefær", "Sennep", "Fennikel"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(false);
    }
    for (const name of ["Fersk gurkemeie", "Gurkemeie, rå", "Ferske sennepsfrø"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(false);
    }
    // Ferske urter mangler tall i kildene, så de er fortsatt hull.
    for (const name of ["Fersk basilikum", "Ferske laurbærblad", "Fersk timian"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(true);
    }
    // Tørkede grønnsaker har egne AGRIBALYSE-rader («Ail séché, poudre», «Oignon, séché»).
    for (const name of ["Løkpulver", "Hvitløkspulver"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(false);
    }
  });

  it("er sant for tørkede urter, som er en annen vare enn de ferske (#887)", () => {
    for (const name of ["Tørket basilikum", "torket basilikum", "Tørket rosmarin"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(true);
      expect(isEnvironmentDocumentedHole(name), name).toBe(true);
      expect(suggestPooreNemecekProduct(name, "grønnsak"), name).toBeUndefined();
    }
    for (const name of ["Tørket aprikos", "Tørket tomat", "Tørket sopp og basilikum"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
    }
  });

  it("smør og margarin er vanlige hull: AGRIBALYSE har egne rader (#750)", () => {
    for (const name of ["Smør", "smor", "Margarin", "Usaltet smør"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(false);
      // P&N har ingen kategori for smør, så melk skal ikke foreslås.
      expect(suggestPooreNemecekProduct(name, "meieri"), name).toBeUndefined();
    }
    expect(searchAgribalyseProducts("butter salted").map(({ code }) => code)).toContain("16403");
  });

  it("ferske urter er hull (mangler), ikke «ikke aktuelt»", () => {
    for (const name of ["Dill", "Basilikum", "Persille", "Urter"]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
      expect(isEnvironmentDocumentedHole(name), name).toBe(true);
    }
    for (const name of [
      "Vannmelon",
      "Salat",
      "Chilipepper",
      "Gresk yoghurt",
      "Saltet smør",
      "Laks, saltet",
      "Saltstenger",
      "Pepperrot",
      "Peppermynte",
    ]) {
      expect(isEnvironmentNotApplicable(name), name).toBe(false);
    }
  });
});

describe("isEnvironmentDocumentedHole (ADR 0091)", () => {
  it("er sant for dokumenterte hull og deres bøyninger (salt/pepper/krydder/urter/vann)", () => {
    expect(isEnvironmentDocumentedHole("salt")).toBe(true);
    expect(isEnvironmentDocumentedHole("Pepper")).toBe(true);
    expect(isEnvironmentDocumentedHole("krydder")).toBe(true);
    expect(isEnvironmentDocumentedHole("urt")).toBe(true);
    expect(isEnvironmentDocumentedHole("urter")).toBe(true); // bøyning av «urt»
    expect(isEnvironmentDocumentedHole("urten")).toBe(true);
    expect(isEnvironmentDocumentedHole("basilikum")).toBe(true);
    expect(isEnvironmentDocumentedHole("Laurbærblad")).toBe(true); // tørket krydderblad
    expect(isEnvironmentDocumentedHole("laurbaerblad")).toBe(true); // ASCII-slug (folding)
    expect(isEnvironmentDocumentedHole("muskatnøtt")).toBe(true); // stamme «muskat»
    expect(isEnvironmentDocumentedHole("Korianderfrø")).toBe(true); // tørket krydder (falafel)
    expect(isEnvironmentDocumentedHole("korianderfro")).toBe(true); // ASCII-slug
    expect(isEnvironmentDocumentedHole("Spisskummen")).toBe(true);
    // Tørket krydder i pulverform og vaniljeekstrakt (regel a76136bb), men ikke fersk chili.
    expect(isEnvironmentDocumentedHole("Chilipulver")).toBe(true);
    expect(isEnvironmentDocumentedHole("Kajennepepper")).toBe(true);
    expect(isEnvironmentDocumentedHole("Vaniljeekstrakt")).toBe(true);
    expect(isEnvironmentDocumentedHole("Chilipepper")).toBe(false);
    // Fersk koriander er en urt med egen regel (ferske urter → «andre grønnsaker»), ikke frø-hullet.
    expect(isEnvironmentDocumentedHole("Koriander")).toBe(false);
    expect(isEnvironmentDocumentedHole("vann")).toBe(true);
  });

  it("er IKKE et hull for ekte matvarer – bøynings-suffikset er avgrenset (ADR 0091)", () => {
    // Vakt mot at hull-listen sluker mat: belgvekstene MÅ være skaffbare (de får ekte P&N-data),
    // ellers ville fiksen vært meningsløs. Også sammensatte ord med et hull-ord som prefiks/infiks.
    expect(isEnvironmentDocumentedHole("bønner")).toBe(false);
    expect(isEnvironmentDocumentedHole("bønne")).toBe(false);
    expect(isEnvironmentDocumentedHole("kikerter")).toBe(false);
    expect(isEnvironmentDocumentedHole("linser")).toBe(false);
    expect(isEnvironmentDocumentedHole("salat")).toBe(false); // ikke «salt»
    expect(isEnvironmentDocumentedHole("peppermynte")).toBe(false);
    expect(isEnvironmentDocumentedHole("vannmelon")).toBe(false);
    expect(isEnvironmentDocumentedHole("eksotiskfrukt")).toBe(false);
  });

  it("er konsistent med suggest: dokumenterte hull → ingen P&N-mapping (ADR 0091)", () => {
    // Hull-listen er den samme som suggest avviser; men suggest avviser i tillegg via fravær av
    // treff/fallback. Derfor: hull ⊆ {suggest === undefined}, og belgvekstene er IKKE hull.
    for (const hole of ["salt", "pepper", "krydder", "urter", "vann"]) {
      expect(suggestPooreNemecekProduct(hole)).toBeUndefined();
      expect(isEnvironmentDocumentedHole(hole)).toBe(true);
    }
    expect(isEnvironmentDocumentedHole("bønner")).toBe(false);
    expect(suggestPooreNemecekProduct("bønner")).toBe("Other Pulses");
  });
});

describe("korpus-dekning + integritet (ADR 0074)", () => {
  it("alle mappinger (kuratert + auto-hentet) peker på en gyldig P&N-kategori og er unike", () => {
    const all = [...POORE_NEMECEK_SELECTION, ...ACQUIRED_POORE_NEMECEK_SELECTION];
    const ids = new Set<string>();
    for (const s of all) {
      expect(POORE_NEMECEK_PRODUCT_NAMES).toContain(s.product);
      expect(ids.has(s.ingredientId)).toBe(false);
      ids.add(s.ingredientId);
    }
  });

  it("innhentingsagenten har utvidet dekningen til storparten av Matvaretabellen-korpuset", () => {
    // Var 4 mvt-ingredienser før agenten; nå skal storparten være dekket.
    expect(pipelineEnvironmentEvidenceByIngredientId.size).toBeGreaterThanOrEqual(18);
    // Regresjon: kuratert gulrot beholder sitt klimabevis.
    const gulrot = pooreNemecekEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? [];
    expect(
      gulrot.some(
        (e) =>
          e.valueUnit === "kg_co2e" && e.value !== undefined && Math.abs(e.value - 0.43) < 1e-6,
      ),
    ).toBe(true);
    // Ny dekning via agenten: squash har nå P&N-miljøbevis.
    expect(pipelineEnvironmentEvidenceByIngredientId.has("ing-mvt-squash")).toBe(true);
  });

  it("korpuset har nå full miljø-indikatordekning (P&N + AGRIBALYSE-økotoks + DeDuCE-biodiversitet)", () => {
    for (const id of ["ing-mvt-squash", "ing-mvt-lok", "ing-mvt-melk"]) {
      const units = new Set(
        (pipelineEnvironmentEvidenceByIngredientId.get(id) ?? []).map((e) => e.valueUnit),
      );
      expect(units.has("kg_co2e")).toBe(true); // P&N (klima)
      expect(units.has("l_water_scarcity")).toBe(true); // P&N (vann)
      expect(units.has("ctue_ecotox")).toBe(true); // AGRIBALYSE (økotoksisitet/pesticider)
      expect(units.has("biodiversity_risk")).toBe(true); // DeDuCE (biodiversitet)
    }
  });
});
