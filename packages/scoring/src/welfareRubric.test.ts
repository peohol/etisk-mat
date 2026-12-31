import { describe, expect, it } from "vitest";
import {
  mapBeefWelfareRubric,
  mapBroilerWelfareRubric,
  mapDairyCattleWelfareRubric,
  mapDuckWelfareRubric,
  mapFishWelfareRubric,
  mapGoatWelfareRubric,
  mapHenWelfareRubric,
  mapPigWelfareRubric,
  mapSheepWelfareRubric,
  mapTurkeyWelfareRubric,
  mapWildFishWelfareRubric,
  mortalityToHealthSubscore,
} from "./welfareRubric";

describe("welfare-rubric@0.1.0 (oppdrettsfisk: rådata → wq_*)", () => {
  it("dødelighetskurven treffer de vedtatte knekkpunktene", () => {
    expect(mortalityToHealthSubscore(5)).toBe(70);
    expect(mortalityToHealthSubscore(10)).toBe(45);
    expect(mortalityToHealthSubscore(15)).toBe(25);
    expect(mortalityToHealthSubscore(20)).toBe(10);
  });

  it("clamper utenfor endepunktene (≤5 → 70, ≥20 → 10)", () => {
    expect(mortalityToHealthSubscore(0)).toBe(70);
    expect(mortalityToHealthSubscore(3)).toBe(70);
    expect(mortalityToHealthSubscore(25)).toBe(10);
    expect(mortalityToHealthSubscore(-2)).toBe(70);
  });

  it("interpolerer lineært mellom knekkpunktene (14,2 % → 28,2)", () => {
    // Mellom (10,45) og (15,25): 45 + (14.2−10)·(−4) = 28.2.
    expect(mortalityToHealthSubscore(14.2)).toBeCloseTo(28.2, 5);
  });

  it("produserer alle fem wq_*-delskårer med versjon og begrunnelser", () => {
    const result = mapFishWelfareRubric({ seaPhaseMortalityPct: 14.2 });
    expect(result.formulaVersion).toBe("welfare-rubric@0.1.0");
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
    const health = result.subscores.find((s) => s.unit === "wq_health");
    expect(health!.value).toBeCloseTo(28.2, 5);
    // Default føre-var: stressende avlusing antatt → slakt 55 − 10 = 45.
    expect(result.subscores.find((s) => s.unit === "wq_slaughter")!.value).toBe(45);
  });

  it("uten dokumentert stressende avlusing er wq_slaughter høyere (55)", () => {
    const result = mapFishWelfareRubric({ seaPhaseMortalityPct: 14.2, stressfulDelousing: false });
    expect(result.subscores.find((s) => s.unit === "wq_slaughter")!.value).toBe(55);
  });
});

describe("mapHenWelfareRubric (welfare-rubric-hen@0.1.0)", () => {
  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapHenWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-hen@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("frittgående (bur-forbud) gir høyere wq_environment enn bur", () => {
    const free = mapHenWelfareRubric({ cageFree: true });
    const caged = mapHenWelfareRubric({ cageFree: false });
    const env = (r: ReturnType<typeof mapHenWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_environment")!.value;
    expect(env(free)).toBeGreaterThan(env(caged));
  });

  it("DVP-deltakelse løfter health/environment/behaviour litt", () => {
    const withDvp = mapHenWelfareRubric({ dvpEnrolled: true });
    const without = mapHenWelfareRubric({ dvpEnrolled: false });
    const health = (r: ReturnType<typeof mapHenWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_health")!.value;
    expect(health(withDvp)).toBeGreaterThan(health(without));
  });
});

describe("mapDairyCattleWelfareRubric (welfare-rubric-cattle@0.1.0)", () => {
  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapDairyCattleWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-cattle@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("løsdrift gir høyere wq_environment enn båsfjøs", () => {
    const env = (r: ReturnType<typeof mapDairyCattleWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_environment")!.value;
    expect(env(mapDairyCattleWelfareRubric({ housing: "loose" }))).toBeGreaterThan(
      env(mapDairyCattleWelfareRubric({ housing: "tied" })),
    );
  });

  it("default driftsform «mixed» ligger konservativt mellom løsdrift og båsfjøs (Codex P2)", () => {
    const env = (r: ReturnType<typeof mapDairyCattleWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_environment")!.value;
    const mixed = env(mapDairyCattleWelfareRubric());
    expect(mixed).toBeLessThan(env(mapDairyCattleWelfareRubric({ housing: "loose" })));
    expect(mixed).toBeGreaterThan(env(mapDairyCattleWelfareRubric({ housing: "tied" })));
  });

  it("beite/mosjon gir høyere wq_behaviour enn uten", () => {
    const beh = (r: ReturnType<typeof mapDairyCattleWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_behaviour")!.value;
    expect(beh(mapDairyCattleWelfareRubric({ grazing: true }))).toBeGreaterThan(
      beh(mapDairyCattleWelfareRubric({ grazing: false })),
    );
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapDairyCattleWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapSheepWelfareRubric (welfare-rubric-sheep@0.1.0)", () => {
  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapSheepWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-sheep@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("utmarksbeite gir høyere wq_environment og wq_behaviour enn oppstallet", () => {
    const sub = (r: ReturnType<typeof mapSheepWelfareRubric>, unit: string) =>
      r.subscores.find((s) => s.unit === unit)!.value;
    const grazed = mapSheepWelfareRubric({ outfieldGrazing: true });
    const indoor = mapSheepWelfareRubric({ outfieldGrazing: false });
    expect(sub(grazed, "wq_environment")).toBeGreaterThan(sub(indoor, "wq_environment"));
    expect(sub(grazed, "wq_behaviour")).toBeGreaterThan(sub(indoor, "wq_behaviour"));
  });

  it("DVP-deltakelse løfter delskårene litt", () => {
    const health = (r: ReturnType<typeof mapSheepWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_health")!.value;
    expect(health(mapSheepWelfareRubric({ dvpEnrolled: true }))).toBeGreaterThan(
      health(mapSheepWelfareRubric({ dvpEnrolled: false })),
    );
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapSheepWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapGoatWelfareRubric (welfare-rubric-goat@0.1.0)", () => {
  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapGoatWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-goat@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("wq_health er høy pga. «Friskere geiter»-saneringen (særnorsk velferdsløft)", () => {
    // Geitehelsen er det sterkeste, dokumenterte velferdsanker for geit – høyere enn miljø/atferd.
    const result = mapGoatWelfareRubric();
    const health = result.subscores.find((s) => s.unit === "wq_health")!.value;
    const environment = result.subscores.find((s) => s.unit === "wq_environment")!.value;
    expect(health).toBeGreaterThan(environment);
  });

  it("beite gir høyere wq_behaviour enn oppstallet", () => {
    const beh = (r: ReturnType<typeof mapGoatWelfareRubric>) =>
      r.subscores.find((s) => s.unit === "wq_behaviour")!.value;
    expect(beh(mapGoatWelfareRubric({ grazing: true }))).toBeGreaterThan(
      beh(mapGoatWelfareRubric({ grazing: false })),
    );
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapGoatWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapPigWelfareRubric (welfare-rubric-pig@0.1.0)", () => {
  const sub = (r: ReturnType<typeof mapPigWelfareRubric>, unit: string) =>
    r.subscores.find((s) => s.unit === unit)!.value;

  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapPigWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-pig@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("treffer de godkjente default-delskårene (intensiv innendørs + DVP)", () => {
    const r = mapPigWelfareRubric();
    expect(sub(r, "wq_environment")).toBe(40);
    expect(sub(r, "wq_behaviour")).toBe(40);
    expect(sub(r, "wq_health")).toBe(60);
    expect(sub(r, "wq_slaughter")).toBe(48);
    expect(sub(r, "wq_feeding")).toBe(55);
  });

  it("utegang (friland) gir høyere wq_environment og wq_behaviour enn oppstallet", () => {
    const outdoor = mapPigWelfareRubric({ outdoorAccess: true });
    const indoor = mapPigWelfareRubric({ outdoorAccess: false });
    expect(sub(outdoor, "wq_environment")).toBeGreaterThan(sub(indoor, "wq_environment"));
    expect(sub(outdoor, "wq_behaviour")).toBeGreaterThan(sub(indoor, "wq_behaviour"));
  });

  it("DVP-deltakelse løfter delskårene litt", () => {
    expect(sub(mapPigWelfareRubric({ dvpEnrolled: true }), "wq_health")).toBeGreaterThan(
      sub(mapPigWelfareRubric({ dvpEnrolled: false }), "wq_health"),
    );
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapPigWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapBroilerWelfareRubric (welfare-rubric-broiler@0.1.0)", () => {
  const sub = (r: ReturnType<typeof mapBroilerWelfareRubric>, unit: string) =>
    r.subscores.find((s) => s.unit === unit)!.value;

  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapBroilerWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-broiler@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("treffer de godkjente default-delskårene (hurtigvoksende hybrid + DVP)", () => {
    const r = mapBroilerWelfareRubric();
    expect(sub(r, "wq_environment")).toBe(40);
    expect(sub(r, "wq_behaviour")).toBe(35);
    expect(sub(r, "wq_health")).toBe(55);
    expect(sub(r, "wq_slaughter")).toBe(45);
    expect(sub(r, "wq_feeding")).toBe(55);
  });

  it("wq_behaviour er lavest (store flokker + hurtigvoksende hybrider begrenser atferd)", () => {
    const r = mapBroilerWelfareRubric();
    const behaviour = sub(r, "wq_behaviour");
    for (const s of r.subscores) {
      if (s.unit !== "wq_behaviour") expect(behaviour).toBeLessThanOrEqual(s.value);
    }
  });

  it("saktevoksende rase gir høyere wq_health og wq_behaviour", () => {
    const slower = mapBroilerWelfareRubric({ slowerGrowingBreed: true });
    const standard = mapBroilerWelfareRubric({ slowerGrowingBreed: false });
    expect(sub(slower, "wq_health")).toBeGreaterThan(sub(standard, "wq_health"));
    expect(sub(slower, "wq_behaviour")).toBeGreaterThan(sub(standard, "wq_behaviour"));
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapBroilerWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapTurkeyWelfareRubric (welfare-rubric-turkey@0.1.0)", () => {
  const sub = (r: ReturnType<typeof mapTurkeyWelfareRubric>, unit: string) =>
    r.subscores.find((s) => s.unit === unit)!.value;

  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapTurkeyWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-turkey@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("treffer de godkjente default-delskårene (med dyrevelferdsprogram)", () => {
    const r = mapTurkeyWelfareRubric();
    expect(sub(r, "wq_environment")).toBe(40);
    expect(sub(r, "wq_health")).toBe(50);
    expect(sub(r, "wq_behaviour")).toBe(35);
    expect(sub(r, "wq_slaughter")).toBe(45);
    expect(sub(r, "wq_feeding")).toBe(55);
  });

  it("ligger lavere enn slaktekylling på helse (høyere dødelighet)", () => {
    expect(sub(mapTurkeyWelfareRubric(), "wq_health")).toBeLessThan(
      mapBroilerWelfareRubric().subscores.find((s) => s.unit === "wq_health")!.value,
    );
  });

  it("uten dyrevelferdsprogram faller delskårene med DVP-bonusen", () => {
    const withDvp = mapTurkeyWelfareRubric({ dvpEnrolled: true });
    const without = mapTurkeyWelfareRubric({ dvpEnrolled: false });
    expect(sub(without, "wq_health")).toBeLessThan(sub(withDvp, "wq_health"));
    expect(sub(without, "wq_environment")).toBeLessThan(sub(withDvp, "wq_environment"));
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapTurkeyWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapDuckWelfareRubric (welfare-rubric-duck@0.1.0)", () => {
  const sub = (r: ReturnType<typeof mapDuckWelfareRubric>, unit: string) =>
    r.subscores.find((s) => s.unit === unit)!.value;

  it("produserer fem wq_*-delskårer i [0,100] med versjon og begrunnelser", () => {
    const result = mapDuckWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-duck@0.1.0");
    expect(result.subscores).toHaveLength(5);
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
  });

  it("treffer de godkjente default-delskårene (uten badevann/utegang)", () => {
    const r = mapDuckWelfareRubric();
    expect(sub(r, "wq_environment")).toBe(28);
    expect(sub(r, "wq_health")).toBe(40);
    expect(sub(r, "wq_behaviour")).toBe(22);
    expect(sub(r, "wq_slaughter")).toBe(45);
    expect(sub(r, "wq_feeding")).toBe(52);
  });

  it("wq_behaviour er lavest (vannfugl uten vann å svømme/bade i)", () => {
    const r = mapDuckWelfareRubric();
    const behaviour = sub(r, "wq_behaviour");
    for (const s of r.subscores) {
      if (s.unit !== "wq_behaviour") expect(behaviour).toBeLessThanOrEqual(s.value);
    }
  });

  it("ligger bevisst under slaktekylling på atferd (ingen program, nektes vann)", () => {
    expect(sub(mapDuckWelfareRubric(), "wq_behaviour")).toBeLessThan(
      mapBroilerWelfareRubric().subscores.find((s) => s.unit === "wq_behaviour")!.value,
    );
  });

  it("badevann/utegang løfter miljø og atferd", () => {
    const withWater = mapDuckWelfareRubric({ waterAccess: true });
    const without = mapDuckWelfareRubric({ waterAccess: false });
    expect(sub(withWater, "wq_environment")).toBeGreaterThan(sub(without, "wq_environment"));
    expect(sub(withWater, "wq_behaviour")).toBeGreaterThan(sub(without, "wq_behaviour"));
  });

  it("er konservativ: ingen delskår over 70 (foreløpig/forsiktig rubrikk)", () => {
    for (const s of mapDuckWelfareRubric().subscores) {
      expect(s.value).toBeLessThanOrEqual(70);
    }
  });
});

describe("mapBeefWelfareRubric (welfare-rubric-beef@0.1.0, #760)", () => {
  const values = (result: ReturnType<typeof mapBeefWelfareRubric>) =>
    Object.fromEntries(result.subscores.map((s) => [s.unit, s.value]));

  // Fasiten er delskårene repo-eier godkjente (avklaring d828e5ce), ikke lest ut av koden.
  it("treffer de godkjente delskårene", () => {
    const result = mapBeefWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-beef@0.1.0");
    expect(values(result)).toEqual({
      wq_feeding: 55,
      wq_environment: 45,
      wq_health: 60,
      wq_behaviour: 45,
      wq_slaughter: 50,
    });
  });

  it("uten dyrevelferdsprogram faller miljø, helse og atferd med 5", () => {
    expect(values(mapBeefWelfareRubric({ dvpEnrolled: false }))).toEqual({
      wq_feeding: 55,
      wq_environment: 40,
      wq_health: 55,
      wq_behaviour: 40,
      wq_slaughter: 50,
    });
  });
});

describe("mapWildFishWelfareRubric (welfare-rubric-wild-fish@0.1.0, #1013)", () => {
  // Fasiten er delskårene repo-eier godkjente i #1013, ikke lest ut av koden.
  it("treffer de godkjente delskårene", () => {
    const result = mapWildFishWelfareRubric();
    expect(result.formulaVersion).toBe("welfare-rubric-wild-fish@0.1.0");
    expect(Object.fromEntries(result.subscores.map((s) => [s.unit, s.value]))).toEqual({
      wq_feeding: 50,
      wq_environment: 60,
      wq_health: 45,
      wq_behaviour: 65,
      wq_slaughter: 15,
    });
  });
});
