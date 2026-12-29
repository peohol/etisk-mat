import { describe, expect, it } from "vitest";
import {
  canonicalizeEquipmentName,
  equipmentHeadPhrase,
  equipmentMentionedInText,
} from "./equipment";
import { detectEquipmentReviewIssues } from "./reviewIssueDetection";

const TS = "2026-07-02T12:00:00.000Z";

describe("equipmentHeadPhrase", () => {
  it("stripper antall, størrelse og formålshale", () => {
    expect(equipmentHeadPhrase("1 stor bolle til gulrøtter")).toBe("bolle");
    expect(equipmentHeadPhrase("3 småskåler til krydder")).toBe("småskåler");
    expect(equipmentHeadPhrase("tallerken med husholdningspapir")).toBe("tallerken");
    expect(equipmentHeadPhrase("2 målebegre")).toBe("målebegre");
  });
});

describe("canonicalizeEquipmentName", () => {
  it("kanoniserer frie navn (bøyning, antall, formål) til vokabular-oppføringen", () => {
    expect(canonicalizeEquipmentName("kjelen")?.id).toBe("kjele");
    expect(canonicalizeEquipmentName("1 stor bolle til gulrøtter")?.id).toBe("bolle");
    expect(canonicalizeEquipmentName("3 småskåler til krydder")?.id).toBe("skal");
    expect(canonicalizeEquipmentName("2 målebegre")?.id).toBe("malebeger");
    expect(canonicalizeEquipmentName("Skjærefjøl")?.id).toBe("skjaerefjol");
    expect(canonicalizeEquipmentName("ildfast form")?.id).toBe("ildfast-form");
  });

  it("lengste stamme vinner (måleskjeer er ikke skje, langpanne er ikke stekepanne)", () => {
    expect(canonicalizeEquipmentName("måleskjeer")?.id).toBe("maleskjeer");
    expect(canonicalizeEquipmentName("langpanne")?.id).toBe("langpanne");
    expect(canonicalizeEquipmentName("panne")?.id).toBe("stekepanne");
  });

  it("ukjente navn gir undefined (beholdes som fri streng)", () => {
    expect(canonicalizeEquipmentName("bestemors spesialdings")).toBeUndefined();
  });
});

describe("equipmentMentionedInText", () => {
  it("finner utstyr på ordgrense med bøyningstoleranse", () => {
    const ids = equipmentMentionedInText("Stek løken i pannen til den er blank.").map((e) => e.id);
    expect(ids).toContain("stekepanne");
  });

  it("«skal» (verb) treffer ikke skål, og «langpanne» treffer ikke stekepanne", () => {
    expect(equipmentMentionedInText("Du skal vente i ti minutter.").map((e) => e.id)).not.toContain(
      "skal",
    );
    expect(equipmentMentionedInText("Hell alt i langpannen.").map((e) => e.id)).not.toContain(
      "stekepanne",
    );
  });
});

describe("detectEquipmentReviewIssues (ADR 0154: begge retninger)", () => {
  it("flagger IKKE handlingsimpliserte standardredskap (R10/R11) som ubrukt", () => {
    // Reelle falske positive fra pipeline-kjøringer: kniv/skjærefjøl/kjøkkenvekt/måleskjeer var
    // oppført (korrekt, R10) men aldri navngitt i trinnene (korrekt, R11) – og ble flagget.
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["kniv", "skjærefjøl", "kjøkkenvekt", "måleskjeer", "sleiv"],
      [
        "Hakk løken fint og ha den i en bolle.",
        "Vei opp 200 g mel.",
        "Mål opp 2 ts spisskummen i en liten skål.",
        "Rør sausen jevn.",
      ],
      TS,
    );
    expect(issues.filter((i) => i.kind === "unused_equipment")).toEqual([]);
  });

  it("«bollen» i teksten er dekket av «salatbolle» på lista", () => {
    const missing = (equipment: string[]) =>
      detectEquipmentReviewIssues(
        "cand",
        equipment,
        ["Ha melonen i en salatbolle.", "Ha løken i bollen."],
        "2026-12-29T00:00:00Z",
      ).filter(({ kind }) => kind === "missing_equipment");
    expect(missing(["salatbolle"])).toEqual([]);
    expect(missing(["kniv"])).toHaveLength(1);
  });

  it("beholder-navn med formålshale matcher trinnteksten («bolle til gulrøtter» ↔ «i en stor bolle»)", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["1 stor bolle til gulrøtter"],
      ["Riv gulrøttene og ha dem i en stor bolle."],
      TS,
    );
    expect(issues).toEqual([]);
  });

  it("flagger ALDRI standardhåndredskap som ubrukt – selv når handlingsverbet ikke står i stegene", () => {
    // Repo-eier-presisering: implisitt standardhåndredskap (kniv, kjøkkenvekt, rivjern, sleiv …) hører
    // KUN på lista og skrives aldri inn i trinnteksten. Da skal «nevnes ikke i stegene» aldri gi støy –
    // heller ikke når vårt regex for handlingen (vei/riv) ikke tilfeldigvis treffer teksten.
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["kniv", "kjøkkenvekt", "rivjern", "sleiv", "måleskjeer"],
      ["Bland alt godt sammen og server."],
      TS,
    );
    expect(issues.filter((i) => i.kind === "unused_equipment")).toEqual([]);
  });

  it("flagger vesentlig utstyr med impliedByActions som ubrukt når verken handling eller navn finnes (Codex PR #470)", () => {
    // En ovn på en komfyr-only-oppskrift: impliedByActions (forvarm/grader/°) finnes ikke, og «ovn»
    // nevnes ikke → ekte ubrukt. Skal fortsatt varsles selv om ovn har impliedByActions.
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["stekeovn"],
      ["Kok suppen i kjelen og server."],
      TS,
    );
    const unused = issues.filter((i) => i.kind === "unused_equipment");
    expect(unused).toHaveLength(1);
    expect(unused[0]?.equipmentName).toBe("stekeovn");
  });

  it("flagger ikke-implisitt spesialutstyr (mandolin) som ubrukt når det ikke omtales", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["mandolin"],
      ["Skjær agurken i tynne skiver og legg dem i en bolle."],
      TS,
    );
    const unused = issues.filter((i) => i.kind === "unused_equipment");
    expect(unused).toHaveLength(1);
    expect(unused[0]?.equipmentName).toBe("mandolin");
  });

  it("flagger fortsatt genuint ubrukt utstyr som warning", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["vaffeljern"],
      ["Kok suppen i kjelen."],
      TS,
    );
    const unused = issues.filter((i) => i.kind === "unused_equipment");
    expect(unused).toHaveLength(1);
    expect(unused[0]?.equipmentName).toBe("vaffeljern");
    expect(unused[0]?.severity).toBe("warning");
    // … og kjelen som faktisk brukes i trinnet uten å stå på lista flagges i motsatt retning.
    expect(issues.filter((i) => i.kind === "missing_equipment")).toHaveLength(1);
  });

  it("flagger kjerneutstyr brukt i trinn men fraværende på lista som blocker (R8)", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["kniv"],
      ["Stek løken i pannen.", "Hell blandingen i en ildfast form."],
      TS,
    );
    const missing = issues.filter((i) => i.kind === "missing_equipment");
    expect(missing.map((i) => i.equipmentName).sort()).toEqual(["ildfast form", "stekepanne"]);
    for (const issue of missing) {
      expect(issue.severity).toBe("blocker");
      expect(issue.subjectType).toBe("equipment");
    }
  });

  it("ingen missing_equipment når lista dekker utstyret (uansett navneform)", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["stor stekepanne", "ildfast form (2 liter)"],
      ["Stek løken i pannen.", "Hell blandingen i en ildfast form."],
      TS,
    );
    expect(issues.filter((i) => i.kind === "missing_equipment")).toEqual([]);
  });

  it("ikke-kjerneutstyr (uten requireListed) gir aldri missing_equipment", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      [],
      ["Vend om med en stekespade og server fra et fat."],
      TS,
    );
    expect(issues).toEqual([]);
  });
});
