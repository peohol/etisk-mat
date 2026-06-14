# ADR 0072: Handlingsorientert admin-forside

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0059 (admin-dashbord), ADR 0066 (ingrediens-reviewkø), ADR 0070/0071 (publiserte
  oppskrifter)

## Kontekst

Admin-forsiden var en flat liste med lenker til read-only data-dumper (pipeline, kilderegister,
Matvaretabellen-import). Repo-eier (lege, ikke utvikler) opplevde den som «stappfull av informasjon
jeg ikke forstår, og det er ingenting jeg kan gjøre». Den manglet en klar inngang til det som faktisk
KREVER en handling, og forklarte ikke i klartekst hva tingene er.

## Beslutning

`/admin` er nå et **handlingsorientert dashbord** (dynamisk, leser pipeline-køen + Supabase-beslutninger
per forespørsel) med tre tydelige deler, i klartekst på norsk bokmål:

1. **Trenger oppmerksomhet** – kort for det som venter på en handling, med antall og en tydelig CTA:
   ingredienser til review (→ reviewkøen), oppskrifter til manuell vurdering (needs_review), og
   ubehandlet innboks. Er alt tomt, sies det rett ut («Ingenting venter akkurat nå»).
2. **Oversikt** – enkle telletall: publiserte oppskrifter, under arbeid, til vurdering, forkastet.
3. **Verktøy** – de eksisterende sidene, hver med en forklarende én-linjes beskrivelse (reviewkø =
   handling; pipeline/kilder/import = referanse).

Tallene samles i `loadAdminDashboard` (gjenbruker `loadPipelineAdminData`, `loadPublishedPipelineData`,
`pendingReviewIngredientIds` og Supabase-beslutningene). Status-grupperingen er trukket ut som en ren,
testet funksjon (`countCandidateStatuses`). `outputFileTracingIncludes` utvidet til hele
`data/pipeline/` så dashbordet leser køen også på Vercel.

## Konsekvenser

- Admin ser umiddelbart HVA som venter og hvor man handler, i klartekst – ikke en vegg av rådata.
- De read-only sidene beholdes, men er nå tydelig merket som referanse/verktøy under et eget avsnitt.
- Avgrensning: «oppskrifter til vurdering» lenker foreløpig til den read-only pipeline-siden; en egen
  handlingsflate for `needs_review`-oppskrifter (overstyr/forkast/rediger) er et naturlig neste steg.
