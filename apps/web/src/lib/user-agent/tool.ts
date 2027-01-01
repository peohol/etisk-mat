import type { z } from "zod";
import { toJsonSchema, type McpTool } from "@etisk-mat/mcp";
import { userOAuth } from "./oauth";
import { refusalText, type AgentCalendar, type CalendarRefusal } from "./agent-calendar";
import type { MenuData } from "./menu-data";

/** En feil i det agenten sendte. Teksten går tilbake til agenten, så den kan rette seg. */
export class ToolInputError extends Error {}

/** Det et verktøy kan bruke. Alt gjelder brukeren bak tilkoblingen. */
export interface ToolContext {
  data: MenuData;
  /** Åpnes bare av verktøyene for kalenderen, og bare når brukeren har gitt lov. */
  openCalendar(): Promise<AgentCalendar | CalendarRefusal>;
}

export interface MenuTool {
  definition: McpTool;
  run(context: ToolContext, args: unknown): unknown;
}

interface ToolSpec<T extends z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  input: T;
  /** Skjemaet agenten får se, når det skal være enklere enn det som valideres. */
  advertised?: z.ZodTypeAny;
}

function createTool<T extends z.ZodTypeAny>(
  { name, title, description, input, advertised }: ToolSpec<T>,
  writes: boolean,
  run: (context: ToolContext, input: z.output<T>) => unknown,
): MenuTool {
  return {
    definition: {
      name,
      title,
      description,
      inputSchema: toJsonSchema(advertised ?? input),
      annotations: { title, readOnlyHint: !writes, destructiveHint: writes, openWorldHint: false },
      securitySchemes: [{ type: "oauth2", scopes: [userOAuth.config.scope] }],
    },
    run(context, args) {
      const parsed = input.safeParse(args);
      if (!parsed.success) {
        const problems = parsed.error.issues
          .slice(0, 5)
          .map(({ path, message }) => `${path.join(".") || "forespørselen"}: ${message}`);
        throw new ToolInputError(`Ugyldig forespørsel. ${problems.join("; ")}`);
      }
      return run(context, parsed.data);
    },
  };
}

/** Et verktøy som bare leser oppskrifter og preferanser, og regner. */
export const menuTool = <T extends z.ZodTypeAny>({
  run,
  ...spec
}: ToolSpec<T> & { run(data: MenuData, input: z.output<T>): unknown }): MenuTool =>
  createTool(spec, false, ({ data }, input) => run(data, input));

/** Svaret, eller beskjeden til agenten om hvorfor det ikke gikk. */
export function unlessRefused<T extends object>(result: T | CalendarRefusal): T {
  if (typeof result === "string") throw new ToolInputError(refusalText(result));
  return result;
}

/** Et verktøy som bruker kalenderen. Krever at brukeren har gitt lov. `writes` når det endrer noe. */
export const calendarTool = <T extends z.ZodTypeAny>({
  run,
  writes = false,
  ...spec
}: ToolSpec<T> & {
  writes?: boolean;
  run(data: MenuData, calendar: AgentCalendar, input: z.output<T>): unknown;
}): MenuTool =>
  createTool(spec, writes, async ({ data, openCalendar }, input) =>
    run(data, unlessRefused(await openCalendar()), input),
  );

/** Stopper når en id ikke finnes, i stedet for å svare som om den var sjekket. */
export function assertKnownIngredients(data: MenuData, ids: readonly string[]): void {
  const unknown = ids.filter((id) => !data.ingredientById.has(id));
  if (unknown.length > 0) {
    throw new ToolInputError(
      `Ukjente ingredienser: ${unknown.join(", ")}. Finn riktig id med find_ingredients.`,
    );
  }
}
