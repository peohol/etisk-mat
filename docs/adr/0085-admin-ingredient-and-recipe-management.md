# ADR 0085: Admin-styring av ingrediensregisteret og oppskrifter (behold, skjul, slett)

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0049 (eksempel-seed + fixture-id → UUIDv5), ADR 0062/0066 (admin-beslutninger i
  Supabase, «Supabase som fasit, filer som innboks»), ADR 0070/0071 (publiserte pipeline-oppskrifter
  vises i appen som bundlet JSON), ADR 0081 (polymorf recipe_id uten hard FK), ADR 0082
  (admin-review av oppskrifts-import-køen – `publishedRecipeViews()` som synlighetsfilteret pakker)

## Kontekst

Når en oppskrift importeres, parses ingrediensene, og ingredienser som ikke finnes fra før legges
til i registeret (databasetabellen `ingredients`). Dette fungerer i dag. To behov gjensto:

1. **Behold ingredienser.** En ingrediens som ikke (lenger) er i bruk i noen oppskrift skal ikke
   fjernes automatisk – det er lagt ned reelt arbeid i hver ingrediens (kanonisering, næringsbevis,
   kilder), og den bør kunne gjenbrukes senere. Kartleggingen bekreftet at det ikke finnes noen
   prune-/opprydningslogikk i dag; `live-ingredients` lister alle radene i `ingredients` uavhengig av
   oppskrifter. Behovet er altså allerede oppfylt i lagringen – vi gjør det til en bevisst, dokumentert
   invariant (og en regresjonstest), ikke noe som senere «ryddes opp».

2. **Admin-handlinger.** Admin skal kunne (a) slette en ingrediens som ikke er i bruk i noen
   oppskrift, og (b) skjule eller slette oppskrifter. Skjuling beholder oppskriften med mulighet for
   gjenoppretting; sletting fjerner den permanent.

Den arkitektoniske spenningen: oppskriftene som vises i appen leses fra **bundlet JSON** (ADR
0070/0071), ikke fra en levende oppskriftstabell, mens admin-mutasjoner (ingrediens-review)
allerede lagres som et **Supabase-overlegg** (ADR 0066). Skjul/slett av oppskrifter må virke
umiddelbart i produksjon (Vercel, serverless – ingen filskriving i runtime), så de må følge
overlegg-mønsteret og filtreres inn ved visning, ikke bakes inn via en manuell synk.

## Beslutning

### Ingrediensregisteret beholdes

Ingredienser fjernes aldri automatisk. Registeret (`ingredients`) er kilden til sannhet og er
uavhengig av hvilke oppskrifter som finnes. En ingrediens uten oppskrift forblir synlig i den
offentlige ingredienslisten (repo-eiers valg: vis hele registeret).

### Admin: slett ubrukte ingredienser

Admin-siden `/admin/ingredient-registry` lister alle ingrediensene fra `ingredients` og merker hver
som «i bruk i N oppskrifter» eller «ubrukt». Kun ubrukte kan slettes (to-trinns bekreftelse).

«I bruk» avgjøres ved å mappe oppskriftslinjenes fixture-id-er til lagrings-id-er (uuid) med samme
regel som dev-seeden/favoritt-laget (`mapId(canonicalIngredientFixtureId(id))`), og sammenligne mot
ingrediensens uuid. Server-handlingen gjentar sjekken før sletting (aldri stol på klienten). I
tillegg er databasens fremmednøkkel `recipe_ingredients → ingredients` (uten cascade) en siste,
hard guard: en referert ingrediens kan ikke slettes. Tilknyttede `ingredient_evidence`/
`ingredient_aliases` har cascade, så ingen foreldreløse koblingsrader oppstår.

### Admin: skjul/slett oppskrifter

Skjul/slett er et Supabase-overlegg: tabellen `recipe_admin_state` med `recipe_slug` (primærnøkkel,
tekst-referanse uten hard fremmednøkkel) + `state ∈ {hidden, deleted}`. Overlegget keyes på `slug` fordi det er det
URL-ene og alle visningene allerede bruker, så filtreringen blir triviell overalt. Admin-siden
`/admin/recipes` lister de publiserte oppskriftene og lar admin skjule, gjenopprette eller slette.

Offentlige visninger filtrerer bort skjulte/slettede oppskrifter ved forespørselstid via
`loadRecipeVisibility()` (lest med service_role; RLS server-only). Filteret er anvendt overalt
oppskrifter eksponeres: oppskriftslisten, søk, detalj- og matlagingssiden (404), forsidens utvalg,
«Hva kan jeg lage», «Brukes i» på ingrediens-detalj, og favorittlisten. Lesefeil/ukonfigurert
degraderer til «alt synlig» (fail-open – en database-blipp skal ikke ta ned katalogen).

«Skjul» er reversibelt (gjenopprett = fjern overleggsraden). «Slett» setter `state = deleted` og er
bevisst irreversibelt fra flaten (gjenopprett-handlingen nekter å angre en sletting). Den bundlede
JSON-en endres ikke av handlingen; den slettede oppskriften filtreres bort umiddelbart, og kildefila
kan ryddes ved en senere innholds-synk.

## Alternativ vurdert

- **Bake skjul/slett inn i den synkede JSON-en.** Forkastet: da ville en admin-handling først tre i
  kraft etter en manuell `sync:recipes` + commit + deploy, ikke umiddelbart.
- **Hard sletting av oppskriftens kildefiler fra flaten.** Forkastet i runtime: filskriving virker
  ikke i serverless. Permanent sletting modelleres som en irreversibel overlegg-markør.

## Tillegg 1.1.2027: ta en synlig oppskrift bort igjen, med historikk (#612)

«Skjul oppskriften» fantes på oppskriftssiden, men admin tok ikke hensyn til den, og hvem som skjulte hva, forsvant når
oppskriften ble vist igjen. Nå gjelder dette:

- Databasefunksjonen `set_recipe_visibility` er den eneste veien appen har til å skjule, vise igjen eller slette. Den endrer
  tilstanden og skriver en linje i `recipe_visibility_audit` i samme transaksjon. Historikken kan bare få nye linjer.
- En permanent sletting kan ikke angres, heller ikke ved å skjule oppskriften på nytt. Før ble den da til «skjult» og
  kunne vises igjen. Samme valg en gang til endrer ingenting.
- «Vis oppskriften igjen» gjelder skjulingen redaktøren så. Er oppskriften vist og skjult på nytt imens, blir den stående
  skjult, og siden sier fra.
- Oppskriftssiden i admin sier om oppskriften er synlig, skjult eller slettet, og har «Skjul oppskriften» og «Vis
  oppskriften igjen». Ingen av dem rører oppskriften.
- En skjult oppskrift kommer tilbake i den versjonen som alt var godkjent og synlig, så det kreves ingen ny kontroll. En
  nyere versjon må fortsatt gjennom «Gjør synlig» og kravene der (ADR 0190/0193).
- Agentene kan ikke skjule eller vise oppskrifter. Det ville vært en ny fullmakt. Det de leser på vegne av en bruker, er
  filtrert på samme måte som nettstedet.
- Databasefeil gir ikke lenger «alt synlig»: da sier siden fra i stedet (#721).
