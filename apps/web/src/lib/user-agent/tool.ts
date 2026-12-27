import type { z } from "zod";
import { toJsonSchema, type McpTool } from "@etisk-mat/mcp";
import { userOAuth } from "./oauth";
import type { MenuData } from "./menu-data";

/** En feil i det agenten sendte. Teksten går tilbake til agenten, så den kan rette seg. */
export class ToolInputError extends Error {}

/** Ett verktøy. Alle er rene lesninger og beregninger. */
export interface MenuTool {
  definition: McpTool;
  run(data: MenuData, args: unknown): unknown;
}

export function menuTool<T extends z.ZodTypeAny>({
  name,
  title,
  description,
  input,
  advertised,
  run,
}: {
  name: string;
  title: string;
  description: string;
  input: T;
  /** Skjemaet agenten får se, når det skal være enklere enn det som valideres. */
  advertised?: z.ZodTypeAny;
  run(data: MenuData, input: z.output<T>): unknown;
}): MenuTool {
  return {
    definition: {
      name,
      title,
      description,
      inputSchema: toJsonSchema(advertised ?? input),
      annotations: { title, readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      securitySchemes: [{ type: "oauth2", scopes: [userOAuth.config.scope] }],
    },
    run(data, args) {
      const parsed = input.safeParse(args);
      if (!parsed.success) {
        const problems = parsed.error.issues
          .slice(0, 5)
          .map(({ path, message }) => `${path.join(".") || "forespørselen"}: ${message}`);
        throw new ToolInputError(`Ugyldig forespørsel. ${problems.join("; ")}`);
      }
      return run(data, parsed.data);
    },
  };
}

/** Stopper når en id ikke finnes, i stedet for å svare som om den var sjekket. */
export function assertKnownIngredients(data: MenuData, ids: readonly string[]): void {
  const unknown = ids.filter((id) => !data.ingredientById.has(id));
  if (unknown.length > 0) {
    throw new ToolInputError(
      `Ukjente ingredienser: ${unknown.join(", ")}. Finn riktig id med find_ingredients.`,
    );
  }
}
