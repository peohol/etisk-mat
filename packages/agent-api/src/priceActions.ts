import { z } from "zod";
import type { AgentRole } from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, Caller } from "./ports";

/**
 * Pris i agentflyten (ADR 0177, trinn A del 2). Agenten søker selv i Kassalapp (synonymer, stavemåter,
 * produktnavn), vurderer kandidatene og velger varer med strekkode. Koden henter de valgte varene på
 * nytt fra Kassalapp, regner ut kr/kg og «typisk spenn» deterministisk, og lagrer resultatet som en ny,
 * uforanderlig prisversjon i databasen. Agenten oppgir aldri tall selv (prinsipp 9).
 *
 * Oppslaget (`lookupKey`) er 1–10 strekkoder skilt med komma. Den første er hovedvaren (hverdagsvaren
 * prisen skal stå for); resten er sammenlignbare hverdagsvarer som gir «typisk spenn».
 */

export const PRICE_LOOKUP_MAX_EANS = 10;
const EAN_PATTERN = /^\d{8,14}$/;

/** Tolker et prisoppslag til strekkoder, eller null når formatet er ugyldig. */
export function parsePriceLookupKey(lookupKey: string): string[] | null {
  const eans = lookupKey
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (eans.length === 0 || eans.length > PRICE_LOOKUP_MAX_EANS) return null;
  if (!eans.every((ean) => EAN_PATTERN.test(ean))) return null;
  if (new Set(eans).size !== eans.length) return null;
  return eans;
}

/** Forklaring til gap_options for pris, der valgene ikke er en fast liste. */
export const PRICE_GAP_OPTIONS_NOTE = {
  howTo:
    "Pris har ingen fast liste. Søk med price_candidates (prøv synonymer, stavemåter og produktnavn), velg en representativ hverdagsvare og gi strekkoden som lookupKey. Legg gjerne til opptil 9 sammenlignbare hverdagsvarer etter komma for «typisk spenn», f.eks. «7038010000737,7311041013663». Koden henter varene på nytt og regner ut prisen; du oppgir aldri tall.",
};

export interface PriceCandidate {
  ean: string | null;
  name: string;
  brand: string | null;
  store: string | null;
  packageWeight: number | null;
  packageUnit: string | null;
  packagePriceNok: number | null;
  /** Utregnet av koden; null når varen ikke kan regnes om til kr/kg (se `notConvertibleReason`). */
  nokPerKg: number | null;
  notConvertibleReason: string | null;
  /** Kjennetegn som tyder på at varen ikke er en vanlig hverdagsvare (økologisk, barnemat …). */
  flags: string[];
  url: string | null;
}

export type PriceSearchOutcome =
  | {
      ok: true;
      ingredient: { id: string; slug: string; name: string };
      candidates: PriceCandidate[];
    }
  | { ok: false; code: "not_found" | "unavailable" | "ineligible" | "error"; message: string };

export type PriceUpdateOutcome =
  | { ok: true; stored: number; summary: string }
  | {
      ok: false;
      code:
        "not_found" | "already_covered" | "unavailable" | "ineligible" | "invalid_lookup" | "error";
      message: string;
    };

/** Prisoppslag og ny prisversjon. Implementeres i web-appen, der Kassalapp-nøkkelen og databasen er. */
export interface PricePort {
  /** Slår opp ingrediensen (id eller slug) som prisarbeidet gjelder. */
  findIngredient(key: string): Promise<{ id: string; slug: string; name: string } | null>;
  searchCandidates(input: { ingredient: string; query: string }): Promise<PriceSearchOutcome>;
  /**
   * Legger inn en ny prisversjon for en ingrediens som allerede har pris (oppdatering). Hull fylles med
   * fill_gap; begge går gjennom samme utregning og lagring.
   */
  storeNewVersion(input: {
    ingredientId: string;
    lookupKey: string;
    rationale: string;
    createdBy: string;
  }): Promise<PriceUpdateOutcome>;
}

const ok = (data: unknown): ActionResult => ({ ok: true, data });
const fail = (code: string, message: string): ActionResult => ({ ok: false, code, message });

function pricePortOrFail(ports: AgentApiPorts): PricePort | ActionResult {
  return ports.prices ?? fail("unavailable", "Prisoppslag er ikke tilgjengelig her.");
}

function isPort(value: PricePort | ActionResult): value is PricePort {
  return !("ok" in value);
}

const Ingredient = z.string().trim().min(1).max(200);

export const PRICE_ACTIONS: ActionDefinition[] = [
  {
    name: "price_candidates",
    description:
      "Søk i Kassalapp etter varer for en ingrediens (id eller slug). Prøv flere søkeord: synonymer, stavemåter, produktnavn og pakningsstørrelser. Du får strekkode, pakning, pakkepris og kodens utregnede kr/kg per vare, og flagg for varer som ikke er vanlige hverdagsvarer. Bruk strekkoden som lookupKey i fill_gap (pris) eller update_price.",
    // Bruker nettappens Kassalapp-nøkkel, så bare roller som faktisk arbeider med innhold får søke.
    roles: ["kunnskap", "kontroll", "koordinator"] satisfies AgentRole[],
    input: z.object({ ingredient: Ingredient, query: z.string().trim().min(2).max(100) }).strict(),
    handler: async (ports: AgentApiPorts, _caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, query } = input as { ingredient: string; query: string };
      const result = await port.searchCandidates({ ingredient, query });
      return result.ok
        ? ok({ ingredient: result.ingredient, query, candidates: result.candidates })
        : fail(result.code, result.message);
    },
  },
  {
    name: "update_price",
    description:
      "Legg inn en ny prisversjon for en ingrediens som allerede har pris (f.eks. når prisen er utdatert eller feil vare var valgt). Samme lookupKey-format som fill_gap for pris. Den gamle versjonen beholdes i historikken, og en uavhengig kontrollør får en kontrolloppgave. Hull uten pris fyller du med fill_gap.",
    roles: ["kunnskap", "koordinator"],
    input: z
      .object({
        ingredient: Ingredient,
        lookupKey: z.string().trim().min(1).max(200),
        rationale: z.string().trim().min(10).max(2000),
      })
      .strict(),
    handler: async (ports: AgentApiPorts, caller: Caller, input: unknown) => {
      const port = pricePortOrFail(ports);
      if (!isPort(port)) return port;
      const { ingredient, lookupKey, rationale } = input as {
        ingredient: string;
        lookupKey: string;
        rationale: string;
      };
      if (!parsePriceLookupKey(lookupKey)) {
        return fail(
          "invalid_lookup",
          "lookupKey må være 1–10 ulike strekkoder (8–14 sifre) skilt med komma. Den første er hovedvaren.",
        );
      }
      const target = await port.findIngredient(ingredient);
      if (!target) return fail("not_found", "Fant ikke ingrediensen.");
      // Én prisendring til kontroll om gangen: kontrolloppgaven deles per ingrediens og dimensjon, så en
      // ny versjon før forrige er kontrollert ville ellers stått ukontrollert.
      const activeReviews = await ports.queue.list({
        statuses: ["pending", "claimed", "blocked"],
        kinds: ["quality_check"],
        limit: 200,
      });
      if (
        activeReviews.some((task) => task.subjectId === target.id && task.subjectDetail === "price")
      ) {
        return fail(
          "review_pending",
          "Forrige prisendring for denne ingrediensen venter på kontroll. Vent til kontrollen er ferdig, og prøv igjen.",
        );
      }
      const stored = await port.storeNewVersion({
        ingredientId: target.id,
        lookupKey,
        rationale,
        createdBy: caller.label,
      });
      if (!stored.ok) return fail(stored.code, stored.message);
      // Samme uavhengige kontroll som fill_gap: review_fill kan trekke tilbake nettopp denne versjonen.
      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: target.id,
        subjectDetail: "price",
        payload: { filledBy: caller.label, dimension: "price", lookupKey, rationale, update: true },
        priority: 0,
        createdBy: caller.label,
      });
      return ok({
        stored: stored.stored,
        summary: stored.summary,
        qualityCheckTaskId: review.task.id,
      });
    },
  },
];
