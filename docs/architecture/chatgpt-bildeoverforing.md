# Bildefiler fra ChatGPT til Etisk mat via MCP

Et avgrenset forsøk, bestilt av repo-eier 2026-12-26. Spørsmålet er om ChatGPT kan lage bilder og overføre
dem hit uten manuell filhåndtering og uten separat fakturert bildegenerering. Akseptansetestene, promptene og
resultatene står i [#780](https://github.com/peohol/etisk-mat/issues/780).

**Status 2026-12-26:** Verktøyet er bygget og prøvd med simulerte filer. Ingenting er ennå prøvd fra ChatGPT.

## Valgt mekanisme

`test_image_upload` er en handling i det eksisterende agent-API-et (ADR 0177). ChatGPT kobles til `/api/mcp/<nøkkel>`.
Verktøyet lister feltet `file` i `_meta["openai/fileParams"]`, og ChatGPT fyller det med et filobjekt:
`download_url` og `file_id`, og ofte `mime_type` og `file_name`. Serveren henter fila, kontrollerer den, svarer
med en kvittering og forkaster bytene.

Hvorfor denne:

- Det er den dokumenterte veien for filer til verktøy, og språkmodellen gjengir aldri bildet selv.
- Den bruker MCP-serveren, nøklene og loggen vi har. Ingen ny tjeneste, innlogging eller lagring.
- Ett bilde per kall med egen `referenceId` hindrer sammenblanding og gir én kvittering per bilde. Feltet kan
  også være en liste med filer, men da må rekkefølgen kobles til id-ene.

### Kontrollen

- **Tilgang:** egen nøkkel med rollen `bilder`, som bare har dette verktøyet. Køfunksjonene i databasen avviser den.
- **Nedlasting:** bare https fra `chatgpt.com` og `*.oaiusercontent.com`, standardport, høyst tre omdirigeringer
  som kontrolleres på nytt, 20 sekunder og 20 MB.
- **Innhold:** SHA-256 regnes av bytene slik de kom. Formatet leses av innholdet (PNG, JPEG, WebP), og hele bildet
  dekodes, så en avkuttet fil avvises. Grensen er 40 millioner piksler.
- **Spor:** kvitteringen eller avvisningen ligger i `agent_task_events`. Nedlastingsadressen gir tilgang til fila og
  logges aldri; bare vertsnavnet er med.

## Hva vi vet

| Påstand | Grunnlag |
|---|---|
| ChatGPT sender filobjekter til felt i `openai/fileParams`, også lister | Dokumentert [1] |
| Alle fire feltene må stå i skjemaet, og bare `download_url` og `file_id` være påkrevd | Dokumentert [1] |
| Verktøy med `readOnlyHint` regnes som lesing; andre krever som standard bekreftelse | Dokumentert [2] |
| Egen MCP-server legges til på chatgpt.com/plugins, og brukes i ChatGPT på nett | Dokumentert [2][3] |
| Hjelpesiden nevner bare Business og Enterprise/Edu for egne MCP-servere | Dokumentert [4], men Huskis er koblet til repo-eiers konto (Huskis' `docs/mcp.md`) |
| En plugin-widget kan velge filer fra biblioteket (`selectFiles`) og hente adresse (`getFileDownloadUrl`), når biblioteket er tilgjengelig | Dokumentert [1] |
| Filene kommer fra `*.oaiusercontent.com` eller `chatgpt.com` | Meldt av andre utviklere [5], ikke dokumentert |
| Bilder ChatGPT selv har laget, sendes på samme måte | Meldt av andre utviklere, ikke dokumentert. **Må testes** (test 3–5) |
| Bilder i biblioteket kan sendes uten nytt vedlegg eller widget | Ukjent. **Må testes** (test 2) |
| Bildene kommer uendret frem | Ukjent. **Må testes** med kontrollsummen |
| Veksling mellom bildegenerering og verktøykall er pålitelig | Var upålitelig i Slaids (README, «Slaids genererer ikke bilder»). **Må testes** (test 4–5) |
| Mobilappene sender med fila | Meldt feil: de sendte teksten `chat_upload` i stedet for en adresse [6]. **Må testes** |

**Verifisert lokalt:** de tre formatene, feil oppgitt filtype, ødelagte og for store filer, utløpt adresse,
tidsavbrudd, sperrede adresser og omdirigeringer, manglende tilgang, kontrollsum og referanse-id. Skjemaet og et
helt kall er i tillegg prøvd med MCP Inspector mot den ferdig bygde appen, med simulert database og filvert.

**Verifisert i ChatGPT:** ingenting ennå.

## Hvis det ikke virker

Kvitteringen og loggen viser hvor det stoppet:

| Utfall | Betyr | Neste steg |
|---|---|---|
| Ingen hendelse i loggen | ChatGPT kalte aldri verktøyet | Oppdater pluginen, start ny samtale, nevn verktøyet ved navn |
| `invalid_input` på `file`, eller `invalid_file_reference` | ChatGPT sendte en filsti eller id i stedet for fila | Prøv Work i nettleseren, deretter alternativ B |
| `host_not_allowed` | Ny filvert hos OpenAI | Vurder verten i svaret og utvid lista |
| `file_unavailable` | Adressen er utløpt | Send på nytt; se om det gjelder alle bilder |
| `sha256Matches: false` | Fila er endret på veien, eller summen ble regnet av en annen fil | Sammenlign størrelse og format |

Alternativer, i den rekkefølgen de bør prøves:

- **B. Opplasting fra arbeidsområdet.** MCP utsteder en kortvarig adresse for ett bilde, og ChatGPT laster opp fila
  med en kommando. OpenAI beskriver en innstilling for nettilgang i Work: Settings → Data controls → Work network
  access [7]. Den må i så fall slås på av repo-eier, og gir ChatGPTs kommandoer nettilgang.
- **C. Widget for biblioteket.** Brukeren velger flere bilder samlet med `selectFiles()`. Det er dokumentert, men
  krever filvalg for hånd.
- **D. Samlet opplasting i admin** av filer lastet ned fra ChatGPT. Virker alltid, men er manuelt.

Forkastet: base64 i verktøykall (store bilder gjengitt av språkmodellen er upålitelig og sprenger grensen for
kallet) og OpenAIs bilde-API (separat fakturert; skal ikke tas i bruk i dette forsøket).

## Anbefaling for permanent løsning

Gjelder hvis testene lykkes. Ikke bygget nå.

- Behold mottaket (`chatgpt-image-transfer.ts`) og bytt testverktøyet med `submit_image`. Bildet lagres som privat
  forslag i WebP til det er godkjent, og kobles med id-en fra `list_missing_images`, ikke med et navn.
- Bruk OAuth før verktøyene får skrive. ChatGPT støtter ikke egne API-nøkler, bare OAuth eller ingen innlogging [8].
  Nøkkelen i adressen er forsvarlig her fordi den bare gir et verktøy som ikke lagrer noe. Huskis har en løsning som
  virker med ChatGPT.
- Godkjenning skal gjøres av et menneske, og et godkjent bilde skal ikke overskrives uten et uttrykkelig valg.

Trekk tilbake forsøksnøkkelen (`revoked_at`) når forsøket er avsluttet.

## Kilder

Lest 2026-12-26 når ikke annet er oppgitt.

1. [Plugins: Reference](https://developers.openai.com/plugins/reference), «File APIs» og «Define file inputs»
2. [Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)
3. [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt)
4. [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
5. [furl-ctx, PR 233](https://github.com/omar-y-abdi/furl-ctx/pull/233) (bare lest som søkeutdrag)
6. [openai-apps-sdk-examples, sak 185](https://github.com/openai/openai-apps-sdk-examples/issues/185) (bare lest som søkeutdrag)
7. [Sandbox](https://learn.chatgpt.com/docs/sandboxing) (bare lest som søkeutdrag)
8. [Authentication](https://developers.openai.com/plugins/build/auth)
