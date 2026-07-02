import { PROMPT_VERSIONS } from "./versions";

/**
 * Versjonert prompt for BILDEGENERERING (ADR 0150): et konsistent, nøytralt matfoto-uttrykk for
 * oppskrifts- og ingrediensbilder. Bygger KUN tekst – ingen API-kall; sendes til en
 * `ImageModelClient` (f.eks. OpenAI gpt-image-1 via adapteren i apps/worker).
 *
 * MERK: `SHARED_AGENT_RULES` gjelder tekst-agenter (JSON-output, kilder, confidence) og tas bevisst
 * IKKE med her – output er et bilde. Provenance ivaretas av workflowen (`ProvenanceRun`,
 * run-type `image_generation`), og bildet publiseres aldri uten admin-godkjenning.
 */

export interface ImageGenerationContext {
  /** Hva bildet skal vise: en ferdig rett (oppskrift) eller en råvare (ingrediens). */
  entityType: "recipe" | "ingredient";
  /** Navnet på retten/ingrediensen (norsk), f.eks. «Eggerøre» eller «Gulrot». */
  name: string;
  /** Valgfri kort beskrivelse som hjelper modellen å treffe riktig (f.eks. oppskriftens ingress). */
  description?: string;
}

/** Felles stilregler så alle genererte bilder får samme uttrykk (matcher designsystemets varme toner). */
const STYLE_RULES = [
  "Fotorealistisk matfotografi, naturlig dagslys fra siden, myke skygger.",
  "Nøytral, varm bakgrunn (lyst treverk eller lys duk); enkel servering uten rot.",
  "Ingen tekst, ingen logoer, ingen mennesker, ingen hender.",
  "Fargene skal være naturlige og dempede – ikke overmettede.",
  "Liggende format 3:2.",
] as const;

export function imageGenerationPrompt(context: ImageGenerationContext): string {
  const subject =
    context.entityType === "recipe"
      ? `Den ferdige retten «${context.name}», nylaget og anrettet på en tallerken eller i en skål.`
      : `Råvaren «${context.name}», slik den ser ut rå/ubehandlet, på en fjøl eller i en liten skål.`;
  const lines = [
    `[${PROMPT_VERSIONS.imageGeneration}] Generer ETT bilde.`,
    "",
    `Motiv: ${subject}`,
    ...(context.description ? [`Kontekst: ${context.description}`] : []),
    "",
    "Stil:",
    ...STYLE_RULES.map((rule) => `- ${rule}`),
  ];
  return lines.join("\n");
}
