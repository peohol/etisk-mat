import type { HelsedirContentType } from "./rawSchema";

/**
 * Det KURATERTE utvalget normative Helsedirektoratet-dokumenter som utgjør det metodiske grunnlaget
 * for helseskåren (kostråd/ernæring). Dette er VÅR kuratering (begrunnelsen `reason` er vår, ikke
 * kildedata) – selve dokumentmetadataene hentes live og gjengis uendret (se `buildSnapshot.ts`).
 *
 * Holdes bevisst lite og spisset (jf. SSBs «kuratert utvalg, ikke fullimport»): de sentrale,
 * stabile, siterbare dokumentene om norske kostråd og ernæring. Utvides ved å føye til en linje her –
 * ingen annen kodeendring kreves. `id`-ene verifiseres mot API-et ved hver innhenting (mangler en id,
 * feiler innhentingen høylytt i stedet for å droppe den stille).
 */
export interface CuratedHelsedirDocument {
  /** Helsedirektoratets stabile dokument-id. */
  id: string;
  /** Hvilken API-innholdstype (liste) id-en finnes i. */
  contentType: HelsedirContentType;
  /** Hvorfor dokumentet er med i metodikkgrunnlaget (vår kuratering). */
  reason: string;
}

export const HELSEDIR_CURATED_DOCUMENTS: readonly CuratedHelsedirDocument[] = [
  {
    id: "0006-0032-3e14d5c5-942c-4155-a90f-1d4e4c381c5d",
    contentType: "rapporter",
    reason:
      "Metodologi og vitenskapelig kunnskapsgrunnlag for de norske kostrådene – selve metodikk-" +
      "grunnlaget for hvordan kosthold vurderes mot folkehelse/kronisk sykdom.",
  },
  {
    id: "0006-0032-778a8db0-8f3a-40ae-af2f-61bb96f83ba0",
    contentType: "rapporter",
    reason: "Kostråd om fett – oppdatert kunnskapsgrunnlag for vurdering av fett/mettet fett.",
  },
  {
    id: "0006-0032-c1e96983-3745-4545-89a3-001aff457863",
    contentType: "rapporter",
    reason:
      "Bærekraftig kosthold – vurdering av de norske kostrådene i et bærekraftperspektiv (kobler " +
      "helse- og miljøhensyn i kostrådene).",
  },
  {
    id: "0006-0032-84b59b24-e4ee-4d02-a461-752e30ed0e7b",
    contentType: "rapporter",
    reason:
      "Norkost 3 – landsomfattende kostholdsundersøkelse (18–70 år); referansegrunnlag for faktisk " +
      "inntak i befolkningen.",
  },
  {
    id: "0006-0022-cc2bfb91-9036-48b5-a5d2-bf7e25387c10",
    contentType: "veiledere",
    reason: "Kosthåndboken – veileder i ernæringsarbeid; praktisk normativt grunnlag for kosthold.",
  },
  {
    id: "0006-0001-991be5b2-bf15-490a-a4d7-ca20ff111033",
    contentType: "retningslinjer",
    reason: "Nasjonal faglig retningslinje for forebygging og behandling av underernæring.",
  },
  {
    id: "0006-0001-ca6b72d1-b7dc-4495-b0ab-c08c43266cf6",
    contentType: "retningslinjer",
    reason: "Nasjonal faglig retningslinje for spedbarnsernæring.",
  },
];
