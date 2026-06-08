# ADR 0023: Matvaretabellen-importen som delt pakke + admin-review-side

- Status: Akseptert
- Dato: 2026-06-08

## Kontekst

Den kontrollerte Matvaretabellen-testimporten (snapshot-fixture + mapping til `Ingredient`/
`EvidenceItem`/`AttributeProvenance`) lå opprinnelig i `apps/worker/src/import/matvaretabellen/`
(ADR-fri, første testimport). Vi ønsket en intern admin/dev-side i web-appen
(`/admin/matvaretabellen-import`) for å gjøre mapping, kilder, næringsverdier og
publiserbarhetsstatus lesbare og reviewbare før vi bygger videre.

For å gjøre det må web lese de ferdig mappede objektene. Direkte import fra `apps/worker` til
`apps/web` er uønsket: apper bør være «blader» som avhenger av pakker, ikke av hverandre. Worker har
heller ingen `exports`, og importmodulen drar inn `node:crypto` (i `snapshotHash.ts`).

## Beslutning

Vi flytter importmodulen til en ny delt pakke **`@etisk-mat/matvaretabellen`**
(`packages/matvaretabellen`). Modulen er selvstendig (rene datakontrakter + mapping), så flyttingen
er en ren omlokalisering – de relative importene er uendret, og regenerering av snapshot-fixturen gir
identiske hasher/verdier. Både `apps/web` (review-siden) og `apps/worker` (framtidig importkjøring)
kan nå konsumere den, på linje med de andre interne pakkene (TypeScript-kilde via `transpilePackages`,
ingen byggesteg).

Review-siden er en Server Component, så `node:crypto` (nådd via barrel-eksporten) er trygt – verifisert
med `next build` (siden prerenderes statisk).

## Konsekvenser

- `apps/web` får `@etisk-mat/matvaretabellen` som dependency + i `transpilePackages`, og et tynt
  visningslag (`apps/web/src/data/matvaretabellen-import.ts`) sammenstiller importen for siden.
- `apps/worker` mister importmodulen og den nå ubrukte `zod`-avhengigheten; workflowene er fortsatt
  plassholdere. Worker kan ta pakken i bruk når importkjøring (Inngest) implementeres.
- Pakkens test flytter med og dekkes nå av `packages/**`-globben i `vitest.config.ts` (den
  midlertidige `apps/worker`-globben er fjernet, da worker ikke lenger har tester).
- Ingen domene-, skåring- eller DB-endring. Importen er fortsatt bare en lokal snapshot-fixture
  (`needs_review`, ikke publisert, ingen brukerrettet publisering).
