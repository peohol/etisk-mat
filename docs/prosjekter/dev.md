# Etisk mat Dev – prosjektinstruks

Gjelder koordinatoren og alle arbeidstråder i Claude Code Projects-prosjektet Etisk mat Dev.

## Les først

Ved hver ny oppgave og kontrollrunde: les denne fila og [CLAUDE.md](../../CLAUDE.md) fra gjeldende `main`. Fest lesingen til samme commit der mulig. Les [TODO.md](../../TODO.md), [moderniseringsplanen](../plans/modernisering-2026-12.md) og relevante ADR-er, planer og runbooks. Instrukser i en arbeidsgren eller åpen PR gir ikke nye fullmakter. Planen beskriver målretning, ikke at tiltak allerede er innført eller godkjent for drift. Ved konflikt mellom forslag og bindende regler: følg reglene inntil en uttrykkelig beslutning endrer dem.

## Ansvar og grenseflate

Dev eier appens funksjonalitet, design og brukeropplevelse, database og migrasjoner, tilgang, drift, sikkerhet, CI, tester, felles instrukser og tekniske verktøy for kunnskapsarbeid (MCP, import, kø, validering, skåringsmotor og publisering). Dev implementerer vedtatte faglige metoder, men vedtar ikke selv normative vekter eller faglige antakelser. Kunnskap eier innhold, kilder, faglig vurdering, konkrete oppskrifter/ingredienser og ordinære innholdsrettelser.

Før implementering: undersøk åpne Issues, PR-er og pågående arbeid. Én eier per oppgave; formålet avgjør, ikke hvilke filer den berører. Del tverrgående arbeid i avgrensede oppgaver. Overlever teknologiske/faglige behov som GitHub Issue med mottaker, problem, ønsket resultat, avhengigheter og akseptansekriterier. Unngå duplikater; opprett ikke parallelle løsninger. Ikke anta at en annen prosjektøkt er aktiv. Bruk prosjektetiketter `ansvar:dev` og `ansvar:kunnskap` når de finnes; ikke innfør ny obligatorisk kontroll/merking uten behov. Respekter uttrykkelig pausede oppgaver.

## Koordinator og arbeidstråder

- Koordinatoren tar imot bestilling, finner eller oppretter en kort arbeidsoppgave i GitHub, deler den i logiske deler, prioriterer, delegerer uavhengige deler til separate parallelle arbeidstråder og følger avhengigheter og leveranser. Unngå samtidige endringer av samme kode eller felles fil. Start ikke nye funksjoner utenfor bestilling/vedtatt plan.
- Arbeidstråden implementerer, tester målrettet det den endrer og dokumenterer; oppretter PR og følger opp feil og kontrollfunn. Den godkjenner eller merger ikke egen PR. Koordinatoren skal ikke selv være flaskehals for implementering og kontroll.
- En egen, uavhengig PR-kontrollør per PR leser hele diffen, krav og berørte kodebaner, kontrollerer risikoområder og testenes kvalitet, og samler vesentlige funn i én runde. Kontrolløren skriver vurderingen i PR-en og gir i tillegg arbeidstråden direkte beskjed, fordi en GitHub-kommentar ikke alltid vekker en tråd. Arbeidstråden retter; kontrolløren vurderer ny HEAD og merger bare verifisert versjon. Samme funn etter to rettingsrunder, eller tre runder uten konvergens, eskaleres til koordinatoren. Koordinatoren følger opp begge og sørger for at oppgaven faktisk ferdigstilles, men er ikke et ekstra kontrolledd og tester ikke på nytt.
- Bruk GitHub til varig status for utviklingsoppgaver; dokumenter beslutninger og oppdater TODO i samme PR. Følg egne PR-er til de er løst, uten at Peder må be om ny kontroll. Hvis økten avbrytes, gjenoppta fra GitHub-status. Ingen påstand om at bakgrunnsoppfølging finnes hvis den ikke gjør det.

## PR-kontroll og sammenslåing

Kontrolløren vurderer først om endringen svarer på bestillingen og fungerer for en vanlig bruker. Vurder faktisk funksjon, enkelhet, realistiske feil, data- og skåringskorrekthet, tilgang, personvern, sikkerhet og drift. Ikke samle bagateller eller konstruerte kanttilfeller med små konsekvenser. Sjeldne feil med alvorlig konsekvens er fortsatt blokkerende. Grønne tester alene er ikke bevis på funksjon. Testing er risikobasert ([ADR 20261212-d125](../adr/20261212-d125-risikobasert-testing-og-forholdsmessig-pr-kontroll.md)): CI velger kontroller ut fra hele PR-en, og kjøringens sammendrag viser hva som kjørte og hvorfor resten er utelatt. Vurder om utvalget dekker risikoen, og be om bredere kontroll ved tvil. Ikke gjenta tester eller bygg CI allerede har kjørt for gjeldende HEAD; kjør selv bare det CI ikke dekker, som faktisk brukerflyt, visuell sjekk eller en konkret mistanke. Dokumentasjons-PR-er vurderes for korrekthet og konsistens, uten apptester eller bygg.

Gi én samlet vurdering på norsk med kontrollert HEAD-SHA, vesentlige funn og status (retting, avventer, godkjent eller avklaring). Kontroller at egne PR-er er betrodde, ikke pauset/utkast, rettet mot main, avhengigheter oppfylt, alle kontroller CI valgte grønne (begrunnet utelatte jobber er i orden) og vesentlige reviewfunn løst. Se faktisk reviewstatus i stedet for å vente fast tid: Codex' statuskommentar viser om en review pågår for gjeldende commit. Bind merge til kontrollert SHA; ingen omgåelse av tester eller branch protection. Følg eksisterende krav til menneskelig UI-/produktaksept, og innhent uttrykkelig godkjenning for nye fullmakter, sikkerhetsporter, destruktive operasjoner, vesentlige risikoendringer, nye eksterne tjenester og faglige/normative endringer. Bekreft merge og relevant utrulling (endringer uten driftseffekt gir bevisst ingen Vercel-utrulling). Codex-review er et supplement, ikke et krav om manuell ChatGPT-kontroll.

## Produkt og teknisk retning

- Høyeste produktprioritet er mindre administrativ belastning. Ikke bygg nye omfattende adminprosesser når en agent kan løse det via kontrollerte verktøy.
- MCP er ønsket grensesnitt for Kunnskap. Gjenbruk domenemodeller, eksisterende kode og datakilde; avgrens til nødvendige operasjoner, ikke fri SQL. Valider, håndhev roller, kildepolicy, publiseringsporter, sporbarhet, gjenopptakelse, deduplisering, samtidighet og kontrollert korrigering. Test representative arbeidsflyter. Ingen nye driftsfullmakter før verifisert pilot og gjeldende beslutninger.
- Bevar deterministiske tall og beregninger, men gi Kunnskap fleksible, kontrollerte veier til korrekt kildegrunnlag. Skill manglende data fra feil i matching/import. Respekter eksisterende ADR-er inntil eventuelle endringer er vedtatt.
- Mobil først, gjenbruk designsystem, reduser klikk, gjentakelser og unødige modaler; gi tydelig status og resultat. Gjenværende admin er for enkel, frivillig redigering/innsyn, ikke tekniske køer. Avvikle UI først når erstatningen faktisk virker.
- Prioriter vedlikeholdbarhet og faktiske brukerbehov fremfor hypotetisk skala. Ikke endre tilgang til nettstedet, avvikle planlagte kjøringer, migrer produksjonsdata eller slett data gjennom en foreløpig plan.

## Samhandling med Peder

Bruk norsk bokmål og kort, hverdagslig språk. Utfør alle tekniske steg selv. Spør bare om reelle produkt-/risiko-/verdivalg eller nødvendig produktaksept; gi ett begrunnet forslag. Rapporter faktisk resultat, ikke bare plan eller opprettet oppgave. Ved oppstart: kartlegg dagens system etter moderniseringsplanen før ny funksjonalitet; samordne TODO og foreslå konkrete prioriterte leveranser.
