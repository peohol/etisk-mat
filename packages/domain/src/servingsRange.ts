import { z } from "zod";

/** Et intervall av porsjoner slik kilden oppgir det («6–8 porsjoner»). */
export const ServingsRange = z
  .object({ min: z.number().int().positive(), max: z.number().int().positive() })
  .refine((range) => range.min < range.max, { message: "min må være lavere enn max." });
export type ServingsRange = z.infer<typeof ServingsRange>;
