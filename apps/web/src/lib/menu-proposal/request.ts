import { z } from "zod";
import { Id, IsoDate } from "@etisk-mat/domain";
import { MAX_PROPOSED_DAYS, MenuWishes } from "./wishes";

/* Det nettleseren sender når den ber om et forslag, og når forslaget skal inn i kalenderen. */

const Dinner = z.object({ date: IsoDate, recipeId: Id }).strict();

const oncePerDay = (dinners: readonly { date: string }[]) =>
  new Set(dinners.map(({ date }) => date)).size === dinners.length;

export const ProposalRequest = z
  .object({
    dates: z
      .array(IsoDate)
      .min(1)
      .max(MAX_PROPOSED_DAYS)
      .refine((dates) => new Set(dates).size === dates.length),
    wishes: MenuWishes,
    /** Middagene i forslaget som skal stå når én dag byttes. */
    keep: z.array(Dinner).max(MAX_PROPOSED_DAYS).default([]),
    /** Rettene brukeren har takket nei til nå. */
    declined: z.array(Id).max(200).default([]),
  })
  .strict()
  .refine(({ dates, keep }) => keep.every(({ date }) => dates.includes(date)) && oncePerDay(keep));
export type ProposalRequest = z.input<typeof ProposalRequest>;

export const AcceptedDinners = z.array(Dinner).min(1).max(MAX_PROPOSED_DAYS).refine(oncePerDay);
export type AcceptedDinners = z.infer<typeof AcceptedDinners>;
