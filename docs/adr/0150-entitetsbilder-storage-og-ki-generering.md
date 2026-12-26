# ADR 0150 – Bilder for oppskrifter og ingredienser (Supabase Storage, admin-opplasting, sovende KI-generering)

- **Status:** vedtatt
- **Dato:** 2026-07-02
- **Beslutningstaker:** Claude (autonomt, etter repo-eier-bestilling 2026-07-02: «lag funksjonaliteten
  for at admin kan legge inn bilder manuelt via oppskrifts- og ingredienssidene … Bildene bør vel
  lagres i Supabase? Sørg også for … at agenter kan be om at bilder genereres via OpenAI Image API»)

## Kontekst

Plattformen har til nå ikke hatt bilder i det hele tatt – ingen domenefelt, ingen lagring, ingen
visning. Bilder er blant de bevisste v1-utelatelsene i `TODO.md`. Repo-eier vil nå ha:

1. Manuell bildeopplasting for admin, direkte fra oppskrifts- og ingredienssidene, brukervennlig og
   uten tekniske begreper (CLAUDE.md sitt admin-UX-prinsipp).
2. En arkitektur der agenter senere kan generere bildeforslag via OpenAI sitt bilde-API, uten at noe
   kobles til før repo-eier beslutter det.

## Beslutning

### Lagring: Supabase Storage + metadata-tabell

- Bildefilene bor i en ny Storage-bucket **`entity-images`** med **offentlig lesing** (bildene er
  publisert innhold; ingenting sensitivt). All skriving skjer server-side via service_role – bucketen
  har ingen storage-policyer, så anon/authenticated kan verken laste opp, endre eller slette.
  Bucketen opprettes idempotent i migrasjonen (betinget på at `storage`-skjemaet finnes, så
  migrasjons-CI mot ren Postgres ikke feiler).
- Metadata bor i en ny tabell **`entity_images`**: `(entity_type, entity_id)` som primærnøkkel (ETT
  bilde per entitet i v1 – hero-bildet), `storage_path`, `alt_text`, `width`/`height`, og opphav
  (`source_kind` = `manual_upload`/`ai_generated`, med `uploaded_by` hhv. `provenance_run_id`;
  CHECK håndhever at KI-genererte bilder er sporbare). Nøkles på **fixture-id** (`recipe-eggerore`,
  `ing-mvt-egg`) – samme overleggs-mønster som `recipe_overrides`/`ingredient_gap_hints`
  («DB vinner», ingen hard FK). RLS på uten policyer; atomiske RPC-er `upsert_entity_image`/
  `delete_entity_image` (service_role).
- Domenemodell `EntityImage`/`StoredEntityImage` i `@etisk-mat/domain` (discriminated union på
  `source`), repository `SupabaseEntityImageRepository` etter standardmønsteret.
- Ved bytte lastes den nye filen opp under en NY unik sti (`<type>/<id>/<uuid>.jpg`) FØR raden
  upsert-es; den gamle filen ryddes best-effort etterpå. Unik sti gjør at CDN-cache aldri kan vise
  et utdatert bilde etter bytte, og en halvveis feilet operasjon aldri etterlater raden pekende på
  en slettet fil.

### Standardformat: 3:2 liggende, maks 1536×1024 px, JPEG

- **3:2** er det klassiske matfoto-formatet, og – avgjørende – OpenAI-bildemodellen (`gpt-image-1`)
  genererer **nøyaktig 1536×1024 naturlig**. Manuelt opplastede og KI-genererte bilder får dermed
  identisk uttrykk uten etterbehandling. (4:3 og 16:9 ble vurdert; ingen av dem er native for
  bilde-API-et, og 3:2 står seg godt både som hero på detaljsidene og som fremtidige kort-thumbnails.)
- Opplastede bilder **senter-beskjæres og nedskaleres automatisk i nettleseren** (canvas → JPEG
  kvalitet 0,85) før opplasting, så admin kan velge et hvilket som helst bilde uten å tenke på
  format/størrelse – og serveren mottar aldri multi-MB kamerafiler. Ren, testet geometri i
  `apps/web/src/lib/image-format.ts` (`centerCropRect`/`scaledTargetSize`); skjemaet håndhever
  bevisst IKKE formatet (avvikende bilder skal fortsatt kunne vises).
- Serveren re-sjekker defensivt: admin-vakt (`assertAdminAction`), størrelsesgrense og **magiske
  byte** (JPEG/PNG/WebP – aldri tillit til filnavn/Content-Type fra klienten). SVG avvises (XSS-flate).
- Visning via `next/image` (nedskalering + WebP per klient), låst til Storage-stien for offentlige
  objekter på `*.supabase.co` i `next.config.mjs`.

### Admin-UX: embedded modul på selve siden

Samme mønster som «fyll hull»-modulen (PR #437): admin ser den offentlige oppskrifts-/ingredienssiden
slik brukerne ser den, og ordner bildet der det vises – ingen egen adminside, ingen tekniske begreper.
`EntityImageAdmin` (vises kun for admin): «Velg bilde …» → forhåndsvisning av det FERDIG beskårne
bildet + valgfri bildebeskrivelse (alt-tekst) → «Bruk dette bildet»; deretter «Bytt bilde …»/«Fjern
bilde» (med bekreftelse). Aktør (e-post) settes fra økten, aldri fra klienten.

### Sovende KI-generering (OpenAI Image API)

Speiler den sovende Anthropic-adapteren (ADR 0050) nøyaktig:

- **Port** `ImageModelClient` i `@etisk-mat/agents` (leverandør-frakoblet; `createStubImageModelClient`
  til tester).
- **Adapter** `createOpenAiImageClient` i `apps/worker`: fetch mot `images/generations`
  (`gpt-image-1`, base64), injiserbar transport i tester, nøkkel KUN fra `OPENAI_API_KEY` i miljøet
  (aldri i repoet, logges aldri). Sovende til repo-eier legger inn nøkkelen.
- **Versjonert prompt** `image-generation@0.1.0` i `@etisk-mat/prompts` med faste stilregler
  (naturlig lys, nøytral varm bakgrunn, ingen tekst/logoer/mennesker), så alle genererte bilder får
  samme uttrykk. `SHARED_AGENT_RULES` (JSON/kilder/confidence) gjelder tekst-agenter og tas bevisst
  ikke med.
- **Workflow** `suggestEntityImage(input, client)`: bygger prompten, kaller klienten, og pakker
  resultatet i en `ProvenanceRun` med ny run-type **`image_generation`** – alltid **`needs_review`**:
  et generert bilde publiseres ALDRI direkte; admin-godkjenningen er selve upsert-en av
  `entity_images`-raden (source `ai_generated` + kjøringens id). `runAgent` brukes ikke (output er
  et bilde, ikke JSON); feil gir en `failed`-kjøring i stedet for å kaste.

Prinsipp 9 (deterministiske tall) berøres ikke – et bilde er ikke et faktatall – men sporbarheten
(prinsipp 1) ivaretas via `ProvenanceRun` + `provenance_run_id` på bilderaden.

## Konsekvenser

- Admin kan legge inn/bytte/fjerne bilder med to klikk, uten verktøy utenfor appen; bildene vises
  umiddelbart (per-forespørsel-lesing med `react`-cache, degraderer pent uten Supabase).
- Migrasjons-CI verifiserer tabell/RPC-er/CHECK-er (`supabase/test/verify.sql`); bucketen finnes kun
  i ekte Supabase-miljøer.
- Når repo-eier vil ha KI-bildeforslag, gjenstår kun: `OPENAI_API_KEY` i miljøet + en tynn
  godkjenningsflate (f.eks. i admin) som kaller `suggestEntityImage` og ved godkjenning laster opp
  til Storage – hele resten (port, adapter, prompt, run-type, sporing, lagringsmodell) er på plass.
- Oppskriftskort/lister og cook-modus viser ikke bilder ennå (bevisst lite første steg); thumbnails
  kan legges på med samme `loadAllEntityImages`-oppslag senere.
- **Tillegg 2026-12-26:** KI-bilder kommer nå fra ChatGPT som private forslag som godkjennes i admin
  ([ADR 20261226-jks2](20261226-jks2-bilder-fra-chatgpt-som-private-forslag-med-innlogging.md)), uten `OPENAI_API_KEY`.
