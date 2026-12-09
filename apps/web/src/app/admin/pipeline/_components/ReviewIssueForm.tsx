"use client";

import { useActionState, useState } from "react";
import {
  UnspecifiedQuantityNote,
  valueBasesForDimension,
  valueUnitsForDimension,
  type ReviewIssue,
  type ReviewIssueKind,
  type ReviewResolutionAction,
  type ScoreDimension,
} from "@etisk-mat/domain";
import type { CanonicalIngredientOption } from "@/data/published-ingredients";
import { reviewIssueExplanationText } from "@/data/review-issue-name";
import type { ScoreChange } from "@/data/review-preview";
import { previewIssueResolution, resolveIssue, type PreviewActionState } from "../actions";
import { FormBusyIndicator } from "../../_components/FormBusyIndicator";

/** Visningsenheter admin kan velge ved «sett mengde» (CLAUDE.md: tillatte enheter). */
const DISPLAY_UNITS = ["g", "ml", "ts", "ss", "stk"] as const;

/** Brukerrettede etiketter for handlingene admin kan velge (dagligdags norsk, ingen sjargong). */
const RESOLUTION_ACTION_OPTION_LABEL: Record<ReviewResolutionAction, string> = {
  set_quantity: "Sett riktig mengde",
  accept_unspecified: "Godta uten mengde (f.eks. «etter smak»)",
  remove: "Fjern den fra oppskriften",
  dismiss: "Ikke et problem – avvis",
  requeue: "La systemet ordne det (settes opp på nytt)",
  choose_match: "Velg riktig ingrediens",
  enter_data: "Legg inn tallet selv (med kilde)",
  borrow_data: "Lån næring fra en lignende ingrediens",
  incorporate_subrecipe: "Send inn underoppskriften",
  link_subrecipe: "Koble til en eksisterende oppskrift",
  edit_steps: "Skriv om fremgangsmåten selv",
};

/**
 * Ærlig «hva gjør dette?»-hint per handling (repo-eier-tilbakemelding): hva som skjer når
 * beslutningen lagres, i klartekst – så admin aldri tror et notat alene endrer oppskriften.
 */
const ACTION_EFFECT_HINT: Record<ReviewResolutionAction, string> = {
  set_quantity:
    "Mengden legges inn i oppskriften ved neste gjennomkjøring – visningen øverst oppdateres med en gang du lagrer.",
  accept_unspecified:
    "Ingrediensen står i oppskriften uten mengde, med teksten du velger, og regnes ikke med i skårene. Gjelder fra neste gjennomkjøring.",
  remove:
    "Dette fjernes fra oppskriften ved neste gjennomkjøring – visningen øverst oppdateres med en gang du lagrer.",
  dismiss: "Endrer ikke oppskriften – bekrefter bare at punktet er vurdert og ikke er et problem.",
  requeue:
    "Systemet setter opp oppskriften på nytt ved neste gjennomkjøring. Skriv gjerne en beskjed under om hva som bør bli bedre.",
  choose_match:
    "Linjen kobles til ingrediensen du velger, og næring/pris/skårer beregnes på nytt ved neste gjennomkjøring.",
  enter_data:
    "Tallet lagres som kildebelagt data, og skårene beregnes på nytt ved neste gjennomkjøring.",
  borrow_data:
    "Næringen lånes inn tydelig merket (med lavere sikkerhet), og skårene beregnes på nytt ved neste gjennomkjøring.",
  incorporate_subrecipe: "Underoppskriften legges i innboksen og tas inn som en egen rett.",
  link_subrecipe:
    "Linjen kobles til underoppskriften, og skårene beregnes fra dens råvarer ved neste gjennomkjøring.",
  edit_steps:
    "Fremgangsmåten din tas i bruk ved neste gjennomkjøring – visningen øverst oppdateres med en gang du lagrer.",
};

/** Skåringsdimensjonen et «mangler data»-issue gjelder (styrer enhets-/grunnlagsvalgene for enter_data). */
const DIMENSION_BY_MISSING_KIND: Partial<Record<ReviewIssueKind, ScoreDimension>> = {
  missing_environment: "environment",
  missing_price: "price",
  missing_welfare: "welfare",
  missing_nutrition: "health",
};

const INITIAL_PREVIEW: PreviewActionState = { ok: false };

/**
 * Forrige beslutning for problemet (fra audit-loggen, ADR 0122) – brukes til å forhåndsutfylle
 * skjemaet når admin GJENÅPNER et avgjort kort, så hun slipper å starte på nytt (ADR 0160).
 */
export interface PreviousResolutionInput {
  action: ReviewResolutionAction;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
  notes?: string;
}

function previousString(previous: PreviousResolutionInput | undefined, key: string): string {
  const value = previous?.structuredPayload?.[key];
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function previousList(previous: PreviousResolutionInput | undefined, key: string): string {
  const value = previous?.structuredPayload?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").join("\n")
    : "";
}

/** Formaterer en skårverdi (én desimal) eller «–» når dimensjonen ikke er vurdert. */
function formatScoreValue(value: number | null): string {
  return value === null ? "–" : value.toLocaleString("nb-NO", { maximumFractionDigits: 1 });
}

/** Én rad i skår-diffen: dimensjon, før → etter, med retningsfarge. */
function ScoreChangeRow({ change }: { change: ScoreChange }) {
  const delta =
    change.before !== null && change.after !== null ? change.after - change.before : null;
  const tone =
    delta === null || Math.abs(delta) < 0.05
      ? "text-gray-600"
      : delta > 0
        ? "text-green-700"
        : "text-red-700";
  return (
    <li className="flex items-baseline justify-between gap-2">
      <span className="text-gray-700">{change.label}</span>
      <span className={`font-medium ${tone}`}>
        {formatScoreValue(change.before)} → {formatScoreValue(change.after)}
        {delta !== null && Math.abs(delta) >= 0.05 ? (
          <span className="ml-1 text-xs">
            ({delta > 0 ? "+" : ""}
            {delta.toLocaleString("nb-NO", { maximumFractionDigits: 1 })})
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** Panelet som viser den deterministiske før/etter-effekten av den valgte handlingen (ADR 0149). */
function PreviewPanel({ state, pending }: { state: PreviewActionState; pending: boolean }) {
  if (pending) {
    return <p className="mt-3 text-sm text-gray-500">Beregner forhåndsvisning …</p>;
  }
  if (!state.ok) {
    return state.error ? (
      <p className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        {state.error}
      </p>
    ) : null;
  }
  const preview = state.preview;
  if (!preview) return null;
  const hasRecipeChange =
    preview.ingredientChanges.length > 0 ||
    preview.equipmentRemoved.length > 0 ||
    preview.equipmentAdded.length > 0 ||
    preview.stepsChanged;
  return (
    <div className="mt-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
      <p className="font-medium text-gray-900">Slik blir resultatet</p>
      {!preview.applied ? (
        <p className="mt-1 text-amber-800">
          Handlingen ville ikke tatt: {preview.reason ?? "ugyldig for dette problemet."}
        </p>
      ) : null}
      {preview.warning ? <p className="mt-1 text-amber-800">⚠ {preview.warning}</p> : null}

      {preview.ingredientChanges.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-medium text-gray-700">Ingredienser</p>
          <ul className="mt-1 space-y-0.5 text-gray-800">
            {preview.ingredientChanges.map((change, i) => (
              <li key={i}>
                {change.kind === "changed" ? (
                  <>
                    <span className="text-gray-500 line-through">{change.before}</span>{" "}
                    <span aria-hidden>→</span> <span>{change.after}</span>
                  </>
                ) : change.kind === "removed" ? (
                  <span>
                    Fjernes: <span className="text-gray-500 line-through">{change.before}</span>
                  </span>
                ) : (
                  <span>Legges til: {change.after}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {preview.equipmentRemoved.length > 0 ? (
        <p className="mt-2 text-gray-800">Utstyr fjernes: {preview.equipmentRemoved.join(", ")}</p>
      ) : null}
      {preview.equipmentAdded.length > 0 ? (
        <p className="mt-2 text-gray-800">Utstyr legges til: {preview.equipmentAdded.join(", ")}</p>
      ) : null}
      {preview.stepsChanged ? (
        <p className="mt-2 text-gray-800">Fremgangsmåten skrives om.</p>
      ) : null}

      {preview.scoreChanges && preview.scoreChanges.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-medium text-gray-700">Skårer (grovt estimat)</p>
          <ul className="mt-1 space-y-0.5">
            {preview.scoreChanges.map((change) => (
              <ScoreChangeRow key={change.dimension} change={change} />
            ))}
          </ul>
        </div>
      ) : null}

      {preview.applied && !hasRecipeChange && !preview.scoreChanges ? (
        <p className="mt-2 text-gray-600">Ingen synlig endring på oppskriften.</p>
      ) : null}
      {preview.note ? <p className="mt-2 text-xs text-gray-600">{preview.note}</p> : null}
      <p className="mt-2 text-xs text-gray-500">
        Forhåndsvisning – ingenting er lagret ennå. Skårene beregnes deterministisk, som på
        oppskriftssiden.
      </p>
    </div>
  );
}

/**
 * Innmaten i et ÅPENT problemkort (ADR 0160): forklaringen på problemet + skjemaet for å avgi en
 * beslutning. Kun feltene for den valgte handlingen vises, og et tydelig «beskjed til systemet»-felt
 * følger alle handlinger (beskjeden når agentene ved neste kjøring, ADR 0160). Gjenåpnede kort
 * forhåndsutfylles fra forrige beslutning (`previous`), så admin slipper å starte på nytt.
 */
export function ReviewIssueForm({
  candidateId,
  issue,
  actions,
  ingredientOptions,
  ingredientName,
  previous,
}: {
  candidateId: string;
  issue: ReviewIssue;
  /** Handlingene apply-laget faktisk effektuerer for issue-typen + kandidat-statusen (regnet server-side). */
  actions: ReviewResolutionAction[];
  /** Kanonisk ingrediens-korpus (id/navn) for `choose_match`-autocomplete. */
  ingredientOptions: CanonicalIngredientOption[];
  /** Ingrediensnavn (om linjen kan navngis) – gjør forklaringen navngitt i stedet for «linje N». */
  ingredientName?: string;
  /** Forrige beslutning (fra audit-loggen) – forhåndsutfyller skjemaet ved gjenåpning. */
  previous?: PreviousResolutionInput;
}) {
  const [previewState, previewAction, previewPending] = useActionState(
    previewIssueResolution,
    INITIAL_PREVIEW,
  );
  // Forhåndsvisningen gjelder ØYEBLIKKET admin klikket «Forhåndsvis effekt». Endrer admin handling eller
  // et payload-felt etterpå, kan den viste effekten beskrive gammel input mens «Lagre beslutning» poster
  // den nye – da må preview-panelet skjules til admin forhåndsviser på nytt (Codex P2). `stale` settes ved
  // enhver feltendring i skjemaet og nullstilles idet en ny forhåndsvisning startes.
  const [stale, setStale] = useState(false);
  // Forhåndsvalgt handling: forrige beslutning (ved gjenåpning) når den fortsatt er tilgjengelig.
  const defaultAction =
    previous && actions.includes(previous.action) ? previous.action : actions[0]!;
  const [selectedAction, setSelectedAction] = useState<ReviewResolutionAction>(defaultAction);
  const hadResult = previewState.ok || previewState.error !== undefined;
  // Forhåndsfylt underoppskrift-id fra detektorens tittelmatch (ADR 0121), om noen.
  const matchedRecipeId =
    typeof issue.context?.["matchedRecipeId"] === "string" ? issue.context["matchedRecipeId"] : "";
  // Hvilken dimensjon hullet gjelder (avgjør hvilke enheter/grunnlag admin kan velge).
  const enterDataDimension = DIMENSION_BY_MISSING_KIND[issue.kind];
  // Forhåndsutfylling gjelder kun feltene til handlingen den forrige beslutningen hadde – ellers
  // ville f.eks. et borrow_data-freeText lekke inn i enter_data-kildeutdraget.
  const prefillFor = (action: ReviewResolutionAction): PreviousResolutionInput | undefined =>
    previous?.action === action ? previous : undefined;

  return (
    <form
      action={resolveIssue}
      onChange={() => {
        if (!stale) setStale(true);
      }}
    >
      <input type="hidden" name="candidateId" value={candidateId} />
      <input type="hidden" name="issueId" value={issue.id} />
      {/* Vis den delte lasteindikatoren mens beslutningen lagres / effekten forhåndsvises. */}
      <FormBusyIndicator />
      <p className="text-sm text-gray-700">{reviewIssueExplanationText(issue, ingredientName)}</p>
      {issue.agentSuggestion ? (
        <p className="mt-1 text-xs text-gray-500">Forslag: {issue.agentSuggestion}</p>
      ) : null}

      <label className="mt-3 block text-sm font-medium text-gray-900">Hva vil du gjøre?</label>
      <select
        name="action"
        defaultValue={defaultAction}
        onChange={(event) => setSelectedAction(event.target.value as ReviewResolutionAction)}
        className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
      >
        {actions.map((action) => (
          <option key={action} value={action}>
            {RESOLUTION_ACTION_OPTION_LABEL[action]}
          </option>
        ))}
      </select>
      {/* Ærlig «hva gjør dette?»-hint (repo-eier-tilbakemelding): et notat alene endrer aldri noe. */}
      <p className="mt-1 text-xs text-gray-500">{ACTION_EFFECT_HINT[selectedAction]}</p>

      {selectedAction === "accept_unspecified" ? (
        <label className="mt-3 block text-xs text-gray-600">
          Vis som
          <select
            name="unspecifiedNote"
            defaultValue={previousString(prefillFor("accept_unspecified"), "note")}
            className="ml-2 rounded border border-gray-300 px-2 py-1 text-sm"
          >
            <option value="">Som den står</option>
            {UnspecifiedQuantityNote.options.map((note) => (
              <option key={note} value={note}>
                {note}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {selectedAction === "set_quantity" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Riktig mengde</legend>
          <div className="flex flex-wrap gap-2">
            <input
              type="number"
              name="displayQuantity"
              step="any"
              min="0"
              placeholder="Mengde"
              defaultValue={previousString(prefillFor("set_quantity"), "displayQuantity")}
              className="w-28 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <select
              name="displayUnit"
              defaultValue={previousString(prefillFor("set_quantity"), "displayUnit") || "g"}
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              {DISPLAY_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
            <input
              type="text"
              name="note"
              placeholder="Notat (valgfritt, f.eks. «finhakket»)"
              defaultValue={previousString(prefillFor("set_quantity"), "note")}
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <p className="mt-1 text-xs text-gray-500">
            For stk: oppgi mengde i stk – kanonisk vekt hentes fra ingrediensen.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "edit_steps" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Ny fremgangsmåte</legend>
          <textarea
            name="steps"
            rows={6}
            placeholder={"Ett steg per linje, i riktig rekkefølge:\n1. …\n2. …"}
            defaultValue={previousList(prefillFor("edit_steps"), "steps")}
            className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Hele fremgangsmåten skrives på nytt (ett steg per linje). De veiledede stegene lages på
            nytt fra denne ved neste gjennomkjøring.
          </p>
          <label className="mt-2 block text-xs font-medium text-gray-700">
            Utstyrsliste (valgfritt – ett utstyr per linje)
          </label>
          <textarea
            name="equipment"
            rows={3}
            placeholder={"La stå tomt for å beholde dagens utstyrsliste.\nkjele\nbolle"}
            defaultValue={previousList(prefillFor("edit_steps"), "equipment")}
            className="mt-1 w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Fylles ut hvis utstyrslista skal endres – f.eks. for å legge til utstyr som brukes i et
            steg men mangler på lista. Tomt felt = uendret liste.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "enter_data" && enterDataDimension ? (
        <fieldset className="mt-3 space-y-2 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Tallet og kilden</legend>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Kildeutdrag (rå tekst med tallet) <span className="text-red-600">*</span>
            </label>
            <textarea
              name="freeText"
              rows={2}
              placeholder="Lim inn setningen fra kilden, f.eks. «Klimaavtrykk: 2,5 kg CO₂e per kg»"
              defaultValue={prefillFor("enter_data")?.freeText ?? ""}
              className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="number"
              name="value"
              step="any"
              placeholder="Tallverdi"
              defaultValue={previousString(prefillFor("enter_data"), "value")}
              className="w-28 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <select
              name="valueUnit"
              defaultValue={
                previousString(prefillFor("enter_data"), "valueUnit") ||
                valueUnitsForDimension(enterDataDimension)[0]
              }
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              {valueUnitsForDimension(enterDataDimension).map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
            <select
              name="valueBasis"
              defaultValue={
                previousString(prefillFor("enter_data"), "valueBasis") ||
                valueBasesForDimension(enterDataDimension)[0]
              }
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              {valueBasesForDimension(enterDataDimension).map((basis) => (
                <option key={basis} value={basis}>
                  {basis}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              name="sourceTitle"
              placeholder="Kildetittel *"
              defaultValue={previousString(prefillFor("enter_data"), "sourceTitle")}
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <input
              type="url"
              name="sourceUrl"
              placeholder="Kilde-URL (valgfri, https://…)"
              defaultValue={previousString(prefillFor("enter_data"), "sourceUrl")}
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <p className="text-xs text-gray-500">
            Tallet kryssjekkes mot kildeutdraget; avviker de, lagres beviset med en tydelig
            advarsel.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "borrow_data" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Hvem skal det lånes fra?</legend>
          <input
            type="text"
            name="borrowSourceId"
            placeholder="Ingrediens-id å låne næring fra (f.eks. «ing-storfe»)"
            defaultValue={prefillFor("borrow_data")?.freeText ?? ""}
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Næringen kopieres fra den oppgitte ingrediensen med LAVERE confidence og «lånt»-merking.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "choose_match" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Riktig ingrediens</legend>
          <input
            type="text"
            name="matchedIngredientId"
            list={`canon-ingredients-${issue.id}`}
            placeholder="Søk på navn eller id (f.eks. «Løk» / «ing-mvt-lok»)"
            defaultValue={previousString(prefillFor("choose_match"), "matchedIngredientId")}
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <datalist id={`canon-ingredients-${issue.id}`}>
            {ingredientOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </datalist>
          <p className="mt-1 text-xs text-gray-500">
            Begynn å skrive for å søke i ingrediens-korpuset (Matvaretabellen + utkast), eller lim
            inn en id direkte. Linjen knyttes til den valgte kanoniske ingrediensen, og kandidaten
            re-skåres mot dens næring/miljø/pris/velferd.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "incorporate_subrecipe" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Underoppskriften</legend>
          <textarea
            name="freeText"
            rows={6}
            placeholder={"Lim inn underoppskriften (tittel + ingredienser + fremgangsmåte)…"}
            defaultValue={prefillFor("incorporate_subrecipe")?.freeText ?? ""}
            className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Underoppskriften legges i oppskrifts-innboksen og tas inn gjennom pipelinen som en egen
            rett.
          </p>
        </fieldset>
      ) : null}

      {selectedAction === "link_subrecipe" ? (
        <fieldset className="mt-3 rounded border border-gray-200 bg-white/60 p-3">
          <legend className="px-1 text-xs text-gray-500">Hvilken oppskrift?</legend>
          <input
            type="text"
            name="subRecipeId"
            defaultValue={
              previousString(prefillFor("link_subrecipe"), "subRecipeId") || matchedRecipeId
            }
            placeholder="Oppskrifts-id for underoppskriften (f.eks. «recipe-pesto»)"
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            {matchedRecipeId
              ? "Forhåndsfylt med oppskriften linjens navn matcher. Bekreft, eller lim inn en annen oppskrifts-id."
              : "Lim inn id-en til den publiserte underoppskriften."}{" "}
            Linjen kobles til underoppskriften, og kandidaten re-skåres fra dens underliggende
            råvarer (massevektet).
          </p>
        </fieldset>
      ) : null}

      {/* Beskjed til agentene ved neste kjøring (ADR 0160): følger ALLE handlinger, og kan stå alene
          sammen med «La systemet ordne det». Lagres på beslutningen og flettes inn i promptene. */}
      <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
        <label htmlFor={`notes-${issue.id}`} className="block text-sm font-medium text-gray-900">
          Beskjed til systemet (valgfritt)
        </label>
        <textarea
          id={`notes-${issue.id}`}
          name="notes"
          rows={2}
          defaultValue={previous?.notes ?? ""}
          className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
          placeholder="Skriv med egne ord hva som bør bli bedre, f.eks. «Del løken i tynnere skiver og nevn bollen i steg 2» …"
        />
        <p className="mt-1 text-xs text-gray-600">
          Beskjeden følger med når oppskriften settes opp på nytt, og systemet tar hensyn til den.
          Vil du BARE gi en beskjed, velger du «La systemet ordne det» over og lagrer.
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700"
        >
          Lagre beslutning
        </button>
        <button
          type="submit"
          formAction={previewAction}
          onClick={() => setStale(false)}
          disabled={previewPending}
          className="rounded border border-blue-300 px-3 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-60"
        >
          {previewPending ? "Beregner …" : "Forhåndsvis effekt"}
        </button>
      </div>

      {stale && hadResult ? (
        <p className="mt-3 text-xs text-gray-500">
          Feltene er endret – klikk «Forhåndsvis effekt» på nytt for oppdatert resultat.
        </p>
      ) : (
        <PreviewPanel state={previewState} pending={previewPending} />
      )}
    </form>
  );
}
