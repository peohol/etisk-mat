"use client";

import { useActionState, useState } from "react";
import {
  valueBasesForDimension,
  valueUnitsForDimension,
  type ReviewIssue,
  type ReviewIssueKind,
  type ReviewResolutionAction,
  type ScoreDimension,
} from "@etisk-mat/domain";
import type { CanonicalIngredientOption } from "@/data/published-ingredients";
import { reviewIssueHeadline, reviewIssueExplanationText } from "@/data/review-issue-name";
import type { ScoreChange } from "@/data/review-preview";
import { previewIssueResolution, resolveIssue, type PreviewActionState } from "../actions";

/** Visningsenheter admin kan velge ved «sett mengde» (CLAUDE.md: tillatte enheter). */
const DISPLAY_UNITS = ["g", "ml", "ts", "ss", "stk"] as const;

const ISSUE_SEVERITY_TONE: Record<string, string> = {
  blocker: "bg-red-100 text-red-800",
  warning: "bg-amber-100 text-amber-800",
};

/** Brukerrettede etiketter for resolusjons-handlingene admin kan velge (norsk bokmål). */
const RESOLUTION_ACTION_OPTION_LABEL: Record<ReviewResolutionAction, string> = {
  set_quantity: "Sett mengde",
  remove: "Fjern (linjen/utstyret)",
  dismiss: "Avvis (ingen endring)",
  requeue: "Kjør gjennom pipelinen på nytt",
  choose_match: "Velg match",
  enter_data: "Legg inn data",
  borrow_data: "Lån data",
  incorporate_subrecipe: "Flett inn underoppskrift",
  link_subrecipe: "Koble til underoppskrift",
  edit_steps: "Rett steg",
};

/**
 * Endrer handlingen faktisk oppskriften ved neste kjøring? «Avvis» gjør det ikke (den bekrefter bare at
 * problemet er vurdert), og et notat alene endrer aldri noe. Brukes til en ærlig «vil dette gi endring?»-
 * hint (repo-eier-tilbakemelding), så admin ikke tror at et notat er nok.
 */
const ACTION_CHANGES_RECIPE: Record<ReviewResolutionAction, boolean> = {
  set_quantity: true,
  remove: true,
  dismiss: false,
  requeue: true,
  choose_match: true,
  enter_data: true,
  borrow_data: true,
  incorporate_subrecipe: true,
  link_subrecipe: true,
  edit_steps: true,
};

/** Skåringsdimensjonen et «mangler data»-issue gjelder (styrer enhets-/grunnlagsvalgene for enter_data). */
const DIMENSION_BY_MISSING_KIND: Partial<Record<ReviewIssueKind, ScoreDimension>> = {
  missing_environment: "environment",
  missing_price: "price",
  missing_welfare: "welfare",
  missing_nutrition: "health",
};

const INITIAL_PREVIEW: PreviewActionState = { ok: false };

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
        <p className="mt-2 text-gray-800">
          Utstyr fjernes: {preview.equipmentRemoved.join(", ")}
        </p>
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

/** Skjema for å avgi en beslutning om ett åpent review-problem, med en «Forhåndsvis effekt»-knapp. */
export function ReviewIssueForm({
  candidateId,
  issue,
  actions,
  ingredientOptions,
  ingredientName,
}: {
  candidateId: string;
  issue: ReviewIssue;
  /** Handlingene apply-laget faktisk effektuerer for issue-typen + kandidat-statusen (regnet server-side). */
  actions: ReviewResolutionAction[];
  /** Kanonisk ingrediens-korpus (id/navn) for `choose_match`-autocomplete. */
  ingredientOptions: CanonicalIngredientOption[];
  /** Ingrediensnavn (om linjen kan navngis) – gjør overskrift/forklaring navngitt i stedet for «linje N». */
  ingredientName?: string;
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
  const [selectedAction, setSelectedAction] = useState<ReviewResolutionAction>(actions[0]!);
  const hadResult = previewState.ok || previewState.error !== undefined;
  const allowsSetQuantity = actions.includes("set_quantity");
  const allowsEditSteps = actions.includes("edit_steps");
  const allowsEnterData = actions.includes("enter_data");
  const allowsBorrowData = actions.includes("borrow_data");
  const allowsChooseMatch = actions.includes("choose_match");
  const allowsIncorporateSubrecipe = actions.includes("incorporate_subrecipe");
  const allowsLinkSubrecipe = actions.includes("link_subrecipe");
  // Forhåndsfylt underoppskrift-id fra detektorens tittelmatch (ADR 0121), om noen.
  const matchedRecipeId =
    typeof issue.context?.["matchedRecipeId"] === "string" ? issue.context["matchedRecipeId"] : "";
  // Hvilken dimensjon hullet gjelder (avgjør hvilke enheter/grunnlag admin kan velge).
  const enterDataDimension = DIMENSION_BY_MISSING_KIND[issue.kind];
  return (
    <form
      action={resolveIssue}
      className="em-card p-4"
      onChange={() => {
        if (!stale) setStale(true);
      }}
    >
      <input type="hidden" name="candidateId" value={candidateId} />
      <input type="hidden" name="issueId" value={issue.id} />
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded px-2 py-0.5 text-xs font-medium ${ISSUE_SEVERITY_TONE[issue.severity] ?? "bg-gray-100 text-gray-700"}`}
        >
          {issue.severity === "blocker" ? "Blocker" : "Advarsel"}
        </span>
        <span className="text-sm font-medium text-gray-900">
          {reviewIssueHeadline(issue, ingredientName)}
        </span>
      </div>
      <p className="mt-2 text-sm text-gray-700">
        {reviewIssueExplanationText(issue, ingredientName)}
      </p>
      {issue.agentSuggestion ? (
        <p className="mt-1 text-xs text-gray-500">Forslag: {issue.agentSuggestion}</p>
      ) : null}

      <label className="mt-3 block text-sm font-medium text-gray-900">Handling</label>
      <select
        name="action"
        defaultValue={actions[0]}
        onChange={(event) => setSelectedAction(event.target.value as ReviewResolutionAction)}
        className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
      >
        {actions.map((action) => (
          <option key={action} value={action}>
            {RESOLUTION_ACTION_OPTION_LABEL[action]}
          </option>
        ))}
      </select>
      {/* Ærlig «vil dette gi endring?»-hint (repo-eier-tilbakemelding): et notat alene endrer aldri noe. */}
      <p className="mt-1 text-xs text-gray-500">
        {ACTION_CHANGES_RECIPE[selectedAction]
          ? "Denne handlingen endrer oppskriften når den kjøres gjennom pipelinen på nytt. Notatet er bare til dokumentasjon."
          : "Denne handlingen endrer ikke oppskriften – den bekrefter bare at problemet er vurdert. Et notat alene gir ingen endring."}
      </p>

      {allowsSetQuantity ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Sett mengde»</legend>
          <div className="flex flex-wrap gap-2">
            <input
              type="number"
              name="displayQuantity"
              step="any"
              min="0"
              placeholder="Mengde"
              className="w-28 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <select
              name="displayUnit"
              defaultValue="g"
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
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <p className="mt-1 text-xs text-gray-500">
            For stk: oppgi mengde i stk – kanonisk vekt hentes fra ingrediensen.
          </p>
        </fieldset>
      ) : null}

      {allowsEditSteps ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Rett steg»</legend>
          <textarea
            name="steps"
            rows={6}
            placeholder={"Ett steg per linje, i riktig rekkefølge:\n1. …\n2. …"}
            className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Hele fremgangsmåten skrives på nytt (ett steg per linje). Forberedelser/tilbereding og de
            strukturerte stegene re-genereres ved neste pipeline-kjøring.
          </p>
          <label className="mt-2 block text-xs font-medium text-gray-700">
            Utstyrsliste (valgfritt – ett utstyr per linje)
          </label>
          <textarea
            name="equipment"
            rows={3}
            placeholder={"La stå tomt for å beholde dagens utstyrsliste.\nkjele\nbolle"}
            className="mt-1 w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Fylles ut hvis utstyrslista skal endres – f.eks. for å legge til utstyr som brukes i et
            steg men mangler på lista. Tomt felt = uendret liste.
          </p>
        </fieldset>
      ) : null}

      {allowsEnterData && enterDataDimension ? (
        <fieldset className="mt-3 space-y-2 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Legg inn data»</legend>
          <div>
            <label className="block text-xs font-medium text-gray-700">
              Kildeutdrag (rå tekst med tallet) <span className="text-red-600">*</span>
            </label>
            <textarea
              name="freeText"
              rows={2}
              placeholder="Lim inn setningen fra kilden, f.eks. «Klimaavtrykk: 2,5 kg CO₂e per kg»"
              className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="number"
              name="value"
              step="any"
              placeholder="Tallverdi"
              className="w-28 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <select
              name="valueUnit"
              defaultValue={valueUnitsForDimension(enterDataDimension)[0]}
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
              defaultValue={valueBasesForDimension(enterDataDimension)[0]}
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
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <input
              type="url"
              name="sourceUrl"
              placeholder="Kilde-URL (valgfri, https://…)"
              className="min-w-[12rem] flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <p className="text-xs text-gray-500">
            Tallet kryssjekkes mot kildeutdraget; avviker de, lagres beviset med en tydelig advarsel.
          </p>
        </fieldset>
      ) : null}

      {allowsBorrowData ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Lån data»</legend>
          <input
            type="text"
            name="borrowSourceId"
            placeholder="Ingrediens-id å låne næring fra (f.eks. «ing-storfe»)"
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Næringen kopieres fra den oppgitte ingrediensen med LAVERE confidence og «lånt»-merking.
          </p>
        </fieldset>
      ) : null}

      {allowsChooseMatch ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Velg match»</legend>
          <input
            type="text"
            name="matchedIngredientId"
            list={`canon-ingredients-${issue.id}`}
            placeholder="Søk på navn eller id (f.eks. «Løk» / «ing-mvt-lok»)"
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
            Begynn å skrive for å søke i ingrediens-korpuset (Matvaretabellen + utkast), eller lim inn
            en id direkte. Linjen knyttes til den valgte kanoniske ingrediensen, og kandidaten re-skåres
            mot dens næring/miljø/pris/velferd.
          </p>
        </fieldset>
      ) : null}

      {allowsIncorporateSubrecipe ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Flett inn underoppskrift»</legend>
          <textarea
            name="freeText"
            rows={6}
            placeholder={"Lim inn underoppskriften (tittel + ingredienser + fremgangsmåte)…"}
            className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            Underoppskriften legges i oppskrifts-innboksen og tas inn gjennom pipelinen som en egen
            rett.
          </p>
        </fieldset>
      ) : null}

      {allowsLinkSubrecipe ? (
        <fieldset className="mt-3 rounded border border-gray-200 p-3">
          <legend className="px-1 text-xs text-gray-500">Kun for «Koble til underoppskrift»</legend>
          <input
            type="text"
            name="subRecipeId"
            defaultValue={matchedRecipeId}
            placeholder="Oppskrifts-id for underoppskriften (f.eks. «recipe-pesto»)"
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <p className="mt-1 text-xs text-gray-500">
            {matchedRecipeId
              ? "Forhåndsfylt med oppskriften linjens navn matcher. Bekreft, eller lim inn en annen oppskrifts-id."
              : "Lim inn id-en til den publiserte underoppskriften."}{" "}
            Linjen kobles til underoppskriften, og kandidaten re-skåres fra dens underliggende råvarer
            (massevektet).
          </p>
        </fieldset>
      ) : null}

      <label htmlFor={`notes-${issue.id}`} className="mt-3 block text-sm font-medium text-gray-900">
        Notat til beslutningen (valgfritt)
      </label>
      <textarea
        id={`notes-${issue.id}`}
        name="notes"
        rows={2}
        className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
        placeholder="Begrunnelse …"
      />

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
