import { describe, expect, it } from "vitest";
import type { Score, ScoreDimension } from "@etisk-mat/domain";
import {
  describeScoreFactor,
  displayedScoreValue,
  isFactorMissing,
  PRELIMINARY_COLOR,
  rankFactors,
  readScore,
  scaleColor,
  scoreState,
  shareOf,
} from "./score-logic";
import { factorText } from "./scores";

type Factor = Score["explanation"]["factors"][number];
function factor(label: string, value: number): Factor {
  return { label, contribution: value, value, evidenceIds: [] } as unknown as Factor;
}
function describe1(dimension: ScoreDimension, label: string, value: number): string {
  return describeScoreFactor(dimension, factor(label, value), "recipe");
}

function makeScore(value: number, confidence = 0.7): Score {
  return {
    dimension: "health",
    value,
    confidence,
    formulaVersion: "test",
    isExampleData: true,
    explanation: { summary: "", factors: [], caveats: [] },
  } as unknown as Score;
}

describe("describeScoreFactor", () => {
  it("beskriver næringstetthet: lav verdi = lavt innhold, høy verdi = høyt innhold", () => {
    expect(describe1("health", "Næringstetthet", 10)).toContain(
      "et lavt innhold av næringsstoffer",
    );
    expect(describe1("health", "Næringstetthet", 90)).toContain(
      "et høyt innhold av næringsstoffer",
    );
  });

  it("snur «usunne stoffer»: lav verdi = høyt innhold, høy verdi = lavt innhold", () => {
    expect(describe1("health", "Uheldig belastning", 10)).toContain("et høyt innhold av stoffer");
    expect(describe1("health", "Uheldig belastning", 90)).toContain("et lavt innhold av stoffer");
  });

  it("dekker health@1.2.0-delskårnavnene (Gunstig næringstetthet / Uheldig næringsbelastning / Makroprofil)", () => {
    expect(describe1("health", "Gunstig næringstetthet", 90)).toContain(
      "et høyt innhold av næringsstoffer",
    );
    expect(describe1("health", "Uheldig næringsbelastning", 10)).toContain(
      "et høyt innhold av stoffer",
    );
    expect(describe1("health", "Makroprofil/forholdstall", 90)).toContain("Balansen i maten");
    expect(describe1("health", "Makroprofil/forholdstall", 90)).toContain("god");
  });

  it("dekker matgruppe-delskåren (health@1.3.0 «Kostråd-samsvar (matgruppe)»): anbefales vs. begrenses", () => {
    // Høy verdi (belgvekst/fisk/grønt) → anbefales; lav verdi (bearbeidet kjøtt) → begrenses; 50 → nøytral.
    expect(describe1("health", "Kostråd-samsvar (matgruppe)", 95)).toContain("anbefaler mer av");
    expect(describe1("health", "Kostråd-samsvar (matgruppe)", 12)).toContain(
      "anbefaler å begrense",
    );
    expect(describe1("health", "Kostråd-samsvar (matgruppe)", 50)).toContain(
      "verken særlig fremhevet",
    );
    expect(describe1("health", "Kostråd-samsvar (matgruppe)", 95)).toContain(
      "Helsedirektoratets kostråd",
    );
  });

  it("miljø: høy verdi = liten belastning, og bruker forenklet navn", () => {
    expect(describe1("environment", "Pesticid- og økotoksisk belastning", 90)).toBe(
      "Sprøytemidler og giftstoffer: liten belastning.",
    );
    expect(describe1("environment", "Klimagassutslipp", 10)).toBe(
      "Klimagassutslipp: stor belastning.",
    );
  });

  it("dyrevelferd: beskriver hvordan dyra har hatt det", () => {
    expect(describe1("welfare", "Storfe", 90)).toBe("Storfe: dyra ser ut til å ha hatt det bra.");
  });

  it("etikk: nivå-ord og stripper «(rett)»", () => {
    expect(describe1("ethics", "Helse (rett)", 90)).toBe("Helse: god.");
    expect(describe1("ethics", "Miljø (rett)", 10)).toBe("Miljø: lav.");
  });

  it("grensene 20/40/60/80 hører til øvre bøtte", () => {
    expect(describe1("health", "Balanse", 60)).toBe("Balanse: ganske god.");
    expect(describe1("health", "Balanse", 40)).toBe("Balanse: middels.");
  });

  it.each([
    [39.9, "lav"],
    [40, "middels"],
    [62, "middels"],
    [64.9, "middels"],
    [65, "god"],
  ])("etikk: %d heter %s, som når skåren står for seg selv på siden", (value, word) => {
    expect(describe1("ethics", "Miljø (rett)", value)).toBe(`Miljø: ${word}.`);
    expect(scoreState({ value, confidence: 0.6 }).bandLabel.toLowerCase()).toBe(word);
  });
});

describe("nivåene", () => {
  it.each([
    [0, "Lav"],
    [39.9, "Lav"],
    [40, "Middels"],
    [64.9, "Middels"],
    [65, "God"],
    [100, "God"],
  ])("%s er %s", (value, label) => {
    expect(scoreState(makeScore(value))).toMatchObject({ kind: "scored", bandLabel: label, value });
  });
});

describe("scaleColor", () => {
  it("går fra leire via sand til sjø", () => {
    const mix = (to: string, share: number, from: string) =>
      `color-mix(in srgb, var(--em-scale-${to}) ${share}%, var(--em-scale-${from}))`;
    expect([0, 25, 50, 75, 100].map(scaleColor)).toEqual([
      mix("mid", 0, "low"),
      mix("mid", 50, "low"),
      mix("high", 0, "mid"),
      mix("high", 50, "mid"),
      mix("high", 100, "mid"),
    ]);
  });

  it("er trinnløs og holder seg innenfor skalaen", () => {
    expect(scaleColor(60)).not.toBe(scaleColor(61));
    expect(scaleColor(-20)).toBe(scaleColor(0));
    expect(scaleColor(150)).toBe(scaleColor(100));
  });
});

describe("readScore", () => {
  it("skiller manglende fra 0", () => {
    expect(readScore(undefined, "Helse")).toMatchObject({
      value: null,
      color: null,
      weak: false,
      spoken: "Helse: ikke vurdert",
    });
    expect(readScore(makeScore(0), "Helse")).toMatchObject({ value: 0, color: scaleColor(0) });
  });

  it("merker svakt grunnlag uten å endre tall eller farge", () => {
    const [weak, strong] = [0.49, 0.5].map((basis) => readScore(makeScore(88, basis), "Helse"));
    expect(weak).toMatchObject({ value: 88, weak: true, basis: { label: "Svakt grunnlag" } });
    expect(strong).toMatchObject({ value: 88, weak: false });
    expect(weak!.color).toBe(strong!.color);
    expect(weak!.spoken).toBe("Helse: god, omtrent 88 av 100. Svakt grunnlag.");
  });

  it("gir en foreløpig skår samme nøytrale farge uansett tall", () => {
    const [low, high] = [10, 90].map((value) => readScore(makeScore(value, 0.1), "Helse"));
    expect(low).toMatchObject({ weak: true, color: PRELIMINARY_COLOR });
    expect(high!.color).toBe(PRELIMINARY_COLOR);
  });
});

describe("delene i «Hvorfor?»", () => {
  const part = (label: string, value: number | undefined, weight: number): Factor => ({
    label,
    value,
    weight,
    contribution: 0,
    evidenceIds: [],
  });

  it("setter det som trekker mest ned, øverst", () => {
    // 0,5 · 30 = 15 poeng ned mot 0,1 · 80 = 8, selv om den siste har lavest tall.
    const { ranked, heaviest } = rankFactors("health", [
      part("lett", 20, 0.1),
      part("tung", 70, 0.5),
      part("mangler", undefined, 0.4),
    ]);
    expect(ranked.map(({ label }) => label)).toEqual(["tung", "lett"]);
    expect(heaviest?.label).toBe("tung");
  });

  it("peker ikke ut noe når delene er nesten like", () => {
    expect(rankFactors("health", [part("a", 60, 0.5), part("b", 62, 0.5)]).heaviest).toBeNull();
  });

  it("rangerer dyrevelferd etter det som teller i skåren, også når verdien er lånt eller gjelder en del av varen", () => {
    const factors: Factor[] = [
      { ...part("Plantebaserte ingredienser", 100, 0.3), contribution: 0.3 },
      // 62 gjelder eggeplommen. Hele varen teller som 96: 0,5 · (1 − √0,96) = 0,010.
      { ...part("Majones", 62, 0.5), contribution: 0.4899, animalPartOnly: true },
      // Lånt 64: 0,2 · (1 − √0,64) = 0,040.
      { ...part("Yoghurt", undefined, 0.2), contribution: 0.16, borrowed: true },
    ];
    const { ranked, heaviest } = rankFactors("welfare", factors);
    expect(ranked.map(({ label }) => label)).toEqual([
      "Yoghurt",
      "Majones",
      "Plantebaserte ingredienser",
    ]);
    expect(heaviest?.label).toBe("Yoghurt");
    expect(factors.filter(isFactorMissing)).toEqual([]);
    expect(factorText("welfare", factors[1]!, factors, "recipe").description).toContain(
      "Hele varen er 50 % av kaloriene i retten.",
    );
    expect(factorText("welfare", factors[2]!, factors, "recipe")).toEqual({
      name: "Yoghurt",
      description: "Skåren er lånt, så vi viser ikke noe eget tall. 20 % av kaloriene i retten.",
    });
  });

  it("oppgir andelen av delene som finnes, når en del mangler", () => {
    const factors = [part("a", 50, 0.35), part("b", 70, 0.3), part("c", undefined, 0.35)];
    // 35 av 65 = 54 %, ikke 35 %. Kaloriandelen i dyrevelferd er den samme uansett.
    expect(shareOf("health", factors[0]!, factors)).toBeCloseTo(0.538, 3);
    expect(shareOf("welfare", factors[0]!, factors)).toBe(0.35);
  });
});

describe("displayedScoreValue", () => {
  it("runder til helt tall slik skåren vises, og gir null når den mangler", () => {
    expect(displayedScoreValue(scoreState({ value: 71.4, confidence: 0.5 } as Score))).toBe(71);
    expect(displayedScoreValue(scoreState({ value: 70.6, confidence: 0.1 } as Score))).toBe(71);
    expect(displayedScoreValue(scoreState(undefined))).toBeNull();
  });
});
