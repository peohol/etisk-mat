import { describe, expect, it } from "vitest";
import { costFunction, costOf, costTerms, purchases, wasteNok } from "./cost";
import { findAllowedMenu } from "./feasible";
import type { Menu, MenuProblem } from "./problem";
import { isAllowed } from "./rules";
import { findBestMenu } from "./search";
import { bestByTryingAll, dish, problemOf, randomProblem, TEST_WEIGHTS } from "./testProblems";

const solve = (problem: MenuProblem, rounds?: number): Menu => {
  const found = findAllowedMenu(problem);
  if (found.status !== "mulig") throw new Error(found.status);
  return findBestMenu(problem, found.menu, rounds);
};
const ids = (problem: MenuProblem, menu: Menu) => menu.map((index) => problem.dishes[index]!.id);

describe("søket mot fasiten der alle menyer er prøvd", () => {
  it("finner beste meny, og sier umulig bare når ingen er lovlig", () => {
    let impossible = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const problem = randomProblem(seed, 4, 12);
      const answer = bestByTryingAll(problem);
      const found = findAllowedMenu(problem);
      expect(found.status).toBe(answer.allowed > 0 ? "mulig" : "umulig");
      if (found.status !== "mulig") {
        impossible++;
        continue;
      }
      const menu = findBestMenu(problem, found.menu);
      expect(isAllowed(problem, menu)).toBe(true);
      expect(costOf(problem, menu)).toBeCloseTo(answer.cost, 9);
    }
    expect(impossible).toBeGreaterThan(0);
  });
});

describe("søket på en vanlig uke med 50 retter", () => {
  it("ligger i snitt høyst 5 % over det et mye lengre søk finner", () => {
    const gaps = [1, 2, 3].map((seed) => {
      const problem = randomProblem(seed, 7, 50);
      const menu = solve(problem);
      expect(isAllowed(problem, menu)).toBe(true);
      return costOf(problem, menu) / costOf(problem, solve(problem, 400)) - 1;
    });
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeLessThanOrEqual(0.05);
  }, 20_000);

  it("gir samme meny hver gang", () => {
    const problem = randomProblem(4, 7, 50);
    expect(solve(problem)).toEqual(solve(problem));
  });
});

describe("om kravene går opp", () => {
  const dishes = Array.from({ length: 27 }, (_, index) => dish(`rett-${index}`));

  it("ser med en gang at 28 dager uten gjentakelse ikke går med 27 retter", () => {
    expect(findAllowedMenu(problemOf(dishes, 28)).status).toBe("umulig");
    expect(findAllowedMenu(problemOf(dishes, 27)).status).toBe("mulig");
  });

  it("holder øre med beløpet for hele perioden", () => {
    const perServing = [10, 20, 30, 40];
    const withBudget = (max: number) =>
      problemOf(dishes.slice(0, 4), 3, { budgets: [{ max, perServing, slots: [0, 1, 2] }] });
    expect(findAllowedMenu(withBudget(60)).status).toBe("mulig");
    expect(findAllowedMenu(withBudget(59)).status).toBe("umulig");
  });

  it("sier fra når det ikke rakk å prøve alt", () => {
    expect(findAllowedMenu(problemOf(dishes, 7), 3).status).toBe("ikke_avgjort");
  });
});

describe("kostnaden", () => {
  it("er den samme i den raske og den forklarte utregningen", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const problem = {
        ...randomProblem(seed, 7, 20),
        budgets: [
          { max: 50, perServing: Array.from({ length: 20 }, () => 10), slots: [0, 1], cost: 2 },
        ],
      };
      const menu = [3, 1, 4, 1, 5, 9, 2];
      expect(costFunction(problem)(menu)).toBeCloseTo(costOf(problem, menu), 9);
    }
  });

  it("gir verken trekk eller fordel når hovedråvaren er ukjent", () => {
    const problem = problemOf(
      [dish("a"), dish("b"), dish("c", { traits: { cuisine: ["nb"] } })],
      2,
    );
    expect(costTerms(problem, [0, 1]).mainIngredient).toBe(0);
    expect(costOf(problem, [0, 1])).toBe(costOf(problem, [0, 2]));
  });
});

describe("variasjon (Kunnskaps prøve 9)", () => {
  const fish = { mainIngredient: ["torsk"] };
  const beans = { mainIngredient: ["bønner"] };
  const costAfter = (past: MenuProblem["past"], traits = fish) =>
    costOf(problemOf([dish("a", { traits })], 1, { past: past! }), [0]);
  const made = (...daysBefore: number[]) =>
    daysBefore.map((days) => ({ daysBefore: days, dishId: "a", traits: fish }));

  it("foretrekker det man ikke har hatt på lenge, og ikke har hatt ofte", () => {
    expect(costAfter(made(30))).toBeLessThan(costAfter(made(3)));
    expect(costAfter(made(10))).toBeLessThan(costAfter(made(10, 15, 20, 25)));
  });

  it("foretrekker en annen hovedråvare enn i går", () => {
    const yesterday = [{ daysBefore: 1, dishId: "b", traits: fish }];
    expect(costAfter(yesterday, beans)).toBeLessThan(costAfter(yesterday, fish));
  });
});

describe("delt råvare (Kunnskaps prøve 3)", () => {
  // Spinat i pakker på 200 g til 40 kr. Resten av varene kjøpes i riktig mengde.
  const spinach = { item: "spinat", perServing: 100 };
  const KRONER = 1;
  const problem = (keepsDays?: number): MenuProblem => {
    const nok = [40, 40, 50, 52];
    return problemOf(
      ["a", "b", "c", "d"].map((id, index) =>
        dish(id, {
          value: 1 - nok[index]! / 100,
          ...(index < 2 ? { uses: [spinach] } : {}),
        }),
      ),
      2,
      {
        slots: [0, 4].map((day) => ({ day, servings: 1, candidates: [0, 1, 2, 3] })),
        items: new Map([
          ["spinat", { perPackage: 200, nok: 40, ...(keepsDays ? { keepsDays } : {}) }],
        ]),
        weights: {
          value: 100 * KRONER,
          traits: TEST_WEIGHTS.traits,
          repeat: 0,
          wastePerNok: KRONER,
        },
      },
    );
  };

  it("velger de to spinatrettene, som er dyrest hver for seg", () => {
    const fresh = problem();
    expect(costOf(fresh, [0, 1])).toBeCloseTo(80);
    expect(costOf(fresh, [0, 2])).toBeCloseTo(110);
    expect(costOf(fresh, [2, 3])).toBeCloseTo(102);
    expect(ids(fresh, solve(fresh)).sort()).toEqual(["a", "b"]);
  });

  it("velger dem ikke når spinaten ikke holder til den andre retten", () => {
    const short = problem(3);
    expect(costOf(short, [0, 1])).toBeCloseTo(120);
    expect(ids(short, solve(short)).sort()).toEqual(["c", "d"]);
  });
});

describe("en pakke som alt står åpen hjemme", () => {
  // En boks til 20 kr, der halvparten er igjen. Den som ikke brukes, er også penger tapt.
  const uses = (perServing: number) => ({ uses: [{ item: "boks", perServing }] });
  const problem = problemOf([dish("uten"), dish("litt", uses(0.3)), dish("resten", uses(0.5))], 1, {
    items: new Map([["boks", { perPackage: 1, nok: 20, atHome: 0.5 }]]),
  });

  it("teller som svinn også når ingen rett bruker av den", () => {
    expect(wasteNok(problem, [0])).toBeCloseTo(10);
    expect(wasteNok(problem, [1])).toBeCloseTo(4);
    expect(wasteNok(problem, [2])).toBe(0);
  });

  it("gir retten som bruker den opp, fordelen blant like gode retter", () => {
    expect(ids(problem, solve(problem))).toEqual(["resten"]);
  });
});

describe("bytte av én dag (Kunnskaps prøve 8)", () => {
  const SPINACH: Record<string, number> = { a: 75, c: 50, d: 125 };
  const names = ["a", "b", "c", "d", "pizza", "ute"];
  const problem = problemOf(
    names.map((id) =>
      dish(id, SPINACH[id] ? { uses: [{ item: "spinat", perServing: SPINACH[id] }] } : {}),
    ),
    5,
    { items: new Map([["spinat", { perPackage: 200, nok: 40, atHome: 50 }]]) },
  );

  it("regner om innkjøpet", () => {
    expect(purchases(problem, [0, 1, 2, 3, 4]).get("spinat")).toMatchObject({
      need: 250,
      buy: 200,
      left: 0,
    });
    expect(purchases(problem, [0, 1, 5, 3, 4]).get("spinat")).toMatchObject({
      need: 200,
      buy: 200,
      left: 50,
    });
  });
});

describe("ett år, én uke om gangen", () => {
  it("varierer uten at noen rett blir borte eller tar over", () => {
    const base = randomProblem(11, 7, 40);
    const times = new Map<number, number>();
    let past: NonNullable<MenuProblem["past"]> = [];
    for (let week = 0; week < 52; week++) {
      const problem = { ...base, past };
      const menu = solve(problem, 5);
      expect(isAllowed(problem, menu)).toBe(true);
      past = past
        .map((meal) => ({ ...meal, daysBefore: meal.daysBefore + 7 }))
        .filter(({ daysBefore }) => daysBefore <= 60);
      menu.forEach((index, day) => {
        const { id, traits } = problem.dishes[index]!;
        past = [...past, { daysBefore: 7 - day, dishId: id, traits }];
        times.set(index, (times.get(index) ?? 0) + 1);
      });
    }
    // 364 middager. Ingen rett oftere enn hver tiende dag i snitt, og minst halvparten av utvalget er i bruk.
    expect(Math.max(...times.values())).toBeLessThanOrEqual(36);
    expect(times.size).toBeGreaterThanOrEqual(20);
  }, 20_000);
});
