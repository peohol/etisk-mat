import { config } from "zod/v4/core";

/**
 * Kjøres i nettleseren før resten av appen. Zod lager ellers raskere kontroller med `new Function`, og det stopper
 * sidebeskyttelsen (`content-security-policy.ts`). Zod klarer seg uten, men hver side ville meldt om et brudd.
 */
config({ jitless: true });
