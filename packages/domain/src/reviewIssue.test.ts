import { describe, expect, it } from "vitest";
import {
  acceptsReviewDecision,
  ReviewIssue,
  ReviewResolution,
  ReviewResolutionAuditEntry,
  auditEntriesForIssue,
  buildReviewAuditEntry,
  deriveReviewIssueId,
  isSystemHandledDataGapIssue,
  matchChoicePayload,
  openBlockerIssues,
  carryOverDismissedWarnings,
  decidedBeforeReopening,
  inheritReopenedAt,
  carryOverReopenedIssues,
  holdsPublication,
  openReviewIssues,
  pendingReviewIssues,
  resolutionActionsForIssueKind,
  reviewIssuesForCandidate,
} from "./reviewIssue";

const TS = "2026-06-25T00:00:00.000Z";

const baseIssue = {
  id: "issue-1",
  kind: "ill_defined_quantity" as const,
  severity: "blocker" as const,
  explanation: "Mengden må defineres tydelig.",
  detectedAt: TS,
};

describe("ReviewIssue", () => {
  it("setter status til 'open' som standard", () => {
    const issue = ReviewIssue.parse({
      ...baseIssue,
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 0,
    });
    expect(issue.status).toBe("open");
  });

  it("godtar et gyldig ingrediens-issue", () => {
    expect(
      ReviewIssue.safeParse({
        ...baseIssue,
        kind: "missing_environment",
        severity: "warning",
        subjectType: "ingredient",
        ingredientId: "ing-mvt-egg",
      }).success,
    ).toBe(true);
  });

  it("krever candidateId + linePosition for recipe_line", () => {
    expect(
      ReviewIssue.safeParse({ ...baseIssue, subjectType: "recipe_line", candidateId: "cand-1" })
        .success,
    ).toBe(false);
    expect(
      ReviewIssue.safeParse({ ...baseIssue, subjectType: "recipe_line", linePosition: 0 }).success,
    ).toBe(false);
  });

  it("krever ingredientId for ingredient", () => {
    expect(ReviewIssue.safeParse({ ...baseIssue, subjectType: "ingredient" }).success).toBe(false);
  });

  it("krever evidenceId for evidence", () => {
    expect(ReviewIssue.safeParse({ ...baseIssue, subjectType: "evidence" }).success).toBe(false);
    expect(
      ReviewIssue.safeParse({ ...baseIssue, subjectType: "evidence", evidenceId: "ev-1" }).success,
    ).toBe(true);
  });

  it("krever equipmentName + candidateId for equipment", () => {
    expect(
      ReviewIssue.safeParse({
        ...baseIssue,
        kind: "unused_equipment",
        subjectType: "equipment",
        candidateId: "cand-1",
      }).success,
    ).toBe(false);
    expect(
      ReviewIssue.safeParse({
        ...baseIssue,
        kind: "unused_equipment",
        subjectType: "equipment",
        candidateId: "cand-1",
        equipmentName: "Liten bolle",
      }).success,
    ).toBe(true);
  });
});

describe("deriveReviewIssueId", () => {
  it("er deterministisk for samme mål", () => {
    const a = deriveReviewIssueId({
      kind: "ill_defined_quantity",
      candidateId: "cand-1",
      linePosition: 2,
    });
    const b = deriveReviewIssueId({
      kind: "ill_defined_quantity",
      candidateId: "cand-1",
      linePosition: 2,
    });
    expect(a).toBe(b);
    expect(a).toBe("issue-cand-1-ill_defined_quantity-line2");
  });

  it("skiller ulike linjer og kinds", () => {
    const line2 = deriveReviewIssueId({
      kind: "optional_ingredient",
      candidateId: "c",
      linePosition: 2,
    });
    const line3 = deriveReviewIssueId({
      kind: "optional_ingredient",
      candidateId: "c",
      linePosition: 3,
    });
    const other = deriveReviewIssueId({
      kind: "quantity_in_note",
      candidateId: "c",
      linePosition: 2,
    });
    expect(new Set([line2, line3, other]).size).toBe(3);
  });

  it("folder diakritikk og spesialtegn i utstyrsnavn til en trygg nøkkel", () => {
    expect(
      deriveReviewIssueId({
        kind: "unused_equipment",
        candidateId: "c",
        equipmentName: "Stor bolle (glass)",
      }),
    ).toBe("issue-c-unused_equipment-stor-bolle-glass");
  });
});

describe("ReviewResolution", () => {
  const base = { id: "res-1", issueId: "issue-1", createdAt: TS, updatedAt: TS };

  it("krever structuredPayload ved choose_match", () => {
    expect(ReviewResolution.safeParse({ ...base, action: "choose_match" }).success).toBe(false);
    expect(
      ReviewResolution.safeParse({
        ...base,
        action: "choose_match",
        structuredPayload: { matchedIngredientId: "ing-mvt-lok" },
      }).success,
    ).toBe(true);
  });

  it("krever freeText ved enter_data og incorporate_subrecipe", () => {
    expect(ReviewResolution.safeParse({ ...base, action: "enter_data" }).success).toBe(false);
    expect(
      ReviewResolution.safeParse({
        ...base,
        action: "incorporate_subrecipe",
        freeText: "Pico de gallo: ...",
      }).success,
    ).toBe(true);
  });

  it("krever structuredPayload ved link_subrecipe (ADR 0121)", () => {
    expect(ReviewResolution.safeParse({ ...base, action: "link_subrecipe" }).success).toBe(false);
    expect(
      ReviewResolution.safeParse({
        ...base,
        action: "link_subrecipe",
        structuredPayload: { subRecipeId: "recipe-pesto" },
      }).success,
    ).toBe(true);
  });

  it("godtar dismiss/remove/requeue uten ekstra input", () => {
    expect(ReviewResolution.safeParse({ ...base, action: "dismiss" }).success).toBe(true);
    expect(ReviewResolution.safeParse({ ...base, action: "remove" }).success).toBe(true);
    expect(ReviewResolution.safeParse({ ...base, action: "requeue" }).success).toBe(true);
  });
});

describe("review-kø-hjelpere", () => {
  const issues = [
    ReviewIssue.parse({
      ...baseIssue,
      id: "issue-a",
      subjectType: "ingredient",
      ingredientId: "ing-1",
    }),
    ReviewIssue.parse({
      ...baseIssue,
      id: "issue-b",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 0,
    }),
    ReviewIssue.parse({
      ...baseIssue,
      id: "issue-c",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 1,
      status: "dismissed",
    }),
  ];

  it("openReviewIssues filtrerer bort ikke-åpne", () => {
    expect(openReviewIssues(issues).map((i) => i.id)).toEqual(["issue-a", "issue-b"]);
  });

  it("reviewIssuesForCandidate filtrerer på kandidat", () => {
    expect(reviewIssuesForCandidate(issues, "cand-1").map((i) => i.id)).toEqual([
      "issue-b",
      "issue-c",
    ]);
  });

  it("pendingReviewIssues er åpne issues uten en resolution", () => {
    const resolutions = [
      ReviewResolution.parse({
        id: "res-1",
        issueId: "issue-a",
        action: "dismiss",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    expect(pendingReviewIssues(issues, resolutions).map((i) => i.id)).toEqual(["issue-b"]);
  });

  it("openBlockerIssues er alle åpne problemer som holder igjen, uavhengig av resolusjoner (ADR 0148/0193)", () => {
    const subject = { subjectType: "recipe_candidate" as const, candidateId: "cand-1" };
    const mixed = [
      ReviewIssue.parse({ ...baseIssue, ...subject, id: "blk-open", severity: "blocker" }),
      // En åpen redaksjonell advarsel holder også igjen (samme regel for alle, ADR 0193).
      ReviewIssue.parse({
        ...baseIssue,
        ...subject,
        id: "warn-open",
        kind: "unused_equipment",
        severity: "warning",
        subjectType: "equipment",
        equipmentName: "Bolle",
      }),
      // Et datahull systemet løser selv holder ikke igjen her (sjekkes levende, ADR 0190).
      ReviewIssue.parse({
        ...baseIssue,
        id: "gap-open",
        kind: "missing_kcal_scaling",
        severity: "warning",
        subjectType: "recipe_candidate",
        candidateId: "cand-1",
      }),
      // Har en lagret resolusjon i Supabase, men er FORTSATT open i artefaktet (ikke anvendt ennå):
      ReviewIssue.parse({ ...baseIssue, ...subject, id: "blk-resolved", severity: "blocker" }),
      ReviewIssue.parse({
        ...baseIssue,
        ...subject,
        id: "blk-dismissed",
        severity: "blocker",
        status: "dismissed",
      }),
    ];
    // En lagret, men ikke-anvendt resolusjon skal IKKE skjule blokkeren: `blk-resolved` er fortsatt
    // med, fordi artefaktet ennå har den open. Datahull og ikke-åpne problemer utelates.
    expect(openBlockerIssues(mixed).map((i) => i.id)).toEqual([
      "blk-open",
      "warn-open",
      "blk-resolved",
    ]);
  });

  it("carryOverDismissedWarnings beholder avvisningen for advarsler, ikke for blokkere (ADR 0193)", () => {
    const subject = { subjectType: "recipe_candidate" as const, candidateId: "cand-1" };
    const warning = ReviewIssue.parse({
      ...baseIssue,
      ...subject,
      id: "warn",
      kind: "unused_equipment",
      severity: "warning",
      subjectType: "equipment",
      equipmentName: "Bolle",
    });
    const blocker = ReviewIssue.parse({ ...baseIssue, ...subject, id: "blk", severity: "blocker" });
    const previous = [
      { ...warning, status: "dismissed" as const },
      { ...blocker, status: "dismissed" as const },
    ];
    const carried = carryOverDismissedWarnings([warning, blocker], previous);
    expect(carried.map((i) => [i.id, i.status])).toEqual([
      ["warn", "dismissed"],
      ["blk", "open"],
    ]);
    expect(holdsPublication(carried[0]!)).toBe(false);
    expect(holdsPublication(carried[1]!)).toBe(true);
    // Uten tidligere avvisning er advarselen åpen og holder igjen.
    expect(carryOverDismissedWarnings([warning], [])[0]?.status).toBe("open");
    // Samme id, men en annen gjenstand (noe annet har flyttet inn på posisjonen): ikke avvist.
    const moved = { ...warning, equipmentName: "Kjele", explanation: "Kjele er ikke brukt." };
    expect(carryOverDismissedWarnings([moved], previous)[0]?.status).toBe("open");
  });
});

describe("resolutionActionsForIssueKind", () => {
  it("tilbyr sett-mengde for mengde-linjeissues, med set_quantity som primærhandling", () => {
    for (const kind of ["optional_ingredient", "quantity_in_note"] as const) {
      expect(resolutionActionsForIssueKind(kind)).toEqual([
        "set_quantity",
        "remove",
        "dismiss",
        "requeue",
      ]);
    }
    // Uspesifisert mengde kan også godtas uten mengde etter en regel (ADR 0184).
    expect(resolutionActionsForIssueKind("ill_defined_quantity")).toEqual([
      "set_quantity",
      "accept_unspecified",
      "remove",
      "dismiss",
      "requeue",
    ]);
  });

  it("tilbyr fjern (primær) for ubrukt ingrediens, men ikke sett-mengde", () => {
    expect(resolutionActionsForIssueKind("unused_ingredient")).toEqual([
      "remove",
      "dismiss",
      "requeue",
    ]);
  });

  it("tilbyr rett-steg for feilplassert steg (primær) og ubrukt utstyr (med fjern som alternativ)", () => {
    expect(resolutionActionsForIssueKind("prep_cook_inconsistency")).toEqual([
      "edit_steps",
      "dismiss",
      "requeue",
    ]);
    expect(resolutionActionsForIssueKind("unused_equipment")).toEqual([
      "edit_steps",
      "remove",
      "dismiss",
      "requeue",
    ]);
  });

  it("tilbyr legg-inn-data (primær) for manglende miljø/pris/velferd", () => {
    for (const kind of ["missing_environment", "missing_price", "missing_welfare"] as const) {
      expect(resolutionActionsForIssueKind(kind)).toEqual(["enter_data", "dismiss", "requeue"]);
    }
  });

  it("tilbyr legg-inn ELLER lån for manglende næring, og kun lån for lånt næring", () => {
    expect(resolutionActionsForIssueKind("missing_nutrition")).toEqual([
      "enter_data",
      "borrow_data",
      "dismiss",
      "requeue",
    ]);
    expect(resolutionActionsForIssueKind("borrowed_nutrition")).toEqual([
      "borrow_data",
      "dismiss",
      "requeue",
    ]);
  });

  it("tilbyr lenk-underoppskrift (primær) + flett-inn for sammensatt ingrediens (ADR 0121)", () => {
    expect(resolutionActionsForIssueKind("composite_ingredient")).toEqual([
      "link_subrecipe",
      "incorporate_subrecipe",
      "dismiss",
      "requeue",
    ]);
  });

  it("tilbyr velg-match (primær) for usikker ingrediens-match", () => {
    // Avvis og ny kjøring løser den ikke: den er en blokker, og sikkerheten er den samme (#713).
    expect(resolutionActionsForIssueKind("uncertain_ingredient_match")).toEqual(["choose_match"]);
  });

  it("faller tilbake til avvis/kjør-på-nytt for issues uten egen effektuering", () => {
    for (const kind of ["missing_micronutrients", "manual_nutrition"] as const) {
      expect(resolutionActionsForIssueKind(kind)).toEqual(["dismiss", "requeue"]);
    }
  });

  it("tilbyr aldri en handling apply-laget ikke effektuerer", () => {
    const effectuated = new Set([
      "choose_match",
      "set_quantity",
      "remove",
      "edit_steps",
      "enter_data",
      "borrow_data",
      "incorporate_subrecipe",
      "link_subrecipe",
      "dismiss",
      "requeue",
    ]);
    for (const kind of [
      "uncertain_ingredient_match",
      "optional_ingredient",
      "missing_nutrition",
      "borrowed_nutrition",
      "composite_ingredient",
    ] as const) {
      for (const action of resolutionActionsForIssueKind(kind)) {
        expect(effectuated.has(action), `${kind} → ${action}`).toBe(true);
      }
    }
  });
});

describe("buildReviewAuditEntry (ADR 0122)", () => {
  it("bygger en validert 'applied'-hendelse fra en resolusjons-snapshot", () => {
    const entry = buildReviewAuditEntry(
      {
        issueId: "issue-1",
        action: "set_quantity",
        candidateId: "cand-1",
        structuredPayload: { displayQuantity: 2, displayUnit: "ss" },
        notes: "Tydeligere mengde",
      },
      "applied",
      { id: "11111111-1111-4111-8111-111111111111", now: TS },
    );
    expect(entry.event).toBe("applied");
    expect(entry.issueId).toBe("issue-1");
    expect(entry.candidateId).toBe("cand-1");
    expect(entry.action).toBe("set_quantity");
    expect(entry.structuredPayload).toEqual({ displayQuantity: 2, displayUnit: "ss" });
    expect(entry.recordedAt).toBe(TS);
    expect(ReviewResolutionAuditEntry.safeParse(entry).success).toBe(true);
  });

  it("utelater tomme/blanke fritekstfelt", () => {
    const entry = buildReviewAuditEntry(
      { issueId: "issue-2", action: "dismiss", candidateId: "   ", freeText: "  ", notes: "" },
      "undone",
      { id: "22222222-2222-4222-8222-222222222222", now: TS },
    );
    expect(entry.event).toBe("undone");
    expect(entry.candidateId).toBeUndefined();
    expect(entry.freeText).toBeUndefined();
    expect(entry.notes).toBeUndefined();
  });

  it("bevarer fritekst-snapshot for data-handlinger", () => {
    const entry = buildReviewAuditEntry(
      { issueId: "issue-3", action: "borrow_data", freeText: "ing-mvt-sitronsaft" },
      "applied",
      { id: "33333333-3333-4333-8333-333333333333", now: TS },
    );
    expect(entry.freeText).toBe("ing-mvt-sitronsaft");
  });

  it("avviser en ugyldig hendelse", () => {
    expect(() =>
      buildReviewAuditEntry({ issueId: "issue-4", action: "dismiss" }, "bogus" as never, {
        id: "44444444-4444-4444-8444-444444444444",
        now: TS,
      }),
    ).toThrow();
  });

  it("krever payload-snapshot for handlinger som effektuerer data (samme regel som ReviewResolution)", () => {
    // set_quantity/choose_match/link_subrecipe uten structuredPayload → ugyldig snapshot.
    expect(() =>
      buildReviewAuditEntry({ issueId: "issue-5", action: "set_quantity" }, "applied", {
        id: "55555555-5555-4555-8555-555555555555",
        now: TS,
      }),
    ).toThrow();
    // enter_data/borrow_data uten freeText → ugyldig snapshot.
    expect(() =>
      buildReviewAuditEntry({ issueId: "issue-6", action: "borrow_data" }, "undone", {
        id: "66666666-6666-4666-8666-666666666666",
        now: TS,
      }),
    ).toThrow();
    expect(
      ReviewResolutionAuditEntry.safeParse({
        id: "77777777-7777-4777-8777-777777777777",
        issueId: "issue-7",
        event: "applied",
        action: "choose_match",
        recordedAt: TS,
      }).success,
    ).toBe(false);
  });
});

describe("auditEntriesForIssue", () => {
  const make = (issueId: string, recordedAt: string, event: "applied" | "undone") =>
    ReviewResolutionAuditEntry.parse({
      id: `id-${issueId}-${recordedAt}`,
      issueId,
      event,
      action: "dismiss",
      recordedAt,
    });

  it("filtrerer på issue og sorterer nyeste først", () => {
    const entries = [
      make("issue-a", "2026-06-25T10:00:00.000Z", "applied"),
      make("issue-b", "2026-06-25T11:00:00.000Z", "applied"),
      make("issue-a", "2026-06-25T12:00:00.000Z", "undone"),
      make("issue-a", "2026-06-25T09:00:00.000Z", "applied"),
    ];
    const result = auditEntriesForIssue(entries, "issue-a");
    expect(result.map((e) => e.recordedAt)).toEqual([
      "2026-06-25T12:00:00.000Z",
      "2026-06-25T10:00:00.000Z",
      "2026-06-25T09:00:00.000Z",
    ]);
  });

  it("sorterer på instant, ikke leksikografisk (ulike offset)", () => {
    // 09:30Z = 09:30 UTC; 10:00+02:00 = 08:00 UTC (TIDLIGERE). Nyeste-først → 09:30Z skal komme først.
    const utcLater = ReviewResolutionAuditEntry.parse({
      id: "id-utc",
      issueId: "issue-x",
      event: "applied",
      action: "dismiss",
      recordedAt: "2026-06-25T09:30:00.000Z",
    });
    const offsetEarlier = ReviewResolutionAuditEntry.parse({
      id: "id-offset",
      issueId: "issue-x",
      event: "undone",
      action: "dismiss",
      recordedAt: "2026-06-25T10:00:00.000+02:00",
    });
    const result = auditEntriesForIssue([offsetEarlier, utcLater], "issue-x");
    expect(result.map((e) => e.id)).toEqual(["id-utc", "id-offset"]);
  });

  it("muterer ikke input-arrayen", () => {
    const entries = [
      make("issue-a", "2026-06-25T09:00:00.000Z", "applied"),
      make("issue-a", "2026-06-25T12:00:00.000Z", "undone"),
    ];
    const before = entries.map((e) => e.recordedAt);
    auditEntriesForIssue(entries, "issue-a");
    expect(entries.map((e) => e.recordedAt)).toEqual(before);
  });
});

describe("isSystemHandledDataGapIssue (ADR 0190)", () => {
  it("gjelder bare datahull som er advarsler", () => {
    expect(isSystemHandledDataGapIssue({ kind: "missing_environment", severity: "warning" })).toBe(
      true,
    );
    expect(isSystemHandledDataGapIssue({ kind: "missing_kcal_scaling", severity: "warning" })).toBe(
      true,
    );
    expect(isSystemHandledDataGapIssue({ kind: "missing_environment", severity: "blocker" })).toBe(
      false,
    );
    expect(isSystemHandledDataGapIssue({ kind: "ill_defined_quantity", severity: "warning" })).toBe(
      false,
    );
  });
});

describe("acceptsReviewDecision", () => {
  it("tar problemer mens oppskriften vurderes, og bare porsjoner og linjer uten mengde eller vekt etterpå (#674, #728, #582)", () => {
    expect(acceptsReviewDecision("needs_review", { kind: "ill_defined_quantity" })).toBe(true);
    expect(acceptsReviewDecision("published", { kind: "missing_servings" })).toBe(true);
    expect(acceptsReviewDecision("published", { kind: "ill_defined_quantity" })).toBe(true);
    expect(acceptsReviewDecision("published", { kind: "missing_weight" })).toBe(true);
    expect(acceptsReviewDecision("published", { kind: "unused_equipment" })).toBe(false);
    expect(acceptsReviewDecision("rejected", { kind: "missing_servings" })).toBe(false);
    expect(acceptsReviewDecision(undefined, { kind: "missing_servings" })).toBe(false);
  });
});

describe("et problem som er åpnet på nytt (#728)", () => {
  const decided = ReviewResolution.parse({
    id: "res-1",
    issueId: "issue-1",
    action: "set_quantity",
    structuredPayload: { displayQuantity: 10, displayUnit: "g" },
    createdAt: TS,
    updatedAt: TS,
  });
  const pending = (reopenedAt?: string) =>
    pendingReviewIssues(
      [
        ReviewIssue.parse({
          ...baseIssue,
          subjectType: "recipe_line",
          candidateId: "cand-1",
          linePosition: 0,
          ...(reopenedAt ? { context: { reopenedAt } } : {}),
        }),
      ],
      [decided],
    ).length === 1;

  it("må avgjøres igjen når beslutningen er eldre enn gjenåpningen", () => {
    expect(pending("2026-12-26T10:00:00.000Z")).toBe(true);
  });

  it("er avgjort når beslutningen er nyere, eller problemet aldri er åpnet på nytt", () => {
    expect(pending("2026-06-24T00:00:00.000Z")).toBe(false);
    expect(pending()).toBe(false);
  });
});

describe("et ingrediensvalg gjelder bare linjen det ble tatt for (#713)", () => {
  const issue = (ingredientId: string, sourceLines?: string[]) =>
    ReviewIssue.parse({
      id: "issue-c-uncertain_ingredient_match-line2",
      kind: "uncertain_ingredient_match",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "c",
      ingredientId,
      linePosition: 2,
      explanation: "Usikker.",
      ...(sourceLines ? { context: { sourceLines } } : {}),
      detectedAt: TS,
    });
  const confirmed = ReviewResolution.parse({
    id: "res-1",
    issueId: "issue-c-uncertain_ingredient_match-line2",
    action: "choose_match",
    structuredPayload: matchChoicePayload("ing-loff", {
      ingredientId: "ing-loff",
      sourceLines: ["2–3 slices bread"],
    }),
    createdAt: TS,
    updatedAt: TS,
  });
  const pending = (item: ReviewIssue, resolution = confirmed) =>
    pendingReviewIssues([item], [resolution]).length === 1;

  it("samme linje er avgjort, også når problemet er eldre enn kildelinjene i konteksten", () => {
    expect(pending(issue("ing-loff", ["2–3 slices bread"]))).toBe(false);
    expect(pending(issue("ing-loff"))).toBe(false);
  });

  it("en annen ingrediens eller en annen kildelinje må vurderes på nytt", () => {
    expect(pending(issue("ing-smor", ["2–3 slices bread"]))).toBe(true);
    expect(pending(issue("ing-loff", ["1 bagel"]))).toBe(true);
  });

  it("et valg lagret før linjen ble tatt med, gjelder som før", () => {
    const old = { ...confirmed, structuredPayload: { matchedIngredientId: "ing-loff" } };
    expect(pending(issue("ing-smor"), old)).toBe(false);
  });
});

describe("carryOverReopenedIssues (#919, #924)", () => {
  const REOPENED = "2026-12-28T21:00:00.000Z";
  const crumbs = { ingredientId: "ing-brodsmuler", sourceLines: ["1 cup breadcrumbs"] };
  const oil = { ingredientId: "ing-olje", sourceLines: ["2 tablespoons oil"] };
  const issue = (status: "open" | "resolved", context: Record<string, unknown>) =>
    ReviewIssue.parse({
      ...baseIssue,
      kind: "uncertain_coating",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 0,
      ingredientId: crumbs.ingredientId,
      status,
      context: { lines: [crumbs, oil], ...context },
    });
  const reopened = issue("open", { reopenedAt: REOPENED });
  const carry = (
    previous: ReviewIssue,
    {
      detected = [],
      lines = [crumbs, oil],
      refetched,
    }: Partial<{
      detected: ReviewIssue[];
      lines: (typeof crumbs)[];
      refetched: string;
    }> = {},
  ) => carryOverReopenedIssues([previous], detected, lines, refetched);

  it("bærer spørsmålet videre til det er besvart", () => {
    expect(carry(reopened)).toEqual([reopened]);
    expect(carry(issue("resolved", { reopenedAt: REOPENED }))).toEqual([]);
    // Et vanlig spørsmål som kjøringen ikke finner lenger, er løst av seg selv.
    expect(carry(issue("open", {}))).toEqual([]);
  });

  it("dobler ikke et spørsmål kjøringen finner selv, og gjelder ikke etter ny lesing av kilden", () => {
    expect(carry(reopened, { detected: [reopened] })).toEqual([]);
    expect(carry(reopened, { detected: [{ ...reopened, id: "issue-2" }] })).toEqual([]);
    expect(carry(reopened, { refetched: "2026-12-29T00:00:00.000Z" })).toEqual([]);
    expect(carry(reopened, { refetched: "2026-12-27T00:00:00.000Z" })).toEqual([reopened]);
  });

  it("finner kjøringen spørsmålet selv, er den gamle avgjørelsen fortsatt vraket", () => {
    const EARLIER = "2026-12-28T20:00:00.000Z";
    const LATER = "2026-12-28T22:00:00.000Z";
    const found = (context: Record<string, unknown> = {}) =>
      inheritReopenedAt([issue("open", context)], [reopened])[0]!;
    expect(decidedBeforeReopening({ updatedAt: EARLIER }, found())).toBe(true);
    expect(decidedBeforeReopening({ updatedAt: LATER }, found())).toBe(false);
    // Det seneste tidspunktet gjelder, og et annet spørsmål arver ingenting.
    expect(found({ reopenedAt: LATER }).context?.["reopenedAt"]).toBe(LATER);
    expect(found({ reopenedAt: EARLIER }).context?.["reopenedAt"]).toBe(REOPENED);
    const other = { ...issue("open", {}), id: "issue-2" };
    expect(inheritReopenedAt([other], [reopened])).toEqual([other]);
    // Samme id, men en annen ingrediens har overtatt linjen (#943).
    const moved = { ...issue("open", {}), ingredientId: oil.ingredientId };
    expect(inheritReopenedAt([moved], [reopened])).toEqual([moved]);
  });

  it("følger linjen når den er flyttet, og blir stående når den er borte", () => {
    expect(carry(reopened, { lines: [oil, crumbs] })).toMatchObject([
      { linePosition: 1, context: { lines: [oil, crumbs] } },
    ]);
    expect(carry(reopened, { lines: [oil] })).toEqual([reopened]);
  });
});
