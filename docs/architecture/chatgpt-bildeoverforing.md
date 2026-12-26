# Bildefiler fra ChatGPT til Etisk mat via MCP

Et avgrenset forsøk, bestilt av repo-eier 2026-12-26. Spørsmålet er om ChatGPT kan lage bilder og overføre
dem hit uten manuell filhåndtering og uten separat fakturert bildegenerering. Akseptansetestene, promptene og
resultatene står i [#780](https://github.com/peohol/etisk-mat/issues/780).

**Svar 2026-12-26: ja.** Repo-eier kjørte alle fem testene i ChatGPT. Ni av ni bilder kom frem på første forsøk, og
kontrollsummen ChatGPT regnet av sin egen fil, var lik serverens for alle.

## Resultater

Lest fra `agent_task_events`, ikke fra ChatGPTs egen rapport. Alle bildene var 1536 × 1024.

| Test | Bilder | Format og størrelse | Kontrollsum lik |
|---|---|---|---|
| 1 Vedlagt bilde | 1 | WebP, 0,1 MB | Ja |
| 2 Tidligere generert, fra biblioteket | 1 | PNG, 2,4 MB | Ja |
| 3 Nytt bilde, sendt i neste melding | 1 | PNG, 2,0 MB | Ja |
| 4 Generert og sendt i én melding | 1 | PNG, 2,7 MB | Ja |
| 5 Fem bilder i én melding | 5 | PNG, 2,3–2,5 MB | Ja, alle fem |

- Filene kommer uendret frem, uten konvertering. ChatGPT oppga riktig filtype hver gang.
- I test 5 ble de fem bildene sendt på om lag 12 sekunder, med hver sin id og hver sin kontrollsum.
- Alle filene kom fra regionale verter under `*.oaiusercontent.com` (fire ulike). En liste med faste vertsnavn ville
  altså ha feilet.
- Vekslingen mellom bildegenerering og verktøykall, som var upålitelig i Slaids, gikk bra i test 4 og 5. Det er én
  kjøring av hver, så lengre serier (ti bilder eller flere) er ikke vist.

Serveren ser ikke hva bildet forestiller. At motivet hører til id-en, bygger på ChatGPTs egen kontroll og må fanges
opp i godkjenningen.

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
| Filene kommer fra `*.oaiusercontent.com` | Vist i alle testene, ikke dokumentert. `chatgpt.com` er meldt av andre [5], men ikke sett her |
| Bilder ChatGPT selv har laget, sendes på samme måte | Vist i test 3–5, ikke dokumentert |
| Bilder i biblioteket kan sendes uten nytt vedlegg eller widget | Vist i test 2, ikke dokumentert |
| Bildene kommer uendret frem | Vist i alle testene |
| Veksling mellom bildegenerering og verktøykall er pålitelig | Var upålitelig i Slaids (README, «Slaids genererer ikke bilder»). Gikk bra i test 4–5; lengre serier er ikke prøvd |
| Mobilappene sender med fila | Meldt feil: de sendte teksten `chat_upload` i stedet for en adresse [6]. Ikke undersøkt særskilt |

**Verifisert lokalt:** de tre formatene, feil oppgitt filtype, ødelagte og for store filer, utløpt adresse,
tidsavbrudd, sperrede adresser og omdirigeringer, manglende tilgang, kontrollsum og referanse-id. Skjemaet og et
helt kall er i tillegg prøvd med MCP Inspector mot den ferdig bygde appen, med simulert database og filvert.

**Verifisert i ChatGPT:** se «Resultater».

## Hvis det slutter å virke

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

Bestilt av repo-eier 2026-12-26. Egen sak: [#812](https://github.com/peohol/etisk-mat/issues/812).

- Behold mottaket (`chatgpt-image-transfer.ts`) og bytt testverktøyet med `submit_image`. Bildet lagres som privat
  forslag i WebP til det er godkjent, og kobles med id-en fra `list_missing_images`, ikke med et navn.
- Bruk OAuth før verktøyene får skrive. ChatGPT støtter ikke egne API-nøkler, bare OAuth eller ingen innlogging [8].
  Nøkkelen i adressen er forsvarlig her fordi den bare gir et verktøy som ikke lagrer noe. Huskis har en løsning som
  virker med ChatGPT.
- Godkjenning skal gjøres av et menneske, og et godkjent bilde skal ikke overskrives uten et uttrykkelig valg.

Forsøksnøkkelen og `test_image_upload` beholdes til den permanente løsningen overtar, og trekkes da tilbake
(`revoked_at`).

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
