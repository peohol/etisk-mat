# ADR 20261226-jks2: Bilder fra ChatGPT som private forslag, med innlogging

- Status: Vedtatt
- Dato: 2026-12-26
- Beslutningstaker: repo-eier ([#812](https://github.com/peohol/etisk-mat/issues/812))
- Bygger på: [ADR 0150](0150-entitetsbilder-storage-og-ki-generering.md) (bilder) og ADR 0177 (agent-API)

## Kontekst

Forsøket i [#780](https://github.com/peohol/etisk-mat/issues/780) viste at ChatGPT kan lage bilder og sende dem
hit uendret ([resultater](../architecture/chatgpt-bildeoverforing.md)). Repo-eier bestilte den permanente
løsningen: ChatGPT ser hva som mangler bilde og sender inn forslag, repo-eier godkjenner flere samlet i admin,
og ChatGPT kobles til med innlogging i stedet for en nøkkel i adressen. Bildegenereringen skjer i ChatGPT-
abonnementet; OpenAIs bilde-API tas ikke i bruk.

## Beslutning

**Forslag, ikke bilder.** Rollen `bilder` har fire handlinger: `list_missing_images`, `get_image_brief`,
`submit_image` og `list_image_candidates`. `submit_image` lagrer fila som WebP i 3:2 i den private bucketen
`image-candidates` og en rad i `entity_image_candidates`. Ingen handling kan godkjenne. Et motiv med bilde
avvises uten `replaceExisting`, og høyst 5 forslag per motiv og 100 i alt kan vente.

**Godkjenning bare i admin.** `/admin/bilder` viser forslagene med kortlivede lenker. Godkjenning kopierer fila
til `entity-images` og oppdaterer `entity_images` med `source_kind = ai_generated` og forslagets id som
`provenance_run_id`. Databasefunksjonen krever at bildet i bruk er det redaktøren så; er det byttet imens,
avvises godkjenningen. Et forslag som erstatter et bilde, er aldri forhåndsvalgt. Andre forslag til samme motiv
avslås. Merknaden på et forkastet forslag følger med i neste bestilling. Avgjorte rader beholdes som spor;
filene ryddes.

**Innlogging (OAuth 2.1 med PKCE).** ChatGPT støtter ikke egne nøkler, bare OAuth eller ingen innlogging.
Etisk mat er sin egen autorisasjonsserver:

- Samtykket gis på `/admin/koble-til`, som krever innlogget administrator. Resultatet er en rad i `agent_keys`
  med rollen `bilder`, så rolle, logg og tilbakekalling virker som for andre nøkler. Bare én tilkobling gjelder
  om gangen, og den kobles fra på `/admin/bilder`.
- Klient-id og tilbakeadresse må ligge på `chatgpt.com`. Serveren henter ikke klientens metadatadokument, så den
  gjør ingen oppslag styrt av den som spør.
- Koden varer i 5 minutter og virker én gang, tilgangstokenet i 1 time og fornyelsestokenet i 90 dager. Det byttes
  ved hver fornyelse. Gjenbruk av en kode, eller av et fornyelsestoken etter mer enn ett minutt, trekker
  tilkoblingen tilbake. Bare SHA-256 av kodene og tokenene lagres.
- Utstederen har egen sti (`/api/oauth`), så metadataene bare gjelder `/api/mcp`. Connectorene med nøkkel i
  adressen (`/api/mcp/<nøkkel>`) finner ingen metadata og virker som før.

## Forkastet

- Supabase Auth som OAuth-server: ville gitt ChatGPT en brukerøkt i stedet for en avgrenset rolle.
- Fortsatt nøkkel i adressen: forsvarlig for et testverktøy, ikke for et som lagrer.
- Godkjenning fra ChatGPT: ChatGPT ville da kontrollert seg selv.

## Konsekvenser

- Testnøkkelen og `test_image_upload` er borte; `/api/mcp` med innlogging er eneste vei inn for ChatGPT.
- Serveren vet ikke hva et bilde forestiller. Feil motiv må fanges opp i godkjenningen.
- OpenAI kan endre tilbakeadressene sine. Da stopper nye tilkoblinger på samtykkesiden, og lista i
  `lib/agent-api/oauth.ts` må utvides.
- Bilde-API-adapteren fra ADR 0150 er fortsatt sovende.
