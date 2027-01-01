import type { z } from "zod";
import type { CalendarChange, IsoDate } from "@etisk-mat/domain";
import type { ChangedRows } from "@/lib/meal-calendar/agent-changes";
import type { PlannedSides } from "@/lib/meal-calendar/sides";
import type { MealCalendarStore } from "@/lib/meal-calendar/store";
import type { MenuProposal } from "@/lib/menu-proposal/propose";
import type { ProposalRequest } from "@/lib/menu-proposal/request";
import { resolveSiteUrl } from "@/lib/site-url";
import type { profileOf } from "./menu-data";

type Profile = ReturnType<typeof profileOf>;

/** Hvorfor kalenderen ikke kunne brukes eller endres. */
export type CalendarRefusal =
  "not_allowed" | "switched_off" | "changed" | "fixed" | "too_many" | "unknown_change";

/** Brukerens kalender, for ett kall. */
export interface AgentCalendar extends Pick<MealCalendarStore, "between" | "settings"> {
  today: IsoDate;
  /** Merket på kalenderen slik den er nå. En endring må vise det. */
  version: string;
  sidesFor(profile: Pick<Profile, "ingredients">): Promise<PlannedSides>;
  propose(
    request: z.output<typeof ProposalRequest>,
    profile: Profile,
  ): Promise<MenuProposal | "changed" | "switched_off">;
  /** Gjør alt eller ingenting. `repeated` når den samme bestillingen alt var utført. */
  change(
    version: string,
    changes: readonly CalendarChange[],
  ): Promise<(ChangedRows & { id: string; version: string; repeated: boolean }) | CalendarRefusal>;
  undo(changeId: string): Promise<{ version: string } | CalendarRefusal>;
}

const REFUSALS: Readonly<Record<Exclude<CalendarRefusal, "not_allowed">, string>> = {
  switched_off: "Kalenderen er stengt for KI-assistenter akkurat nå. Ingenting er endret.",
  changed:
    "Kalenderen er endret siden du så den, så ingenting ble gjort. Hent den på nytt med get_calendar, og prøv igjen hvis bestillingen fortsatt passer.",
  fixed: "En av rettene er låst eller alt laget, så ingenting ble gjort. Spør brukeren.",
  too_many: "Det er gjort for mange endringer på ett døgn. Brukeren kan endre kalenderen selv.",
  unknown_change: "Fant ikke endringen. Du kan bare angre det du selv har gjort den siste måneden.",
};

export const refusalText = (refusal: CalendarRefusal): string =>
  refusal === "not_allowed"
    ? `Brukeren har ikke gitt deg lov til å bruke kalenderen. Be hen slå på «Se og endre kalenderen» på ${resolveSiteUrl()}/konto, under KI-assistenter, og si fra når det er gjort.`
    : REFUSALS[refusal];
