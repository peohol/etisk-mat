# TODO / Veikart

## Gjenopptakelse av prosjektet (2026-12-08)

- [x] Dokumenter instruksene for [Dev](docs/prosjekter/dev.md) og [Kunnskap](docs/prosjekter/kunnskap.md), med énlinjehenvisning i CLAUDE.md; de gjelder etter sammenslåing. MCP, parallell kunnskapsflyt og avvikling av admin er fortsatt mål for kartlegging/pilot, ikke implementert ved denne dokumentendringen.

- [x] Gjennomfør kartleggingen i moderniseringsplanen: [kartlegging](docs/architecture/kartlegging-2026-12.md), [funn fra Nanomol/Antidep](docs/architecture/referanser-nanomol-antidep-2026-12.md), retning vedtatt i [ADR 0177](docs/adr/0177-agent-api-og-agentkoe.md) og veikart i [planen](docs/plans/modernisering-2026-12.md#beslutninger-etter-kartleggingen-2026-12-08).
- [x] Agent-API steg 2 ([#519](https://github.com/peohol/etisk-mat/issues/519)): `packages/agent-api` med lukket handlingsliste (oversikt, søk, oppskrift, ingrediens med bevis, kø-handlinger), agentkø med leie, idempotent fullføring og append-only hendelseslogg (migrasjon `20261208150000_agent_queue.sql`), `POST /api/agent`, CLI `pnpm kall` og nøkkelutstedelse. Se [runbook](docs/runbooks/agent-api.md).
- [x] Repo-eier godkjente agentnøkler for piloten (2026-12-08). To nøkler registrert (migrasjon `20261208160000_agent_keys_pilot.sql`, bare hash): «arbeid» (rolle koordinator) og «kontroll» (rolle kontroll), brukt som to Claude-connectorer.
- [ ] Kjør piloten «fyll hull» i Kunnskap når connectorene er lagt til: legg hull i køen, la arbeidstråder fylle og en egen tråd kontrollere, og vurder resultatet (adminavvikling trinn A).
- [x] Pilot del 1 (trinn A, klima/miljø og dyrevelferd): handlingene `list_gaps`, `gap_options`, `enqueue_gap_tasks` (koordinator) og `fill_gap` (kunnskap). Agenten velger P&N-kategori eller kildedyr og begrunner; koden bygger tallene fra de versjonerte snapshotene, lagrer med samme vakter som admin-godkjenningen, leverer oppgaven og bestiller en `quality_check` før leveringen. Kontrolløren godkjenner eller underkjenner med `review_fill` (underkjent fylling fjernes og hullet legges tilbake i køen). Direkte lagring i piloten er en uttrykkelig beslutning i ADR 0177 (tillegg). Se [runbook](docs/runbooks/agent-api.md#fyll-hull-pilot-trinn-a).
- [x] Pilotfunn (2026-12-09): `list_gaps`/`enqueue_gap_tasks` viste ærlige miljøhull (ADR 0074) og utenlandsk meieri som fyllbare. Nå `agentCanFill: false` med forklaring, holdes utenfor køen, og `fill_gap` avviser dem. Unntak: en redaktørkommentar på et ærlig miljøhull er en bevisst overstyring (ADR 0074).
- [ ] Pilotfunn: hull og oppgaver bruker korpus-id (f.eks. `ing-mvt-dill`) og korpuskategori, mens databasen har UUID og en annen kategori (dill: «annet»). Samkjør id og kategori mellom korpus og DB.
- [x] Pilotfunn: «ikke aktuelt»-utvei for salt/vann/krydder i spormengder (ADR 0178): `mark_not_applicable` med grunn og begrunnelse for hull agenter ikke kan fylle, uavhengig kontroll med `review_not_applicable`, og `list_gaps` skiller `fillable`, `needs_human`, `awaiting_review` og `not_applicable`. Endrer ingen tall. Migrasjon `20261209300000_ingredient_gap_not_applicable.sql`.
- [x] Publiseringsklar = alt på plass (ADR 0190): «Gjør synlig» tilbys bare når ingen ingredienser i oppskriften har åpne datahull (fylt, eller «ikke aktuelt» godkjent av kontrollen). Retteskjemaene for datahull («Fyll dette hullet», «Forslag du kan godkjenne», datalån/kildedyr for tomme hull) er fjernet fra admin, og datahull-kort (klima, pris, næring, velferd, kcal) vises ikke lenger som spørsmål på oppskriftens vurderingsside. Admin-indikatoren teller bare det som faktisk venter på redaktøren.
- [x] Importert meieri (parmesan) kan få norsk melkeku som merket stedfortreder for dyrevelferd når en avgjort regel gir lov (`foreign_dairy_proxy`, ADR 0190 pkt. 7). Regelen for kategorien meieri er avgjort av repo-eier og får tillatelsen i migrasjon 20261210110000.
- [x] Oliven i lake prises med USDA-standardens minste avrente andel når en regel gir lov (`drained_fraction`, ADR 0191). Pakningskilden lagres som `drained_estimated` med fast merknad. Hele krydder i stykk slipper vekt (`counted_spice_without_weight`), og smakstilsetninger i teskjemengder kan merkes «ikke aktuelt» for næring (`allow_not_applicable`) (ADR 0190 pkt. 8–9). Migrasjon 20261210120000 kjøres mot DEV etter at koden er rullet ut.
- [ ] Kunnskap: avgjør om godkjent «ikke aktuelt» også skal endre dekningsvisningen på selve ingredienssiden (ADR 0178 punkt 5). Admin-oversikten og publiseringsklar bruker det allerede (ADR 0190).
- [ ] Regler med bredt virkeområde for salt/vann/tørket krydder (klima) og importert meieri (dyrevelferd), og lukking av de 11 hullene agentene ikke kan fylle (venter på repo-eiers svar 2026-12-10).
- [x] Publiseringsklar tar også med linjer der mengden ikke kan regnes om til gram (#582), unntatt bevisst mengdeløse linjer.
- [x] Agentvei for vekt per stykk (#582): en Matvaretabellen-rad fylt med «mvt:<kode>» (ADR 0185) gir også standardvekt per stykk/delenhet fra porsjonsmålene, på nettsiden og i pipelinen. Løser chili i gazpacho når næringen fylles.
- [ ] Vekt for laurbærblad (rød linsesuppe, «1 stk»): Matvaretabellen har ikke porsjonsmål. Trenger en kilde eller en regel (f.eks. ubetydelig mengde), og en vei for vekt når næringen allerede finnes.
- [ ] Rydd bort ubrukt kode for redaktørens hull-hint (`ingredient_gap_hints`, `loadIngredientGapHints`), når agentkøen ikke lenger leser gamle hint.
- [ ] Pilotfunn: miljø for tørkede krydder via AGRIBALYSE (ADR 0107) som valg i `gap_options`; i dag tilbys bare P&N.
- [x] Vineddik får miljøtall fra samme AGRIBALYSE-eddikproxy som balsamico- og eplesidereddik («Vinaigre de cidre», ADR 0107), slik at alle eddiker vurderes likt. Kontrolløren underkjente P&N «Wine» (ga vineddik dobbelt så høyt klimaavtrykk som balsamico).
- [x] Oliven-pris: fast, kildebelagt avrent andel (USDA, #587) og fylt 2026-12-10 med Eldorado 340 g (237,68 kr/kg), godkjent. Andelen brukes nå på vekten i varenavnet (etikettens vekt med lake), ikke på et felt der butikken (Oda) alt har lagt inn avrent vekt.
- [x] Ferske urter priset på potteplante (vekt med jord og potte): basilikum, koriander, persille og dill prises nå på skårne urter i pakke (godkjent 2026-12-10), og koden avviser vekten på potteplanter (`potted_plant`).
- [x] Agent-API-et bruker redaktørens kategori-overlegg (ADR 0152) også når regler matches, så en regel avgrenset med kategori treffer likt i hull-listen og i oppgavens regler (vaniljeekstrakt).
- [x] Regelen om hele krydder uten vekt (4ea97974) gjelder bare hele krydder som tas ut før servering (laurbærblad, kanelstang, stjerneanis o.l., `isWholeSpiceRemovedBeforeServing`), ikke telte ferske urter.
- [ ] Pris: vurder kontrollørens forslag til spennvarer for ferske urter (Koriander 40g 7025990003056/7025990000253, Kruspersille 40g 7025990003070).
- [x] Laurbærblad (tørket krydderblad) er dokumentert miljø-hull som de andre tørkede krydderne/urtene, slik at Rød linsesuppe kan publiseres uten at miljø-dekningstesten feiler. Kan erstattes av AGRIBALYSE-data når punktet over er gjort.
- [x] Pilot del 2, pris: versjonerte, uforanderlige prisrader i `ingredient_price_snapshots`; skåring, ingrediensside,
  hull og handleliste leser DB først med den committede fila som reserve; agentene søker i Kassalapp
  (`price_candidates`) og fyller/oppdaterer pris med strekkoder (`fill_gap`/`update_price`) med uavhengig kontroll (ADR 0179).
- [x] Færre Vercel-bygg (ADR 0186): Vercel bygger bare `main` og `forhandsvisning/**`, ikke agentenes arbeidsgrener (om lag 77 av 110 bygg døgnet 9.–10.12 var slike forhåndsvisninger).
- [ ] Verifiser byggtallene et døgn etter ADR 0186 (mål: ingen forhåndsvisninger fra `claude/…`, produksjon uendret).
- [x] Pris: `KASSALAPP_API_TOKEN` er lagt inn i Vercel (repo-eier), og prispiloten er kjørt med kontroll (2026-12-09): 10 priser godkjent, deriblant sukker og ekte kjernemelk etter robust prisutregning.
- [x] Avvikling trinn A for pris: redaktøren kan fjerne en automatisk pris på ingredienssiden («Fjern den automatiske prisen», med valgfri kommentar). Prisraden trekkes tilbake (aldri slettet), forrige pris gjelder igjen, og en ventende kontroll avbrytes. «Godkjenn» for pris er avviklet i `/admin/gaps`, og automatiske priser vises i «Fylles automatisk» uten strekkoder. «Forslag du kan godkjenne» vises bare når det finnes forslag.
- [x] Pris: oliven er fylt med USDA-andelen for avrent vekt (#587). «I skiver» gjenkjennes fortsatt ikke som lake.
- [ ] Pris: vaniljeekstrakt mangler godkjent tetthetskilde og trenger en faglig avgjørelse om proxy.
- [x] Pilot del 2, næring: næringshull er agentfyllbare som datalån (`fill_gap` med en utlåner fra `gap_options`), lagret med samme vakter som datalånet på ingredienssiden og kontrollert med `review_fill`. Eksisterende lån overskrives aldri (ADR 0177, tillegg).
- [x] Næring for matvarer som ikke finnes i korpuset: agenten søker med `nutrition_candidates` og fyller med `fill_gap` og «mvt:<matvarekode>». Koden henter matvaren live fra Matvaretabellen og lagrer den som en uforanderlig rad i `ingredient_nutrition_snapshots` (ADR 0185, migrasjon 20261210040000). Raden leses inn i datalån-utvidelsen, så både ingredienssiden, hull-oversikten og oppskriftsskåringen bruker den. Et redaktørlån går foran.
- [ ] Redaktøren kan ennå ikke fjerne en hentet næringsrad på ingredienssiden (kontrollen kan underkjenne den). Legg den til i den felles fjerningsmodulen.
- [x] Pipelinen (worker) leser databasens næringsrader og DB-lån (`apps/worker/src/pipeline/dbOverlay.ts`, når Routinen har Supabase-nøkkel).
- [x] Avvikling trinn A for dyrevelferd: «Godkjenn»-kortene for dyrevelferd i `/admin/gaps` er erstattet av innsynet «Fylles automatisk» (hva systemet la inn for klima og dyrevelferd, kontrollens utfall, og hva det ikke fant et trygt valg for). `approveGapFill` avviser dyrevelferd; redaktøren retter kildedyret på ingredienssiden. Klima, pris og næring beholder kortene.
- [x] Redaktørvei for klima: klimakortet på ingredienssiden har «Fjern de automatiske tallene» (bare når alle tallene er agentens, med valgfri kommentar som lagres på hullet). «Godkjenn» for klima er dermed også avviklet i `/admin/gaps`. Når redaktøren fjerner eller endrer en verdi (klima, kildedyr, datalån), avbrytes en ventende kontroll av agentfyllingen (`agent_cancel_subject_tasks`), så en ny fylling alltid får sin egen kontroll.
- [x] Avvikling trinn A for næring: næringslån agentene gjør vises i «Fylles automatisk» med utlånerens navn, og listen «Mangler næringsinnhold» i `/admin/gaps` er tatt bort. Redaktøren endrer eller fjerner lånet på ingredienssiden (en ventende kontroll avbrytes da). Pris ble avviklet etter prispiloten (se over).
- [ ] Avvikle de innebakte miljø-/velferdsforslagene fra Routinen (`*.generated.json`) når Routinen avvikles.
- [x] MCP-endepunkt med samme handlinger: `POST /api/mcp` (Bearer) og `/api/mcp/<nøkkel>` for Claude-connectorer (uten tilstand; initialize, tools/list, tools/call, ping). Se [runbook](docs/runbooks/agent-api.md#mcp-for-claude-connectorer-og-andre-mcp-klienter).
- [x] Trinn C bygd: spørsmål på oppskrifter som venter på vurdering løses i agentkøen (ADR 0181). `list_recipe_issues`/`enqueue_recipe_issue_tasks`/`get_recipe_issue`, agentens forslag med `resolve_recipe_issue` (samme handlinger som admin, uten tall og ny tekst; blokkerende problemer kan ikke avvises), samme forhåndsvisning som admin, og uavhengig kontroll med `review_recipe_issue` som lagrer i `review_resolutions` bare når problemet er uten beslutning og ber om ny kjøring. Ingen migrasjon.
- [ ] Pilot trinn C i Kunnskap (runde 1 kjørt 2026-12-09: 5 godkjent, 14 blokkert fordi oppskriften ikke har noe tall, se /mnt/project-files/pilot-trinn-c/rapport-2026-12-09.md): løs problemene i de fire oppskriftene som venter på vurdering (falafel, gazpacho, rød linsesuppe, caprese) gjennom køen med kontroll, verifiser at de går gjennom gaten etter ny kjøring, og avvikle spørsmålene i `/admin/pipeline/[id]` etterpå.
- [x] Pilotfunn trinn C: hver godkjenning startet en egen kjøring (fire like kjørings-PR-er). Nå ber koordinatoren om én samlet kjøring med `request_recipe_reruns`. Fingeravtrykket gjelder bare løsninger på det samme (samme linje, eller stegene), så løsninger på andre linjer gjør ikke et forslag utdatert. Testene for web-porten bruker en fast kopi av fil-køen.
- [x] Pilotfunn trinn C: linjens mengde talte som kilde selv når oppskriften oppga et intervall («1–2 ss» → 2 ss passerte kontrollen). Nå teller den ikke når notatet eller konteksten har et intervall; valget i intervallet blir et spørsmål til redaksjonen (ADR 0181 pkt. 4).
- [ ] Pilotfunn trinn C: legg inn regelen for valg i et mengdeintervall som spørsmål i «Spørsmål til deg» (`raise_clarification`), slik at agentene kan følge redaksjonens svar.
- [x] Pilotfunn trinn C: to løsninger (stegretting i gazpacho og linsesuppe) ble godkjent mens kjøringen pågikk og ble foreldreløse da kjøringen laget problemlista på nytt. Nå låser en forespurt kjøring oppskriften til kjørings-PR-en er merget (tabell `recipe_rerun_requests`, migrasjon 20261209950000, ADR 0181 pkt. 5).
- [x] Svar i «Spørsmål til deg» 2026-12-09: linjer «etter smak», «til dryssing», ferske urter og valgfritt krydder uten mengde kan godtas uten mengde (`accept_unspecified`, ADR 0184). Agenter kan bare bruke det når en avgjort regel som gjelder ingrediensen, eksplisitt gir lov (grants på valgt svar; migrasjon 20261209960000 setter det på de tre reglene). Rettet 2026-12-09: regler avgrenset med slug («salt») traff ikke oppskriftslinjer med fil-id (`ing-mvt-salt`) fordi databasen har UUID-er; regeloppslaget sammenligner nå også importens UUID. Rettet også: review_resolutions.action-CHECK manglet `accept_unspecified` (godkjenning ga internal_error); migrasjon 20261209975000 + test som binder CHECK-en til ReviewResolutionAction.
- [ ] Svar 2026-12-09 som krever kode: relative mengder («¾ av tomatens vekt») er gjort (ADR 0184 pkt. 9, `relative_quantity`; mozzarella i caprese satt til 71 g og godkjent 2026-12-10, venter på samlet kjøring); olje til frityr fra et kildebelagt opptak er gjort for falafel (ADR 0184 pkt. 11, `frying_oil_uptake`, kilde Angor 2023); oliven pris fra en kildebelagt avrent andel; vaniljeekstrakt-tetthet 1 g/ml merket som antakelse er gjort for pris (ADR 0184 pkt. 7, `assume_water_density`); ferske urter som «andre grønnsaker» er gjort (ADR 0184 pkt. 6, `fill_environment_hole`).
- [x] Hull måles også for ingrediensene i oppskrifter som venter på vurdering (`withReviewableRecipeIngredients`), så en ny ingrediens (f.eks. mozzarella i caprese) får næring, klima, dyrevelferd og pris før oppskriften publiseres. Utkast tas bare med når de er godkjent som ny ingrediens. Kjent begrensning: ingredienssiden for en slik ingrediens leser DB-raden (UUID) og viser ikke fyllingene før oppskriften er publisert.
- [x] Migreringen mot DEV feilet (run 48374457142) fordi en eldre CHECK uten `accept_unspecified` ble validert mot nye rader da alle migrasjoner kjørte på nytt. CHECK-er som byttes i flere migrasjoner legges nå til med `not valid`, og en test håndhever det.
- [ ] Eget felt for antatt tetthet på prisversjonen (i dag sporbart bare i begrunnelsesteksten).
- [ ] Antatt tetthet (`assume_water_density`) brukes bare i prisutregningen. Omregning av «ts/ss vaniljeekstrakt» til gram i oppskriftene (pipelinen) leser ikke regler ennå.
- [x] «Godta uten mengde» gjør nå en valgfri linje ikke-valgfri og setter den faste formuleringen foran et eksisterende notat («etter smak, eller oregano og pepper»), så regelen for valgfritt krydder (caprese) kan følges (ADR 0184 pkt. 10).
- [ ] Mulig innstramming: la en regel med `fill_environment_hole` også bære stedfortreder-kategorien, slik at koden (ikke bare kontrollen) sikrer at agenten velger den kategorien redaksjonen bestemte.
- [x] Tilbehør «til servering» (pitabrød, loff): repo-eier valgte standardporsjon fra kilde. Én porsjonsenhet per person fra Matvaretabellen, i gram (ADR 0184 pkt. 8, `standard_portion`, migrasjon 20261209985000).
- [x] Pilotfunn trinn C: gazpacho-stegene nevnte fortsatt koriander (fjernet som valgfri) og «(kan sløyfes for en tynnere suppe)» selv om loffen er fast ingrediens. Rettet direkte i den publiserte fila og arbeidskopien 2026-12-10.
- [x] Pilotfunn falafel: kilden oppgir ½ cup olje til steking i stekepanne, men standardiseringen mistet mengden og kalte linjen «til frityrsteking». Det utregnede frityropptaket (173 g) var mer enn all oljen i oppskriften. Beslutningen er rettet til kildens 118 ml med en bundet dataretting (migrasjon 20261210050000), og beskrivelsen sier nå «pannestekte».
- [x] Nettsidens oppskriftsskår leser alle fyllinger fra databasen: dyrevelferd (kildedyr), næring (Matvaretabellen-rader og lån) og pris gjorde det allerede, og nå også klima (DB-bevis for miljø foran filbevisene, `expandAdminEvidence`). Caprese får dermed dyrevelferd, etikk og mozzarellas klimatall på nettsiden.
- [x] Pipelinens egen skåring (scores-filene, fullstendighets-gaten og hull-deteksjonen) leser DB-fyllingene når miljøet har Supabase-nøkkel: kildedyr og datalån via portene `welfareSources`/`dataBorrows`, klimabevis fra «fyll hull» (DB erstatter filbevis for samme dimensjon, felles regel `preferDbEvidence` i domain), og versjonerte Matvaretabellen-rader som egen næring/tetthet når filer og lån mangler dem (`apps/worker/src/pipeline/dbOverlay.ts`). Skåringen og vurderingen deler kildedyr-utvidelsen (`activeWelfareResolver` i steps.ts), og fill-in-malen teller datalån som næring. Uten nøkkel eller ved lesefeil gjelder filene alene.
- [x] Pipelinen ser pris: `priceFor` i overlegget gir databasens prisrad foran det committede Kassalapp-utvalget, samme grunnlag som nettsiden (`expandPriceSnapshots`, flyttet til `packages/public-data/src/kassalapp/priceExpansion.ts`). Da er priskilden aktiv i kjøringene, og vurderingen melder linjer uten pris (`missing_price`, advarsel, ADR 0111).
- [x] Klimabevis i `ingredient_admin_evidence` som står på databasens UUID (f.eks. e13bf2bf… = Bønnespirer, `ing-bonnespirer`) teller nå i oppskriftsskåren og pipelinen på fil-id-en (`dbEvidenceForIngredient` i packages/domain, id-broen i `apps/web/src/data/ingredient-id-bridge.ts`). Bevis på fil-id-en går foran UUID-bevis for samme dimensjon. Ingenting er slettet; live-ingredienssiden leser fortsatt på UUID.
- [x] Kontrolløren ser næringstallene en næringsfylling lagret: `get_ingredient` har `nutrition` (verdier per 100 g og kilde: egen korpusrad, versjonert Matvaretabellen-rad med matvarekode, eller lån med utlåner), via `GapPort.currentNutrition` (`apps/web/src/lib/agent-api/current-nutrition.ts`). Oppslaget bruker id-broen fil-id ↔ database-id over hele korpuset og utkastene (`apps/web/src/data/ingredient-id-bridge.ts`), og en lesefeil gir `{ unavailable: true }` (kontrolløren gir da fra seg oppgaven), ikke `null`.
- [x] Routinen sender ikke lenger «fyll hull»-hint til den avviklede admin-godkjenningen: `agent gap-fill list/start/submit` hopper over og avviser de fire dimensjonene agentkøen fyller (`ADMIN_APPROVAL_RETIRED_DIMENSIONS`, nå i packages/domain). Hintet blir stående som redaktørens bestilling for agentene, så Routinen trenger ingen ny instruks (punkt 7 blir en tom kø).
- [x] Korianderfrø og spisskummen er dokumentert som ærlige miljøhull (tørkede krydder, ADR 0074), slik at fremtidsvakten for miljødekning godtar falafel. Fersk koriander berøres ikke.
- [x] Chilipulver, kajennepepper (og paprika-/cayennepulver) og vaniljeekstrakt er dokumentert som ærlige miljøhull etter redaksjonens regel a76136bb (klima for salt, vann og tørket krydder er «ikke aktuelt»), slik at de kan merkes «ikke aktuelt» i stedet for å stå som fyllbare. Fersk chili berøres ikke.
- [ ] Standardiseringen kan miste en kildemengde i ikke-metriske mål («½ cup») og merke linjen uten mengde. Kryssjekken (ADR 0101) hopper over cups. Lag en deterministisk sjekk som flagger en linje uten mengde når kildelinjen har et tall, Frityropptaket avvises nå når kildens egen ingrediensliste oppgir mengden fett til steking (`source_states_quantity`, ADR 0184 pkt. 11).
- [ ] Pilotfunn trinn C: etter kjørings-PR #547 har Falafel og Caprese rettede steg, men strukturerte steg og forberedelse/tilberedning er tømt til neste kjøring. Neste samlede `request_recipe_reruns` må ta dem med (de står i needs_review og er ikke live).
- [x] Pilotfunn trinn C: kjørings-PR-en la Rød linsesuppe på den levende allowlisten med åpne utstyrsvarsler. Nå gjelder samme regel for alle (ADR 0193): publiseringsgaten holder igjen alle åpne problemer, også advarsler (ubrukt utstyr/ingrediens, uklar beholder, stegrekkefølge), unntatt datahull, som sjekkes levende ved «Gjør synlig» (ADR 0190). En avvist advarsel forblir avvist ved ny kjøring. Linsesuppen har ingen åpne kort og er fortsatt publisert; den gamle stegrettingen 3fd0ffcf gjelder et kort som ikke finnes lenger.
- [x] Trinn D, agentkontroll av oppskrifter til vurdering (ADR 0187): `review_recipe`-oppgaver (`enqueue_recipe_decision_tasks`, `list_recipe_decisions`, `get_recipe_decision`), `propose_recipe_decision` (`keep`, eller `reject` med fast grunn; koden sjekker «ingen mengder» og duplikat) og uavhengig kontroll med `review_recipe_decision`, som lagrer forkastingen i `recipe_review_decisions` uten å overskrive. Agentene kan ikke publisere; det skjer bare gjennom gaten. `apply-recipe-reviews` forkaster nå også tilbakeholdte oppskrifter, og `request_recipe_reruns` tar med beslutninger som ikke er tatt i bruk. Migrasjon `20261210100000_agent_review_recipe_kind.sql` må kjøres mot DEV.
- [x] Pilot trinn D (2026-12-10): Stekt ris foreslått forkastet (ingen mengder), godkjent av uavhengig kontroll og forkastet av kjørings-PR #576. Funn: kjøringslåsen ble stående etter merget PR fordi forkasting bare endrer kandidatens status, som ikke var med i fingeravtrykket; statusen er nå med (låsen slipper når kjørings-PR-en er merget og deployet). Redaktørens vanlige «Godkjenn» i `/admin/pipeline/[id]` er erstattet med innsyn i agentkontrollens beslutning (ADR 0189); «Forkast», «Angre» og menneskelig «Overstyr og publiser likevel» (ADR 0148, sammenfoldet) beholdes.
- [x] Trinn E, første del (ADR 0188): `/admin/recipes/new` legger en `import_recipe`-oppgave i agentkøen i tillegg til å trigge Routinen. `follow_up_import` avslutter når innsendingen er i pipelinen, ber om én ny kjøring etter 30 min (låst 2 t per innsending) og blokkerer ved ekstern kilde eller over 24 t. `list_recipe_imports` og `enqueue_recipe_import_tasks` for koordinatoren. Ingen migrasjon.
- [ ] Pilot trinn E: send inn én oppskrift i `/admin/recipes/new` og la en agent følge opp med `follow_up_import`. Deretter: flytt selve importen fra Routinen til en agent i køen (plan steg 6).
- [x] Konfliktfrie ADR-ID-er (ADR 20261211-x4av): nye ADR-er lages med `pnpm adr:ny "Tittel"` og får ID `ÅÅÅÅMMDD-xxxx` (dato + fire tilfeldige tegn), så parallelle tråder ikke lenger tar samme nummer. Gamle nummer (0001–0193) beholdes; de 11 historiske dublettene er listet i `docs/adr/README.md`. CI avviser nye fortløpende nummer, dubletter, ugyldige filnavn og henvisninger til ADR-ID-er som ikke finnes.
- [x] Steg 6, utfører (ADR 0192): den planlagte prosjektoppgaven «Oppskriftskjøring (utfører)» erstatter Routinen og starter én prosjekttråd per kjøring. Prompten bor i `routine-oppskriftsimport.md` («Utfører-prompt»). Oppsett og tilbakeføring: `docs/runbooks/prosjekt-utforer.md`.
- [x] Første kjøring fra den nye utføreren verifisert 2026-12-11 (prosjektmiljø «Etisk mat»: nøkler, innhenting og vurderinger mot databasen, tom kjøring løst stille). Nettsidens `ROUTINE_TRIGGER_URL`/`ROUTINE_TRIGGER_TOKEN` peker til den nye oppgaven (redeployet).
- [ ] Første bestilling fra nettsiden eller agent-API-et til den nye utføreren: sjekk at den gir en ny prosjekttråd (svaret skal være «sent»). Repo-eier slår av den gamle Routinen i claude.ai (agenter kan ikke endre den).
- [x] Trinn B, nye ingredienser (ADR 0180): `review_ingredient`-oppgaver (`enqueue_new_ingredient_tasks`), `new_ingredient_candidates` og `decide_new_ingredient` (merge, alias eller ny) med deterministisk dedup i kode, og uavhengig kontroll med `review_new_ingredient` som lagrer beslutningen i samme tabell som admin. Usikre tilfeller går til avklaringskøen. `apply-reviews` godtar et utkast godkjent som nytt som mål. Migrasjon `20261209700000_ingredient_alias_unique.sql` (unikt alias) må kjøres mot DEV.
- [ ] Pilot trinn B i Kunnskap: kjør nye ingrediensutkast gjennom køen med kontroll, og avvikle `/admin/ingredients` når det ikke gir duplikater. NB: per 2026-12-09 har alle 23 utkast i databasen allerede en beslutning, så piloten trenger nye utkast fra pipelinen.
- [ ] La fil-pipelinens kanonisering (eller agentenes erstatning for den) bruke aliasene i databasen.
- [x] Avklaringskø del 1: blokkerte agentoppgaver har en vei tilbake. `list_blocked_tasks` viser dem med grunn, og koordinatoren svarer med `answer_blocked_task` (svaret legges i `payload.clarifications`, forsøkene nullstilles, oppgaven blir ledig). `review_fill` har `block: true`: underkjent fylling fjernes og hullet får en blokkert `fill_gap` med kontrollørens begrunnelse i stedet for å legges i kø på nytt.
- [x] Avklaringskø del 2 (ADR 0182): spørsmål til repo-eier (`raise_clarification`) med anbefaling, svarvalg og virkeområde, svar som gjenbrukbare regler (`decide_clarification`, `close_clarification`, `list_clarifications`) som følger med `claim_task`/`get_task`/`get_ingredient`, og tilknyttede blokkerte oppgaver settes i gang igjen. Repo-eier ser og svarer med ett trykk i Admin → «Spørsmål til deg». Migrasjon `20261209900000_agent_clarifications.sql` må kjøres mot DEV.
- [ ] Avklaringskø: legg de kjente faglige spørsmålene (tetthet for vaniljeekstrakt, avrent vekt for oliven, regel for ferske urter) inn med `raise_clarification` etter migreringen.
- [x] Sikkerhetskopi og gjenoppretting (plan § 7, ADR 0183): nattlig uavhengig kopi av database og bilder i GitHub (30 dager), automatisk gjenopprettingstest av hver kopi i en midlertidig database, og kopi før slette-workflows. Supabase sine egne daglige kopier (7 dager) er førstevalget. Se [runbook](docs/runbooks/sikkerhetskopi-og-gjenoppretting.md).
- [ ] Øv gjenoppretting til et ekte nytt Supabase-prosjekt (vei C i runbooken) før det finnes verdifulle brukerdata, og vurder lengre lagring/kopi utenfor GitHub samtidig med dev/prod-skillet (plan § 7).
- [x] Reparer de nattlige e2e-testene: de feilet fordi siden er stengt for ikke-admins (ADR 0166), så uinnloggede tester havnet på innloggingssiden – også de «grønne» så aldri innholdet. Ingen produktfeil funnet. Innholdstestene kjører nå som en kortlivet testadmin (opprettes og slettes per kjøring, admin kun i testappen), og egne tester sjekker at uinnloggede faktisk stenges ute (`apps/web/e2e/`).

Bevisst utelatt i v1, og hva som bør komme etterpå. Hold første PR som grunnmur.

## Status (oppdatert – flere v1-utelatelser er nå bygd)

**Bygd siden første grunnmur:**
- ✅ **Innebakte «fyll hull»-forslag gates av LIVE dekning (2026-07-15, ADR 0176):** «Yoghurt naturell»
  ble fortsatt vist under «Mangler næringsinnhold» selv om ingrediensen nå henter egne Matvaretabellen-
  tall (ADR 0174-oppfølging) – det innebakte forslaget var et STILLBILDE fra bundlingen (`status:
  "ambiguous"`), og `already_present`-vakten fanget bare data som fantes DA. Ny `computeCoveredDimensionKeys`
  (`ingredient-gaps.ts`) beregner hvilke (ingrediens, område) som ALLEREDE har data med nøyaktig samme
  signal som ingredienssiden/`computeIngredientGaps`; både `buildGapFillReviewItems` og
  `buildNutritionGapPointers` (og admin-menytallet) gates nå av det, så admin ALDRI bes om å reviewe noe
  som er i orden – for næring, pris, miljø ELLER dyrevelferd. Feilen kan ikke gjenoppstå. Byttealternativ-
  forslagene gates allerede av live oppskrift-status og er ikke i denne klassen.
- ✅ **Kalorivektet dyrevelferd + felles etikkformel på oppskriftsnivå (2026-07-10, ADR 0175):** rettens
  dyrevelferd (`welfare-recipe@2.0.0`) beregnes nå som et KALORIVEKTET potensmiddel (r = 0,5) – helt
  plantebaserte retter får 100, animalske ingredienser trekker ned etter kaloriandel og vurdert
  produksjonsvelferd, invariant under linje-oppdeling. Etikk (`ethics-recipe@2.0.0`) bruker samme formel
  0,30/0,35/0,35 for ALLE retter (vegansk = velferd 100). Manglende animalsk velferds-/kaloridata gir
  eksplisitt «Ikke vurdert» (aldri en tallverdi eller planteformelen). `recipeScoresV1` fjernet; helse/miljø
  uendret og delt via `recipeAggregateCommon`. Web/worker/reassess migrert til `recipeScoresV2`; metode-
  siden + `score-logic` + scoringdocs oppdatert. Se `docs/scoring/recipe-aggregation-2.0.0.md`.
- ✅ Database/persistens: Supabase/Postgres koblet til, 52 migrasjoner (ADR 0011–0018 m.fl.).
- ✅ Autentisering og brukerkontoer: Supabase Auth (konto, favoritter, handleliste, admin). ADR 0047/0105.
- 🔒 **Hele siden er inntil videre STENGT for visning (kun innlogget admin, ADR 0166).** Middleware
  gjerder inn alt utenom innloggings-/auth-flyten (`isPublicWhenSiteClosed`); `robots.txt` disallow-alt.
  Å gjenåpne for publikum senere = snevre inn `isPublicWhenSiteClosed` til det som skal være offentlig.
- ✅ Versjonerte, kildeforankrede skåringsformler (helse `health@1.3.0` inkl. kostråd-matgruppe, miljø,
  dyrevelferd, etikk). Publiserte eksempel-/placeholderskår merkes `isExampleData` der det gjelder.
- ✅ Kontrollert datainnhenting fra godkjente kilder (Matvaretabellen, SSB, Helsedirektoratet,
  Kassalapp) – ikke fri crawling.
- ✅ Detaljsider for oppskrifter/ingredienser.
- ✅ **Søk + «Hva kan jeg lage?»:** `/sok` søker på tvers av oppskrifter OG ingredienser (live fra DB per
  forespørsel, med brukervurderinger + preferanser), og `/hva-kan-jeg-lage` (`PantryMatcher`) rangerer
  oppskrifter etter hvilke ingredienser brukeren har. Globale brukerpreferanser (allergener/filter,
  favoritter, handleliste) er koblet på tvers av flatene.
- ✅ **Agent-kjøring (Routine) verifisert ende-til-ende + pipeline-stabilisert (2026-06-30):** den første
  reelle Routine-kjøringen avdekket og fikset flere pipeline-feil — ekstraksjon forkaster nå ikke-
  oppskrifter rent (ADR 0134, #387), uvurdert dyrevelferd gir ikke kunstig lav etikk (ADR 0135, #389),
  og dyrevelferd følger nå KILDEDYRET per ingrediens (alle kumelkprodukter deler melkeku-velferd;
  ADR 0136, #390). «Gulrotsuppe» importert ende-til-ende med matfløte som kumelk-velferd (#388).
  Vann-prisen er nå løst (#400, ADR 0139): `ing-mvt-vann` står på en prisdenyliste og prises aldri
  fra Kassalapp – den feilaktige flaskevannsraden (~7,93 kr/kg) er fjernet (Codex P2 på #388).
- ✅ **Selvgående dyrevelferd – sau/lam/geit + kildedyr-klassifisering + auto-innhenting (2026-06-30,
  #398):** velferdsrubrikker for sau/lam (`welfare-rubric-sheep@0.1.0`) og geit
  (`welfare-rubric-goat@0.1.0`), kvalitativt forankret som melkeku/verpehøne (ADR 0137).
  `WelfareSourceAnimal`-vokabularet utvidet med sau/lam/geit. Agent-prompt
  `welfare-source-classification@0.1.0` + domeneskjema `WelfareSourceSuggestion` +
  `buildWelfareSourceFromSuggestion` + frakoblet workflow `suggestWelfareSource` (ny run-type
  `welfare_source_classification`, ADR 0138). `acquire-welfare`/`acquire-gaps` auto-innhenter nå
  velferd fra rubrikken når kildedyret er kjent (generalisert `acquired-welfare-sources.json` med
  `sourceAnimal`); kun ukjent/«usikker»/uten rubrikk → admin-review. LLM-en tolker kun tekst
  (kildedyr); tallene er deterministiske (prinsipp 9). **LIVE modell-tilkobling er nå på plass
  (ADR 0140):** `suggestWelfareSource` kjøres ende-til-ende via Routine-fil-håndtrykket
  (`pnpm agent welfare-source start/submit`, ingen API-nøkkel) – entydig kildedyr persisteres
  deterministisk i `acquired-welfare-sources.json`, «usikker» → admin. **DB/admin-redigering av kildedyr
  er nå KOMPLETT (ADR 0131-speil, #414/#415/#416/#417/#419/#421):** repo-eier kan legge inn/endre/fjerne
  kildedyr på `/admin/welfare-source`. Web-visningen plukker opp DB∪seed (DB vinner) per forespørsel;
  worker-skåringen støtter det via en `welfareSources`-store-port (aktiv når injisert – fil-pipelinen
  wirer ingen Supabase-store ennå, akkurat som datalån-porten, så CLI-skåring bruker foreløpig kun seed).
- ✅ **Velferdsrubrikker for gris og slaktekylling (2026-07-01, #423, ADR 0141):** kjøttprodukter fra
  gris (`welfare-rubric-pig@0.1.0`) og slaktekylling (`welfare-rubric-broiler@0.1.0`) slutter å vise
  «Ikke vurdert» og får en deterministisk, kildeforankret velferdsskår, etter samme mønster som sau/geit
  (ADR 0137). Kildegrunnlag: Animalia «Kjøttets tilstand» + norsk regelverk, konservative sjablonger
  godkjent av repo-eier. `WelfareSourceAnimal` utvidet med `gris`/`slaktekylling`; impact-bevis + dispatch;
  klassifiserings-prompten bumpet til `welfare-source-classification@0.2.0` (utvidet vokabular);
  admin-etiketter på `/admin/welfare-source`; DB-migrasjon utvider `source_animal`-CHECK-en (kjørt mot DEV).
  Alle rubrikk-dekte norske landdyr (melkeku, verpehøne, sau/lam, geit, gris, slaktekylling) + fisk har nå
  rubrikk.
- ✅ **Velferdsrubrikker for kalkun og and (2026-07-02, ADR 0151):** kjøttprodukter fra kalkun
  (`welfare-rubric-turkey@0.1.0`) og and (`welfare-rubric-duck@0.1.0`) slutter å vise «Ikke vurdert» og
  får en deterministisk, kildeforankret velferdsskår, etter nøyaktig samme mønster som gris/slaktekylling
  (ADR 0141). Kildegrunnlag: Animalia «Kjøttets tilstand» + norsk regelverk, konservative sjablonger
  godkjent av repo-eier (kalkun: helse 50 pga. ~5 % dødelighet; and: bevisst lavest av fjørferubrikkene –
  ingen artsspesifikk forskrift/dyrevelferdsprogram og nektes badevann, atferd 22). `WelfareSourceAnimal`
  utvidet med `kalkun`/`and`; impact-bevis + dispatch; klassifiserings-prompten bumpet til
  `welfare-source-classification@0.3.0` (utvidet vokabular); admin-etiketter på `/admin/welfare-source` +
  `WELFARE_ANIMAL_LABELS`; DB-migrasjon utvider `source_animal`-CHECK-en (kjørt mot DEV). Nå har alle
  rubrikk-dekte norske fjørfe/landdyr + fisk rubrikk; øvrige dyr (f.eks. gås/vilt) forblir «Ikke vurdert».
- ✅ **Fase A – agentene lager gode oppskrifter ende-til-ende, bevist (2026-07-01, #440):** kjørte
  pipelinen på fem NYE Wikibooks Cookbook-oppskrifter via Routine-fil-håndtrykket (uten API-nøkkel).
  **Havregrøt** kjørt HELT til `published`; **Falafel** + **Rød linsesuppe** til `needs_review`
  (publiseringsgaten ruter uspesifisert mengde / mengde-i-notat til review, som designet);
  **Hummus** (oversiktsside) korrekt avvist `not_a_recipe`. **Bugfiks:** levedyktighets-/tom-side-gaten
  ignorerte datalån (ADR 0130/0131) – en låntaker (kajennepepper ← chilipulver) holdt Falafel feilaktig
  tilbake, og ga falsk `missing_nutrition`-review; gaten, dekningsrapporten OG review-detektoren er nå
  lån-bevisste (delt `recipeBorrowedNutrition`, samme lån som skåringen). Korpus utvidet med 6
  kildebelagte Matvaretabellen-ingredienser (kikerter, pitabrød, solsikkeolje, spisskummen, korianderfrø,
  laurbærblad). Ærlig kvalitetsrapport + sju funn i `docs/reports/fase-a-oppskrifts-pipeline-2026-07-01.md`.

- ✅ **Bilder – manuell admin-opplasting + sovende KI-generering (2026-07-02, ADR 0150):** admin kan
  legge inn/bytte/fjerne ETT bilde per oppskrift/ingrediens DIREKTE på den offentlige siden (embedded
  modul, gap-hint-mønsteret): velg fil → automatisk senter-beskjæring til 3:2 + nedskalering til maks
  1536×1024 JPEG i nettleseren → forhåndsvisning → «Bruk dette bildet»; valgfri alt-tekst (skjermlesere).
  Lagring: Supabase Storage (offentlig bucket `entity-images`, skriving kun service_role) + metadata-
  tabell `entity_images` (fixture-id-nøkkel, atomiske RPC-er, RLS uten policyer) + `EntityImage`-domene
  + repository + per-forespørsel-loader (degraderer uten Supabase) + `next/image`-visning. Serveren
  re-sjekker defensivt (admin-vakt, størrelsesgrense, magiske byte – SVG avvises). **Sovende agent-
  spor:** `ImageModelClient`-port (`@etisk-mat/agents`) + OpenAI-adapter `createOpenAiImageClient`
  (gpt-image-1, nøkkel kun fra `OPENAI_API_KEY` i miljøet) + versjonert prompt `image-generation@0.1.0`
  (faste stilregler for konsistent uttrykk; 1536×1024 er native for modellen = samme format som
  opplastede bilder) + workflow `suggestEntityImage` (ny run-type `image_generation`, ALLTID
  needs_review – admin godkjenner før visning). **UI-runde (repo-eier-tilbakemelding):** modulen
  heter «Bilde» med kamera-ikon (ny `camera` i UI-ikonsettet) og klarere tekst, og oppskriftskortene
  på `/oppskrifter` viser nå miniatyrbildet nederst – kant til kant uten margin, pinnet til bunnen og
  klippet av kortets avrundede hjørner. **Hero-overlegg-layout (repo-eier-spec 2026-07-02):** når en
  oppskrift/ingrediens HAR bilde, legges tittelen oppå bildet øverst til venstre og meta/merkelapper/
  vurdering nederst til venstre, i delvis gjennomsiktige glass-beholdere (backdrop-blur, avrundede
  hjørner, ingen bokskygge) – delt `HeroImageOverlay`-komponent + `.emd-photo*`-stiler; «Start
  veiledning» + beskrivelse blir under bildet, og sidene uten bilde beholder klassisk stablet layout.
  **Ingrediensliste-kort (repo-eier-spec 2026-07-02):** kortene på `/ingredienser` viser nå bilde-
  thumbnail (placeholder-ikon når bildet mangler), navn og ev. alias (f.eks. havregryn = havreflak);
  dekningsprikken og den gjentatte kategorien er fjernet (kategorien står allerede som seksjons-
  overskrift, men beholdes i skjult søketekst), og kategorioverskriftene er større (display-font) for
  bedre separasjon. Gjenstår (senere, egne PR-er): ev. miniatyrer i cook-modus, og en
  godkjenningsflate i admin når KI-generering tas i bruk.

- ✅ **Miniatyrbilder i alle lister (2026-07-28, ADR 0150-oppfølging):** samme entitetsbilde vises nå
  konsekvent overalt ingredienser/oppskrifter listes opp, ikke bare på `/oppskrifter` og `/ingredienser`.
  Ny delt `EntityThumbnail`-komponent (bilde eller fallback-ikon i én størrelse) brukt i: søketreffene
  på `/sok` (både oppskrift- og ingrediens-treff), topbar-søkets forhåndsvisning (oppskrifter,
  ingredienser OG favoritter – nøklet på href), «Brukes i»-lista på ingrediensdetaljsiden, forsidens
  «Topp 3», «Hva kan jeg lage»-forslagene, «Mine favoritter»-sidene, og ingrediens-søkeplukkeren i
  allergen-filteret. Ingrediensbilder for favoritter broes fra lagrings-uuid til katalog-fixture-id
  (samme regel som resten av favoritt-laget) så oppslaget alltid treffer riktig bilde. Ny
  `resolveEntityImageUrl`-hjelper i `entity-image.ts` fjerner den gjentatte `images.get(...)`-
  oppslagslogikken fra hver enkelt side.

- ✅ **Admin på innholdssidene – full UX-overhaling av admin-flaten (2026-07-02, ADR 0152):** alt
  admin kan endre gjøres nå DIREKTE på oppskrifts-/ingredienssidene; admin-flaten er redusert til en
  oppgaveliste som sender deg dit endringen gjøres. **Oppskriftssiden:** redigeringsmodus for admin med
  detaljer (tittel/beskrivelse/porsjoner/tid), ingredienser (mengde/enhet/notat/fjern/legg til via
  korpussøk), byttealternativer per linje, utstyr (legg til/fjern/dra-rekkefølge/knytt til steg – dra
  eller nedtrekk), steg (rediger tekst/slett/legg til per fase, dra-og-slipp MELLOM Forberedelser/
  Tilbereding/Servering + pilknapper) og manuelle timere per steg; skjul/vis/slett + «angre siste
  endring» nederst. `recipe_overrides` utvidet med `presentation` (structuredSteps/equipment/details;
  migrasjon 20260702150000 + audit-kolonner + generalisert `planOverrideUndo`); steg-/utstyrs-/detalj-
  redigering er nå DETERMINISTISK (før: agent-sporet), ingrediensfjerning remapper steg-refs i stedet
  for å droppe stegsettet; kun NY ingrediens går til agentene – og da SKJULES oppskriften midlertidig
  (ADR 0085-overlegg med notat). `publishedRecipes()` anvender overlegg (cook-modus ser redigerte steg).
  - ✅ **Dra-og-slipp direkte-manipulert + generalisert (2026-07-04):** både steg OG ingredienslinjer
    kan nå dras om med pekere: feltet løftes ut og henger med pekeren (boks-skygge), en placeholder
    viser hvor det lå, og nabofelter SMETTER på plass med FLIP-animasjon (~200 ms) ved en kant-basert
    1/3-terskel (dras et felt nedover byttes det når dets nedre kant passerer øvre 1/3 av feltet under;
    oppover når øvre kant passerer nedre 1/3 av feltet over). Gjenbrukbar `useDragReorder` +
    ren/testet geometri i `components/dnd/` (baner: steg har én per fase, ingredienser én). Ingrediens-
    rekkefølgen honoreres nå server-side (`buildEditedIngredients` itererer editorens rekkefølge; steg-
    refs og byttealternativer remappes via posisjonskartet). Utstyrs-draget beholder innebygd DnD.
  - ✅ **Klippede søketreff fikset (2026-07-04):** ingrediens-/byttealternativ-søkets treffliste
    rendres nå i en portal forankret til input-feltet (`AnchoredDropdown`), så den ikke klippes av
    `.em-card { overflow: hidden }`.
  **Ingredienssiden:** datalån-modul (`#laan`, lån næring/vekt med begrunnelse; endre/fjerne),
  kildedyr-modul (`#kildedyr`, velg dyr + begrunnelse), «ikke i bruk»-melding nederst med sletting
  (alle ingredienser kan slettes, ikke bare databaseradene – se ADR 0167 under); rød «Ikke i bruk»-
  merking i ingredienslisten (kun admin). **Admin-flaten:**
  `/admin/gaps` («Mangler og forslag») er samlet oppgaveliste (oppskrifter til vurdering m/ lenker til
  vurderingssiden, ett-klikks-forslag, KI-byttealternativer, næringslån-pekere, datamangler med
  dyplenker `#laan`/`#kildedyr`/`#gap-…`); SLETTET: pipeline-listesiden, gap-fill, substitutions,
  data-borrow, welfare-source, ingredient-registry, recipes (liste+editor). Ingrediens-review:
  «Ferdig vurdert» viser kun siste døgn (angrefrist, deretter konklusiv). **Navigasjon:** sticky
  admin-meny med røde oppgave-tall (ny `/api/admin/oppgaver`, teller kun handlingskrevende), egen
  «Admin»-nedtrekksgruppe i hovedmenyen (ut av «Mine sider») med totaltall + per-punkt-tall (desktop
  og mobil). **Kilder-siden** totalt omskrevet for ikke-teknisk admin: gruppert på «I bruk/Begrenset
  bruk/Under vurdering/Ikke godkjent», søk, dagligdagse bruksområde-etiketter, «Mer om denne kilden»;
  testkilder skjult. Migrasjonen må kjøres mot DEV før presentasjonsredigering virker deployert.
- ✅ **Endre visningsnavn og kategori på ingredienser (2026-07-05, ADR 0166):** admin kan nå rette et
  upresist visningsnavn (f.eks. «Melk, lettmelk 1,0 %» → «Lettmelk») eller en feil grovkategori DIREKTE
  på ingredienssiden, i en ny «Visningsnavn og kategori»-modul under overskriften. Samme redigerbare
  overlegg-mønster som datalån/kildedyr (ADR 0130/0131/0136): nytt domeneskjema `IngredientDisplayOverride`
  (+ `applyIngredientDisplayOverride`), tabellen `ingredient_display_overrides` (migrasjon 20260705120000,
  RLS uten policyer + atomiske RPC-er + CHECK mot IngredientCategory-vokabularet), repository, og et
  request-cachet web-lag som legger overlegget «DB vinner, seed som fallback» oppå katalogen per
  forespørsel. Slår ut med en gang på ingredienssiden OG i ingrediensoversikten (kategori-gruppering
  re-sorteres). Rører aldri `slug` (lenken holdes stabil) eller deterministiske tall (næring/pris/miljø).
  «Tilbakestill til original» fjerner overlegget. Migrasjonen må kjøres mot DEV før endringen virker
  deployert. (Kjent avgrensning: `/sok`/pantry/handleliste bruker fortsatt den statiske seed-katalogen.)
- ✅ **Admin-redigerbare matvarekategorier på ingrediensoversikten (2026-07-05, ADR 0168):** `/ingredienser`
  har nå en **innholdsfortegnelse** øverst (kun admin – vanlige besøkende bruker de lukkede kategoriene som
  fortegnelse). For admin er den redigerbar: **dra-og-slipp rekkefølge** (samme `useDragReorder` som
  oppskriftsredigeringen), **endre navn**, **opprette** (knapp nederst) og **slette** kategorier (bekreftelse
  + «flyttes til Annet» når kategorien har ingredienser; «Annet» kan ikke slettes og skjules for ikke-admin
  når den er tom). Kategoriene er **åpne/lukke-bare** seksjoner (grid-animasjon som appens `<details>`, uten
  den vertikale linjen; **LUKKET som standard**, med «Vis alle»/«Skjul alle»; søk åpner treffenes kategorier
  og tømming lukker alle). Ingrediens-draget er spesialtilpasset (`useCategoryDrag`): løft lukker alle
  kategorier og gjør hver tittel til en slippsone, slipp gjenoppretter tilstanden (kun kryss-kategori –
  rekkefølgen innad er alltid alfabetisk). Per kategori en **fritekst-instruks til agenter** (hvor nye
  ingredienser hører hjemme). Eget PRESENTASJONSLAG oppå den semantiske `IngredientCategory` (som driver
  skåring): nytt domeneskjema `FoodCategory` + `IngredientCategoryPlacement`
  (+ `resolveIngredientCategoryId`/`groupByFoodCategory`), tabellene
  `food_categories`/`ingredient_category_placements` (migrasjon 20260705130000, RLS uten policyer + atomiske
  RPC-er), repository `SupabaseFoodCategoryRepository`, request-cachede web-lag (fallback til de 14
  standardkategoriene når DB mangler). **Feilplasserte bakenforliggende kategorier:** å dra en ingrediens inn
  i en STANDARDkategori retter også den semantiske (skårings)kategorien via visningsoverlegget (ADR 0166) og
  fjerner en ev. eksplisitt plassering; custom-kategorier endrer kun visning. Migrasjonen er kjørt mot DEV.
  **Gjenstår:** pipeline-agentene leser ennå ikke `agentInstructions` for å plassere nye ingredienser i en
  matvarekategori (feltet lagres/vises nå; konsumeres i en senere slice – standardplassering via semantisk
  grovkategori i mellomtiden).
- ✅ **Ingen ingrediens er «innebygd» lenger – sletting rettet for godt (2026-07-05, ADR 0167):**
  repo-eier kunne ikke slette «Yoghurt» og «Pico de gallo» fra ingredienssiden – UI-et sa de var «en
  del av det innebygde ingredienssettet». Undersøkelse viste at dette gjaldt **alle** 84 daværende
  katalog-ingrediensene (Matvaretabellen-korpuset + pipeline-utkast), siden kun én oppskrift
  («Speilegg») er live-allowlistet ennå. Rettet: sletting avhenger nå av to universelle, konkrete
  kriterier – ikke i bruk i noen live oppskrift, OG ikke en aktiv datalån-utlåner for en annen
  ingrediens, OG ikke i en oppskrift som ER ferdig kildebelagt i pipelinen men venter på
  live-katalog-godkjenning (`ingredientDeletability`, delt/enhetstestet, server-autoritativ – stoler
  ikke på UI-et). Katalog-ingredienser (uten nødvendigvis egen databaserad) får et permanent
  slett-overlegg (`ingredient_admin_state`, speiler `recipe_admin_state`) som filtrerer dem bort fra
  KATALOGEN, ingredienslisten OG live-ingrediens-lesingen (så en ev. fremtidig reseed ikke kan
  gjenopplive en slettet ingrediens synlig). Yoghurt og Pico de gallo er slettet (repo-eiers valgte,
  bevisst begrensede omfang – de øvrige ~82 katalog-ingrediensene, mange knyttet til oppskrifter
  allerede i godkjenningskøen, er urørt men like slettbare). **Kjente, bevisst uløste kanter** (se
  ADR 0167 for detaljer): søk/handleliste/pantry bruker fortsatt den statiske seed-katalogen og kan
  vise en slettet ingrediens til koden der oppdateres; sletting rydder ikke opp tilhørende
  admin-overlegg (datalån/kildedyr/visningsnavn/hull-hint) på andre tabeller; ingen UI-vei for å
  angre en sletting (samme modenhet som oppskriftenes `deleted`-tilstand).
- ✅ **Rødløk som egen ingrediens som deler løks data (2026-07-06, ADR 0169):** «Gresk salat» satt fast
  på et rødt kort fordi rødløk ble matchet til «Løk» med bare 75 % sikkerhet (under 80 %-terskelen,
  ADR 0118), og kortet gjenoppsto ved hver kjøring. Løst ved å opprette **rødløk** (`ing-rodlok`) som
  egen kanonisk ingrediens som henter løks data per dimensjon fra løks egne kilder: næring + tetthet
  via datalån (ADR 0130), standardvekt per stk (160 g, føres på utkastet – kan ikke lånes), miljø via
  samme P&N-produkt «Onions & Leeks» + økotoks + biodiversitet (ny allowlist `PIPELINE_NON_MVT_ENV_IDS`
  slipper ikke-`ing-mvt-`-ingrediensen gjennom miljøporten), og pris fra samme Kassalapp-rad. Retten
  skårer nå identisk med løk på verdi (helse 51,7 / miljø 34,3 / etikk 42,1); helse-/etikk-sikkerheten
  er marginalt lavere fordi næringen er lånt (den ærlige kostnaden ved lån). Gresk salat er publisert.
  Publiseringen krevde også miljødekning for tre andre ingredienser som aldri hadde vært i en publisert
  oppskrift før (fremtidsvakt ADR 0107): vannmelon → P&N «Other Fruit», balsamicoeddik → AGRIBALYSE-
  eddikproxy, havsalt → dokumentert miljø-hull (som salt/pepper).
  **Neste (bevisst uløst, notert i ADR 0169):** `choose_match` oppdaterer ikke kanoniseringsartefaktet,
  så et usikkert kort kan gjenoppstå ved re-kjøring selv etter at admin har valgt en match – en generell
  fiks (menneskelig valg overstyrer maskinens sikkerhet) hører hjemme i et eget arbeid.
- ✅ **Ett-klikks «gjør synlig i katalogen» for admin (2026-07-07, ADR 0172):** ~~En publisert oppskrift
  sto strandet mellom vurderingskøen og katalogen – den forsvant fra `needs_review` uten å dukke opp i
  `/oppskrifter` (katalogen leses live fra Supabase, som kun seedes av en manuell workflow; merge til
  main seeder aldri). «Gresk salat» (ADR 0169/#496) måtte gjøres live manuelt via seed-workflowen.~~ **Løst:**
  en admin-autentisert server-action `makeRecipeLive` projiserer ÉN publisert oppskrift til den live
  katalogen umiddelbart med ett klikk, uten GitHub/terminal/Supabase. Knappen «Gjør synlig på nettstedet»
  bor på vurderings-/detaljsiden (`/admin/pipeline/[candidateId]`, seksjonen «Synlighet i katalogen»), og
  de som venter listes på `/admin/gaps` («Klar til å vises i katalogen»). Delt, ren projiseringsfunksjon
  `projectPublishedRecipe` i `@etisk-mat/repository` GJENBRUKER seed-logikken (samme forberedelse,
  Matvaretabellen-FK-grunnlag, FK-trygge skriverekkefølge via delt `persistPreparedCorpus`, og
  invariantsjekker som `seedPublishedCorpus`) – men upserter KUN denne ene oppskriften (avstemmer/sletter
  ikke andre). Krav: oppskriften må være `published` OG stå på den committede live-katalog-allowlisten
  (ADR 0157), ellers forklarer UI-et hvorfor. Vakten `evaluateLiveProjectionGuard` arver dev-seed-vakten
  (`evaluateDevSeedGuard`): opt-in `ALLOW_LIVE_PROJECTION` (repo-eier scoper til ikke-produksjon) + krav om
  Supabase-URL/service-nøkkel; NODE_ENV utelates bevisst i web-runtime (Next tvinger `production` på alle
  deploys – se ADR 0172). Deterministiske UUID-er + bevart `external_id`, ingen LLM-tall. Vitest-tester for
  projiseringen + guarden + admin-oppgavelisten. Feil vises på menneskelig norsk, aldri en stacktrace.
  **Repo-eier-oppsett (én gang):** sett `ALLOW_LIVE_PROJECTION=true` i Vercel Preview-miljøet for at knappen
  skal skrive. **Bevisst uløst:** ingen «fjern fra katalogen/un-publish»-vei ennå (oppfølging).
- ✅ **«Gjør synlig»-knappen: lasteindikator + lengre tidsgrense (2026-07-08, ADR 0172):** Med
  `ALLOW_LIVE_PROJECTION=true` skjedde det tilsynelatende ingenting ved klikk på «Gjør synlig på
  nettstedet» – ingen lasteindikator og hverken bekreftelse eller feilmelding. To årsaker: (1)
  skjemaet manglet `FormBusyIndicator` (ADR/#503), så knappeklikket ga ingen umiddelbar
  tilbakemelding; (2) projiseringen gjør en del sekvensielle databaseskrivinger (Matvaretabellen-
  FK-grunnlag + oppskriften) som kunne overskride standard serverless-timeout (10 s) og drepe
  forespørselen før den rakk å svare (→ ingen redirect → ingen melding). Fikset: `FormBusyIndicator`
  lagt inne i skjemaet, og `export const maxDuration = 60` på ruten
  (`/admin/pipeline/[candidateId]`). Codex P2: nødbremsen i `NavigationLoader` (30 s) kunne skjule
  indikatoren midt i en 30–60 s projisering – gjort konfigurerbar (`slowActionMs`, satt til 65 s for
  denne knappen). **Del 2 (etter preview-test):** selv med 60 s traff en ekte projisering taket (~1
  min → feilgrensesnitt) fordi den grunnla HELE Matvaretabellen-korpuset (~1500 rader × 2 rundturer)
  hvert klikk. Rettet i to trinn: (a) projiseringen grunnlegger nå KUN ingrediensene oppskriften
  trenger (refererte korpus-ingredienser + datalån-utlånere) via `retainIngredientIds`-smalning; (b)
  siden hver ingrediens drar med seg bevis/attributt-provenans (flere ekstra Supabase-rundturer per
  rad) holdt ikke smalningen alene, så projiseringen sjekker nå hvilke ingredienser som MANGLER og
  grunnlegger KUN dem – korpuset er stabilt referansedata som normalt alt ligger i dev-DB-en, så
  normaltilfellet skriver 0 Matvaretabellen-rader og tar sekunder. Full-seeden er uendret.
- ✅ **Sletting av en datalån-utlåner kaskaderer lånet til hull hos låntakerne (2026-07-08, ADR 0174):**
  «Yoghurt naturell» (`ing-yoghurt`) lånte næring + tetthet fra «Yoghurt» (`ing-mvt-yoghurt`) via et
  KODE-seedet datalån, men «Yoghurt» var slettet fra katalogen. Lånet ble likevel hengende (utvidelsen
  bygde tettheten fra fixturen, ikke fra slett-overlegget), så ingrediensen viste «Tetthet lånt fra
  Yoghurt →» til en side som ikke fantes – og admin fikk ikke fjernet det (seed-lån kan bare overstyres,
  ikke fjernes). Løst med det generelle prinsippet repo-eier ba om: **et lån mot en slettet utlåner er
  ikke et gyldig lån.** Ny ren domenefunksjon `dropBorrowsFromDeletedLenders` beskjærer lån-settet (seed
  ∪ DB) mot slett-overlegget FØR utvidelse i `loadActiveBorrowExpansion` – dør begge utlåner-delene
  faller lånet bort, og låntakeren står igjen med hull som fanges automatisk av «Mangler». Yoghurt-feilen
  løses av selve koden (ingen migrering: `ing-mvt-yoghurt` lå alt som slettet). I tillegg: slett-vakten
  (ADR 0167) slipper nå utlånere gjennom (å være utlåner blokkerer ikke lenger sletting – kaskaden gjør
  resten), `deleteUnusedIngredient` rydder de PERSISTERTE DB-lånene som pekte på den slettede (hele raden
  slettes hvis eneste utlåner, ellers patches den døde delen bort), og ingredienssiden viser en advarsel
  på dagligdags norsk om hvor mange andre ingredienser som låner herfra før sletting. Enhetstester for
  beskjæringsfunksjonen + oppdatert slett-vakt-test. Dermed er en av de «bevisst uløste kantene» i ADR
  0167 (sletting ryddet ikke opp tilhørende datalån) håndtert for datalån-delen.
- ✅ **Yoghurt naturell fikk egne Matvaretabellen-tall i stedet for datalån (2026-07-08, ADR 0174-oppfølging):**
  Etter at datalånet fra den slettede «Yoghurt» ble beskåret bort (ADR 0174 over), sto «Yoghurt naturell»
  (`ing-yoghurt`) igjen med hull. Repo-eier ba om å legge inn Matvaretabellen-dataene direkte. Løst ved å
  «forfremme» pipeline-utkastet til en ekte Matvaretabellen-forankret korpus-ingrediens: acquired-selection
  for matvarekode 01.011 («Yoghurt, naturell») ble re-mappet fra `ing-mvt-yoghurt` til `ing-yoghurt` (navn
  «Yoghurt naturell», slug `yoghurt-naturell`), så importen nå materialiserer egne, kildebelagte nærings-
  (24 bevis, 69 kcal osv.) og tetthetstall (1,0 g/ml, fra dl-porsjonen) med FULL confidence – ikke lånt.
  `ing-mvt-yoghurt` er dermed pensjonert. Koordinerte følgeendringer: seed-datalånet `ing-yoghurt →
  ing-mvt-yoghurt` fjernet (ellers kaster korpus-vakten på ukjent utlåner); `ing-yoghurt` lagt i
  `PIPELINE_NON_MVT_ENV_IDS` (samme mønster som rødløk, ADR 0169, så miljøporten slipper den ikke-`ing-mvt-`-
  id-en gjennom); pipeline-utkast-fila `data/pipeline/ingredients/ing-yoghurt.json` slettet og
  `pipeline-reference.generated.json` re-generert (ellers ville DB-seedens utkast-upsert overskrevet
  korpus-raden med det tomme utkastet); miljø-fixture-begrunnelsen oppdatert. Verifisert at Tzatziki-
  visningen får samme næringsverdier som før (samme vare) men høyere sikkerhet (egne tall, ikke lånt).
  De committede Tzatziki-skår-/issue-artefaktene beholder historiske `ev-borrow-*`-referanser (web-visningen
  reberegner alltid fra korpus, så visningen er korrekt); de friskes opp neste gang oppskriften kjøres
  gjennom pipelinen.
- ✅ **«Valgfri ingrediens» og «mengde i notat» blokkerer kun uten mengde (2026-07-07, ADR 0171):**
  «Tzatziki» sto med to røde kort repo-eier mente var feil (også etter nye kjøringer): **Dill** (`1 ss`,
  notat «kan byttes med ¼ ss estragon») fikk `quantity_in_note` fordi token-regexen fanget «ss» i
  BYTTEFORSLAGET, selv om dillens egen mengde alt lå strukturert; og **Sitronsaft** (`4 ss`, valgfri)
  fikk `optional_ingredient` selv med tydelig mengde. Begge var deterministiske falske blokkere som
  gjenoppsto hver kjøring – ingen beslutning kunne fjerne dem (nettopp diskrepansen mellom admins valg
  og flatens klar-for-publisering-vurdering). Fikset i `detectRecipeShapeReviewIssues`: det er
  mengde-tvetydighet som stopper publisering, så `optional_ingredient`/`quantity_in_note` er `blocker`
  KUN når linjen mangler en tydelig strukturert mengde; MED en mengde nedgraderes de til en
  ikke-blokkerende `warning` (gult «bør sjekkes»-kort, teller ikke i publiseringsgaten). `optional` er
  rent visning – ingen skåringsendring. Enhetstester for både blocker- og warning-utfallet.
- ✅ **Kun uklar mengde gater review – notater og «valgfri» flagges ikke (2026-07-07, ADR 0173):**
  oppfølging av ADR 0171 etter repo-eier-presisering: notater skal ikke spille NOEN rolle for
  vurderingen (ren tilleggsinfo), og målet er så få røde/gule kort som mulig. `detectRecipeShapeReviewIssues`
  genererer nå KUN `ill_defined_quantity`. `optional_ingredient` og `quantity_in_note` genereres ikke
  lenger (verken rødt eller gult): `optional` er rent visning, og et mengde-token i et notat er
  tilleggsinfo – gjemmer mengden seg reelt der, mangler linjen uansett en strukturert mengde og fanges
  av `ill_defined_quantity`. Kindene beholdes i vokabularet for eldre committede artefakter (leses/løses
  fortsatt), men regenereres ikke. `noteContainsQuantity`/token-regexen fjernet. Ingen skåringsendring.
  Enhetstester + resolusjons-/CLI-tester (som konstruerer de pensjonerte kindene direkte).
- ✅ **Tzatziki-regresjon i veiledede steg rettet – dørslag gjeninnført (2026-07-07):** da `equip`-steget
  ble kjørt på nytt etter admins per-problem-resolusjoner (PR #506), mistet agurk-steget dørslaget –
  agurken ble lagt rett i agurkbollen og «rennet av» der. En bolle drenerer ikke, så saltvæsken ble
  liggende igjen og retten kunne bli vannete (Codex-funn på PR #506). Rettet via den LEGITIME CLI-veien,
  ikke håndredigering av `steps/`/`recipes/`: den re-inntakbare kandidaten sto fortsatt `needs_review` i
  fil-køen (PR #506 var ikke merget), så `apply-review-issues` re-køet den (`needs_review →
  evidence_gathered`) og `equip` ble kjørt på nytt med en korrigert respons som legger agurken i et
  DØRSLAG for avrenning før den has i agurkbollen (R10: lake/kokevann helles av → dørslag). Alle øvrige
  forbedringer fra nyeste kjøring beholdt (containere, R1–R13); skår og ingredienser er uendret. Den
  live katalogen oppdateres ved neste `seed:published-corpus` (etter merge) eller ett-klikks «Gjør
  synlig på nettstedet» (ADR 0172).
- ✅ **Agent-Routine-kjøring (2026-07-02):** kjørte den planlagte Routinen på to kandidater som sto
  igjen i `extracted`-status fra en tidligere kjøring. **Caprese-salat** kjørt HELT gjennom
  standardisering → dedup → kanonisering → bevis → skåring → forklaring → veiledede steg → skeptiker,
  og landet på `needs_review` (publiseringsgaten ruter lav massedekning – kun tomaten har oppgitt
  mengde, resten er «etter smak»/«til dryssing» – til review, som designet). **Stekt ris** (en
  «komponer selv»-oppskrift med mange valgfrie tilbehør/kjøttalternativer) kjørt til kanonisering
  (13 nye ingrediensutkast, bl.a. ris, chilipepper, kylling, char siu, sjømat), men endte
  `blocked_on_ingredients` i bevissteget: for få av de nye utkastene har kildebelagt næringsdata til
  at noen skår kan beregnes. Dette er en bevisst stoppetilstand (IKKE en feil eller manuell review) –
  krever admin-utfylling (ADR 0095, `pnpm pipeline fill-in`) eller kuratering, utenfor denne Routinens
  mandat (kan bare kjøre `submit`/`acquire-gaps`/`apply-review-issues`/`apply-recipe-reviews`/
  `intake-submissions`). Ingen admin-innsendinger eller per-problem-/sluttvurderinger ventet i Supabase
  ved denne kjøringen. **Codex-review på PR #457 avdekket + fikset to reelle feil:** (1) `needs_review`-
  kandidaten manglet i `apps/web/src/data/pipeline-reference.generated.json` (`sync:reference` var ikke
  kjørt for den nye reviewable-kandidaten – kun kjørt etter `apply-recipe-reviews`, men trengs også når
  en NY kandidat blir `needs_review`, ellers ser ikke admin den i UI-et før neste publisering); kjørt nå.
  (2) Kassalapp-navnesøket for `ing-mvt-erter` (ingen kuratert mapping) traff «Kikerter 380g» (kikertpris
  feilaktig brukt for erter) fordi "erter" er en substring i "Kikerter" – og det ukuraterte søket har
  INGEN navnefiltrering i det hele tatt. Vurderte en generell ordgrense-filter-fiks i `acquireRunner.ts`,
  men reverterte den: den samme substring-matchingen er BEVISST brukt for lovlige norske sammensetninger
  («melk» → «Lettmelk») både i batch-innhentingen og agent-gap-fill-flyten (ADR 0147) – en ordgrense-
  sjekk hadde brutt et eksisterende, testet scenario der søkeordet er hodeordet i en sammensetning.
  Fikset i stedet med den ETABLERTE mekanismen for nettopp denne klassen feil: la til `ing-mvt-erter` i
  den kuraterte `KASSALAPP_INGREDIENT_MAP` med et pinnet EAN (Erter Gule Tørrede 500 g, Eldorado),
  samme mønster som `ing-mvt-natron` (`exclude: ["rengjøring"]`) bruker for et lignende problem. Korrigert
  `ing-mvt-erter`-prisraden til reelt Kassalapp-oppslag (35,80 kr/kg). **Det generelle hullet er nå
  lukket (2026-07-03, ADR 0162):** det ukuraterte navnesøket filtreres av kuraterte unntakslister
  (`nameSearchExclusions.ts`) – delte ikke-representativ-markører (bearbeidet/premium/barnemat, tidl.
  `GLOBAL_BAND_EXCLUDE`) + falske sammensetninger per søkeord («erter» → utelukk «kikert») – uten å
  røre lovlig sammensetnings-matching («melk» → «Lettmelk»). Heller ærlig `no_match` enn feil pris.
  Et tredje funn (fill-in gir tom mal for en 100 %-uspesifisert-mengde-oppskrift som «Stekt ris») er
  nå LØST (2026-07-03, ADR 0163/0164): slike maler rutes til `needs_review` med «uklar mengde»-blockere
  i stedet for datautfyllings-køen – se «Oppfølging fra Fase A-kjøringen».
- ✅ **Agent-Routine-kjøring (2026-07-06):** ingen nye admin-innsendinger i innboksen. `apply-review-issues`
  effektuerte admins per-problem-resolusjoner og re-køet **Gresk salat med vannmelon og feta**
  (`baf03b63`, needs_review → evidence_gathered); kjørt gjennom skåring → forklaring → veiledede steg →
  skeptiker på nytt og landet igjen på `needs_review` (publiseringsgaten holder tilbake på gjenstående
  «usikker ingrediens-match» på linje 3 + lav samlet confidence 0,27 – som designet). Ingen ventende
  sluttvurderinger å publisere/forkaste. **Fyll hull-køen:** tømte ett hint – næring for **Bønnespirer**
  (`e13bf2bf`), oppslag «Mungbønnespirer, rå» i Matvaretabellen (treff `ing-mvt-mungbonnespirer`);
  forslaget venter på admin-godkjenning på `/admin/gap-fill`. Ingen auto-hentede ingredienser i denne
  kjøringen (acquire-gaps ikke utløst – ingen ny import).
- ✅ **Defensiv sikkerhetsgjennomgang av hele appen (2026-07-05):** grundig gjennomgang (auth/authz,
  Supabase/RLS, secrets, API/server actions, klient/server-grense, XSS, SSRF, headers, avhengigheter,
  logging). Ingen kritiske/høye funn – arkitekturen er solid (RLS på alle 36 tabeller, ingen
  `SECURITY DEFINER`, tre-lags admin-vakt, alt brukerdata er øktforankret + RLS, ingen hardkodede
  secrets, `next@15.5.19` patchet mot CVE-2025-29927, ingen `dangerouslySetInnerHTML`). Fikset:
  (1) **Kryss-bruker-lekkasje** – `user_ratings`/`favorites` SELECT strammet fra `using (true)` til
  `auth.uid() = user_id` (migrasjon `20260705120000`; aggregater leses uansett via service_role);
  (2) **Sikkerhetsheadere** i `next.config.mjs` (HSTS, X-Frame-Options: DENY, nosniff, Referrer-Policy,
  Permissions-Policy, en trygg CSP med base-uri/object-src/frame-ancestors/form-action, `poweredByHeader:
  false`); (3) **Sti-traversering** – LLM-styrt `recipe.id`/`ingredient.id` som filnavn i pipelinen
  vernes nå med `assertSafePathSegment` (fail-closed) i `fileStores.ts`, og web-pipeline-leserne med
  `isSafePipelineSegment`; (4) **Reset-lenke-forgiftning** – passord-reset bygger nå `redirectTo` fra
  kanonisk `resolveSiteUrl()`, ikke request-headere; (5) **Re-autentisering ved kontosletting** (krever
  passord, som passordbytte); (6) **Lenke-injeksjon** – `Source`/`RecipeCandidate`/`ExtractedRecipe`
  URL-skjemaer strammet til `isHttpUrl` (avviser `javascript:`/`data:`); (7) `.max()`-grenser på admin-
  fritekst; (8) `auth/confirm` bruker nå delt `safeNextPath`; (9) **Funksjons-EXECUTE** revokes eksplisitt
  fra `anon`/`authenticated` (migrasjon `20260705130000`, defense-in-depth før ev. `SECURITY DEFINER`) –
  `prepare.sql` speiler nå Supabase-default-grantene så `verify.sql` faktisk håndhever det; (10) bilde-
  verten i `next/image` snevret fra `*.supabase.co` til prosjektets vert. Nye regresjonstester dekker
  URL-innstramming, sti-traversering og segment-vernet. **Gjenstår (manuelt/anbefalt):** i Supabase-
  dashbordet – stram redirect-allowlist (Authentication → URL Configuration), skru på «leaked password
  protection» + rimelig OTP-utløp; i repoet ved anledning – bump dev-avhengigheter (`vitest`→3.2.6+,
  `postcss`→8.5.10+ via overrides) og SHA-pinn GitHub Actions, vurder Dependabot/CodeQL, og en full
  script-CSP med nonce (krever UI-testing). Detaljer i sikkerhetsrapporten i PR-en.

**Fortsatt bevisst ikke i drift:**
- Inngest-*kjøring* (workflow-definisjoner finnes i `apps/worker`, men ingen serve-/registrering ennå).
- Agent-kjøring i drift via direkte modell-tilkobling (kjøres i dag via Claude Code Routines, ADR 0053).
- **Produksjons-deploy (Vercel) – kodesiden er nå klargjort, gjenstår kun manuelle dashbord-steg
  (2026-07-02):** revidert produksjonsklarhet (build/lint/typecheck/test grønt; alle Supabase-
  miljøoppslag degraderer trygt uten å krasje bygg/runtime; ingen `NEXT_PUBLIC_*`-lekkasje av
  `SUPABASE_SERVICE_ROLE_KEY`/`ADMIN_EMAILS`; ingen hardkodet `localhost` i produksjonskode). Lagt til:
  `metadataBase` (SEO/deling) + `robots.txt`/`sitemap.xml` (`app/robots.ts`/`app/sitemap.ts`), som løser
  domenet automatisk fra Vercels `VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL` – ingen manuell domene-
  konfigurasjon i repoet. Ny runbook [`docs/runbooks/produksjons-deploy.md`](docs/runbooks/produksjons-deploy.md)
  spesifiserer de resterende STEG-FOR-STEG manuelle handlingene i Vercel-dashbordet (domenevalg,
  miljøvariabler/secrets for produksjons-Supabase, trigge deploy, verifisere) – ingen agent har tilgang
  til Vercel-kontoen, så dette må repo-eier gjøre selv. (Søk + «Hva kan jeg lage?» er nå bygd – se over.)
- KI-generering av bilder (arkitekturen er bygd og sovende, ADR 0150 – venter på at repo-eier ev. tar
  OpenAI Image API i bruk med `OPENAI_API_KEY`).

## Aktivt veikart: robust pipeline + produksjonsklart admin

> Kanonisk visjon: `docs/architecture/pipeline-admin-vision.md`. Kartlegging + faseplan:
> `docs/architecture/pipeline-admin-kartlegging.md`. **Oppdater status her ved hver merge.**
>
> **Siste etappe mot produksjon (opprettet 2026-07-02):** gjennomførings- og testplanen for å fjerne
> test-/beta-preg, kalibrere agent-pipelinen (særlig utstyr + ingrediens-matching), koble agentene på
> hendelser, og bevise robusthet med et kontrollert crawl – med testbatteri (bruker + admin) – ligger i
> [`docs/plans/produksjonsklargjoring.md`](docs/plans/produksjonsklargjoring.md). Levende loggdokument.
> B0 (ett miljø, dev=prod) og B1 (skårene presenteres som reelle vurderinger) er avgjort 2026-07-02.
> **Fase 1 er gjennomført (2026-07-02):** StartGate av-montert, «testimport»/reviewnotater ute av
> brukerrettede ingrediensbeskrivelser (ny mal i `mapFood.ts` + idempotent datamigrasjon
> `20260702160000_clean_ingredient_descriptions.sql`), «under utvikling»/«eksempeldata»/«Eksempel-
> stemmer»-tekster fjernet fra layout/om-siden/oppskriftsliste/skår-panelet. «Ikke vurdert ennå»-
> tilstanden er bevart (ærlig datakompletthet, ikke beta-preg). Datamigrasjonen er KJØRT mot DEV og
> verifisert over PostgREST (0 gamle rader igjen). **Fase 3, del 1 (2026-07-02, ADR 0153):**
> ingrediens-matcheren har fått token-/form-lag (Fase A-funn #2: «koriander malt»/«kajennepepper»/
> «laurbærblad» auto-matcher nå) + slug-disambiguering ved variant-kollisjon (funn #5,
> `pepper-cayenne`) – merget (#461). **Fase 3, del 2 (2026-07-02, ADR 0154):** utstyrslaget er bygd –
> kanonisk utstyrsvokabular i domenet, toveis review-deteksjon (`unused_equipment` uten de
> dokumenterte falske positivene + ny blokkerende `missing_equipment` ved R8-brudd), prompt R13
> (`guided-step-generation@0.6.0`) – merget (#462). **Fase 2 bygd (2026-07-02):** guardet, idempotent
> `reset:recipe-catalog` (sletter KUN oppskrifts-siden; ingredienser + Matvaretabellen-korpuset
> beholdes) + integrasjonstest mot ephemeral Postgres + manuell workflow `reset-recipe-catalog.yml` –
> merget (#463). **Fase 4 kodeside bygd (2026-07-02, ADR 0155):** admin-innsending varsler Routinens
> API-trigger best-effort (`pipeline-trigger.ts` + runbook `hendelse-trigget-agentkjoring.md`) –
> merget (#464); gjenstår kun repo-eiers to manuelle steg (API-trigger + Vercel-envs).
> **Fase 2 KJØRT mot live (2026-07-02):** oppskrifts-katalogen nullstilt via workflowen (17 → 0
> oppskrifter; alle 56 ingredienser + 1277 bevis + 68 snapshots urørt, verifisert over PostgREST).
> **E2E-lag bygd (2026-07-02):** Playwright-testbatteri for U1–U10/A10+A1 (`apps/web/e2e/`,
> `e2e.yml` manuell + nattlig); kjørt grønt lokalt mot live – merget (#465).
> **Fase 3-iterasjon + Fase 5-kalibreringsbevis KJØRT (2026-07-02):** tre nye Wikibooks-oppskrifter
> gjennom hele pipelinen etter ADR 0153/0154 – matcher-bommene borte, utstyrs-støy fra ~10 falske
> til ≤1 grensesak per oppskrift, alle tre i `needs_review` med kun formbaserte blokkere (ekte
> A3-testmateriale i `/admin/pipeline`). Rapport: `docs/reports/fase-b-kalibreringsbevis-2026-07-02.md`.
> Neste: admin løser review-køen + publiserer (fyller katalogen), småfunnene fra rapporten,
> Fase A-funn #3/#6, A2–A9-dekning.
> **Admin-robusthet + ærlig «publisert»-visning (2026-07-03, ADR 0156):** `/admin/gaps` viser nå bare
> publiserte kandidater som FAKTISK er live i DB; feilgrenser (`global-error.tsx` + `admin/error.tsx`)
> fanger «utdatert server-handling» etter deploy og viser «Siden ble oppdatert – last inn på nytt».
> pipeline-trigger logger nå utfallet i Vercel-funksjonsloggen for diagnostikk. Merget (#467).
> **Durabel live-katalog-kuratering (2026-07-03, ADR 0157):** ny versjonert allowlist
> `data/pipeline/live-catalog-allowlist.json` styrer HVILKE publiserte oppskrifter som projiseres til
> den offentlige katalogen. `seed:published-corpus` projiserer kun oppskrifter på lista (fail-closed:
> tom/manglende liste → 0 oppskrifter, aldri «alle»), og pipelinen legger selv til en oppskrift når
> den publiseres (auto-publiseringssteg + `apply-recipe-reviews`). Dermed kan de ~17 gamle
> spøkelses-oppskriftene i køen ALDRI gjenoppstå ved en seed, mens hver ny kalibrert publisering
> flyter til live automatisk. Startverdi: tom (katalogen er tom etter Fase 2-nullstillingen).
> **Fiks: miljø-feilklassifisering av ost (2026-07-03, ADR 0159):** P&N-nøkkelordet for ost traff bare
> «ost|parmesan|gulost» og bommet på oster uten «ost»-stamme (feta, mozzarella, brie …) og på
> «-ost»-sammensetninger («fetaost», «geitost») – de falt tilbake på meieri→«Milk» og fikk melkas (for
> gunstige) miljøavtrykk i stedet for ostens. Fikset i to lag: eksplisitt navneliste for oste-låneord
> uten «ost»-suffiks (feta/mozzarella/brie …) + en generell `CHEESE_OST_SUFFIX`-regel som fanger enhver
> «-ost»-sammensetning (brieost/gammelost/mysost …), med et «m»-unntak så «-most»-juice (eplemost)
> aldri blir ost. Melk/fløte/rømme/yoghurt/kefir står bevisst utenfor (fortsatt «Milk»), smør forblir
> dokumentert hull. Regresjonstester i
> `pooreNemecek.test.ts` låser feta/mozzarella/… → «Cheese» og de flytende meieriproduktene → «Milk».
> Feta (importert i PR #469) får miljøraden regenerert deterministisk til «Cheese» (ingen LLM). På
> `main` var kun parmesan/gulost mappet fra før, begge allerede korrekt.
> **Klarere review-flate (2026-07-03, repo-eier-tilbakemelding):** (1) **Utstyr:** presisert regelen
> (prompt R8 + detektor) – implisitt standardredskap (kniv, fjøl, rivjern, måleskjeer, kjøkkenvekt,
> stekepanne, stekespade) flagges nå ALDRI som «ubrukt utstyr» (hører kun på lista, aldri i stegteksten);
> kun ikke-implisitt utstyr (mellomlagringsbeholdere + spesialutstyr som blender/mandolin) må omtales i
> stegene. Løser den selvmotsigende regelen som ga for mange utstyrs-problemer. (2) **Navngitte
> review-problemer:** admin-review-siden skriver nå «Fetaost – mangler dyrevelferdsdata» / «Fetaost er
> animalsk» i stedet for «(linje 2)» / «Ingrediensen på linje 2 …».
> **Vurderingssiden redesignet (2026-07-03, ADR 0160 – repo-eier-spec):** `/admin/pipeline/[candidateId]`
> viser nå kandidaten øverst NØYAKTIG som den ferdige oppskriftssiden (`pipelineRecipeView` +
> `RecipeDetail` i `adminPreview`-modus), med lagrede beslutninger deterministisk regnet inn
> (`planReviewResolutions`, ADR 0149-paritet) og admin-overlegget anvendt sist – og med ADR
> 0152-redigeringen GJENBRUKT for kandidater (`RecipeAdminTarget`; overlegget følger med til
> publisering; byttealternativer/«ny ingrediens»/skjul-slett er av i kandidat-modus). Problemene er
> trekkspill-kort (ett åpent, åpnet kort scrolles til midten, røde blokkere øverst, første uavgjorte
> åpent): lagret kort lukkes og blir GRØNT med «hva skjer videre»-forklaring, og «Gjenåpne og
> rediger» forhåndsutfyller forrige input fra audit-loggen (ADR 0122) i stedet for å nullstille.
> NYTT: «Beskjed til systemet»-feltet på hvert kort når nå faktisk agentene – `apply-review-issues`
> materialiserer resolusjonenes `notes` som `data/pipeline/instructions/<candidateId>.json`, som
> flettes inn i utstyrs-/steg-prompten (`guided-step-generation@0.7.0`, egen «Beskjeder fra
> redaksjonen»-seksjon) og skeptiker-evidenspakken; «kun beskjed» = «La systemet ordne det» + tekst
> gir grønt kort. Egen «Send til ny kjøring»-seksjon med eksplisitt knapp (ADR 0158-kontrakten) og
> ærlig utfall (varslet / ikke slått på / kom ikke fram). Beslutningshistorikk-seksjonen er fjernet
> fra siden (loggen består og driver forhåndsutfyllingen). Dekker punktene (a)+(b) fra
> tilbakemeldingen over (handlingshint per valg + eksplisitt re-kjøring med feedback).
> ~~Gjenstår fra tilbakemeldingen: undersøke agent-feilene fra PR #469~~ – avklart: feilene var
> P&N-ost-klassifiseringen, håndtert av en annen agent i #471 (repo-eier-bekreftet).
> **#469 landet + Speilegg allowlistet (2026-07-03):** #469 (Speilegg published + Gresk salat
> needs_review) sto grønn men umerget med base fra FØR ADR 0157 – landet av oppfølgingsøkten, og
> `recipe-speilegg` er lagt i `data/pipeline/live-catalog-allowlist.json` i egen PR (auto-innmeldingen
> fantes ikke da #469-kjøringen publiserte den). Første oppskrift i den kuraterte live-katalogen;
> projiseres av neste `seed:published-corpus`-kjøring.
> **Publiserings-guard i apply-recipe-reviews (2026-07-03, ADR 0161 – Codex-oppfølging fra PR #472):**
> godkjenning av en kandidat nektes nå når den har lagrede per-problem-resolusjoner i Supabase for
> issues som fortsatt står `open` i fil-køen (beslutninger `apply-review-issues` ennå ikke har lagt
> inn) – med klar beskjed om å kjøre `apply-review-issues` først. Belte-og-bukser for runbookens
> steg 5 → 6-rekkefølge; gjelder også `--approve`-overstyringen (ADR 0097; nytt `--resolutions-file`
> på `apply-recipe-reviews` for det Supabase-frie løpet). Fail closed i standardløpet (henting som
> feiler stopper kommandoen); degradering til advarsel KUN i det nøkkelfrie lokale håndtrykket.
> **Fase B-rapportens tre kalibreringsjusteringer (2026-07-03 – rene detektor-endringer, ingen
> prompt-bump):** (1) `prep_cook_inconsistency` unntar nå garnityr-steg (alle `ingredientRefs` peker
> på `isGarnish`-linjer; detektoren tar imot ingredienslista) og eksplisitte parallellsteg («rist
> brødet mens suppen koker»); (2) `impliedByActions` for målebeger/måleskjeer dekker nå «mål opp»-
> fraser uten eksplisitt tall i teksten (mengden ligger i `ingredientRefs`); (3) utstyrs-reservestien
> (ord utenfor vokabularet) har fått enkel entall/flertall-stammetrim (-er/-ene), så «suppeboller» på
> lista matcher «suppebolle» i steget. Testdekket i `reviewIssueDetection.test.ts`.
> **Kuratert unntaksliste for det ukuraterte Kassalapp-navnesøket (2026-07-03, ADR 0162 – Fase
> A-funn #6):** navne-søket for ikke-kuraterte ingredienser filtreres nå av kuraterte unntakslister
> i `nameSearchExclusions.ts` – delte ikke-representativ-markører (bearbeidet/premium/barnemat;
> samme liste som prisbåndet, ingen drift) + falske sammensetninger per søkeord («erter» → utelukk
> «kikert»). Lovlig sammensetnings-matching («melk» → «Lettmelk») er urørt og testlåst; kun falske
> treff gir ærlig `no_match` i stedet for feil pris (prinsipp 9).
> **Fill-in-blindveien for 100 %-uspesifiserte oppskrifter (2026-07-03, ADR 0163/0164 – Fase A-funn
> #3): LØST.** Strakstiltak (ærlig «mal uten mengder»-forklaring; `fill-in` nekter tom mal) + full
> implementasjon (ADR 0164): bevissteget ruter den rendyrkede mala (null substansielle linjer, ≥ 1
> uspesifisert) `canonicalized → needs_review` med `ill_defined_quantity`-blockere i stedet for
> `blocked_on_ingredients`. Ny statusmaskin-overgang `canonicalized → needs_review`; `set_quantity`
> utløser nå requeue (ny masse ⇒ re-skåring); `apply-review-issues` synker arbeidskopien
> (`work/<id>/recipe.json`) ved oppskriftsendring så requeue re-skårer den KORRIGERTE retten. Admin
> setter mengder (eller forkaster) i vurderingsflaten; bevis → skåring → review kjører for første gang.
> **Fiks-runden fra hand-off-en (publiserings-guard ADR 0161 → kalibrering Fase B-funn 1–3 →
> Kassalapp-unntaksliste ADR 0162 → mal-blindvei ADR 0163/0164) er dermed komplett.**
> **Gap-fyll-/auto-pris henter nå «typisk spenn» og refererer Kassalapp (2026-07-04, ADR 0165):**
> pris for bulgurgryn/egg kom ut som ETT enkeltprodukt («Kassalapp – Hasat Bulgur 1kg») uten spenn,
> fordi `runPriceAcquire` bevisst hoppet over båndet (ADR 0090). Nå bygger det ukuraterte navne-søket
> et trimmet «typisk spenn» (ADR 0080) fra treffene det ALLEREDE har hentet – uten ekstra kall – og
> kilden er «Kassalapp» (et vareutvalg), ikke ett produkt. Nye valgfrie `valueLow`/`valueHigh`/
> `valueSampleSize` på `EvidenceItem` bærer spennet gjennom `enter_data`, så ingredienssiden viser
> «typisk X–Y kr/kg» også for gap-fylt pris. Bulgurgryn/egg får spenn + korrekt kilde ved neste
> gap-fyll-kjøring (ingen retroaktiv DB-endring).
> **Requeue-resolusjon krever en re-inntakbar kandidat (2026-07-07, ADR 0170 – Codex-funn på PR
> #500): LØST.** `apply-review-issues` flippet før et requeue-drevet issue (requeue/set_quantity/
> choose_match/enter_data/borrow_data/link_subrecipe) til `resolved` UANSETT kandidatstatus, mens
> selve re-inntaket (`needs_review → evidence_gathered`) bare skjer for `needs_review`-kandidater.
> For en publisert rett ble requeue dermed en no-op mens issuet forsvant fra admin-køen – datahullet
> maskert (konkret: feta-velferdshullet på Gresk salat). Nå fail-closer planleggeren
> (`planReviewResolutions`, nytt `canRequeue`-valg + `REQUEUE_DRIVEN_ACTIONS`/`isRequeueDrivenAction`)
> requeue-drevne beslutninger når kandidaten ikke er re-inntakbar: issuet forblir `open`, ingen
> oppskrift-/bevis-endring skrives, og CLI-en peker på riktig vei (`reassess`; dyrevelferd:
> velferds-kildesporet + `reassess`). Ikke-requeue-drevne handlinger (dismiss/remove/edit_steps/
> incorporate_subrecipe) er uendret. **Belte-og-bukser (Codex P1-oppfølging på #501):** admin-flaten
> (`availableResolutionActions`) tilbyr ikke lenger `set_quantity`/`enter_data`/`borrow_data` på en
> ikke-re-inntakbar kandidat (ellers ville en lagret resolusjon skjult det åpne issuet fra køen via
> `pendingReviewIssues`), og `resolveIssue`-server-actionen avviser slike lagringer server-side.
> Testdekket i `reviewResolutionPlan.test.ts` + `applyReviewIssuesCli.test.ts` + `review-issue.test.ts`.
> Feta-hullet skal tettes via kildedyr-sporet (sau/geit), ikke requeue.
> **Lasteindikator som klikk-tilbakemelding på admin-handlinger (2026-07-07):** knapper i admin-flaten
> som setter i gang en prosess som tar litt tid (lagring, sending til databasen, igangsetting av en
> Routine-kjøring) viser nå SAMME rolige lasteindikator som ved sidebytte, som umiddelbar bekreftelse på
> at klikket er registrert og at systemet jobber. `NavigationLoader` fikk et delt handlings-API
> (`useActionLoading`/`withActionLoading`/`startActionLoading`, ref-tellt så flere samtidige handlinger
> holder indikatoren til den siste er ferdig) + en `<FormBusyIndicator>` (`useFormStatus`) for server-
> action-skjemaene. Dekker gaps-review (godkjenn/skjul/forhåndsvis), pipeline-vurdering (godkjenn/
> forkast/angre/gjenåpne/send til ny kjøring), ny-oppskrift-innsending, nye-ingredienser-beslutninger,
> oppskrifts-redigering (lagre/skjul/vis/slett/angre + byttealternativer), ingrediens-adminmodulene
> (navn/kategori, datalån, kildedyr, slett), bilde-opplasting, «fyll hull»-modulen og kategori-
> redigering (navn/opprett/slett – dra-og-slipp beholder sin egen tilbakemelding). Indikatoren er en ren
> visuell overlay (`pointer-events: none`), så den blokkerer aldri klikk.

Mye av rammeverket finnes allerede (generalisert review-modell ADR 0102/0103, 10-stegs versjonert
pipeline, admin-review i Supabase), men er ufullført. Fasene under fullfører det mot visjonen:

- [x] **Fase 1 – Admin «Ny oppskrift»:** fritekst → kandidat i pipeline-innboks via server action +
      Supabase (ikke runtime-filskriving), med provenance. **Merget (#296, ADR 0110):** `RecipeSubmission`
      (domene) + `SupabaseRecipeSubmissionRepository` + migrasjon `recipe_submissions` + `/admin/recipes/new`.
      Kilde-URL låst til http(s). **Migrasjonen er kjørt mot DEV** (37/37 OK via «Supabase dev-migrering»-
      workflowen; `recipe_submissions` opprettet, RLS på uten policyer). Krevde SSL-fiks i migreringskjøreren
      (#302): `sslmode` fjernes fra connection-stringen så vår `ssl`-opsjon gjelder mot Session pooler (IPv4,
      påkrevd fra GitHub-runnere).
- [x] **Fase 2 – Fullfør review-deteksjoner (ADR 0111):** nye deterministiske detektorer for
      `missing_environment`, `missing_price`, `composite_ingredient` (eksakt tittelmatch mot kjente
      oppskrifter) og `missing_kcal_scaling` (oppskriftsnivå), alle `warning` + «source-active»-gate mot
      støy. `ill_defined_quantity` er allerede komplett (skjemaet håndhever resten; `stk`-uten-masse er
      bevisst tillatt, ADR 0029). Ny valgfri `priceFor`-port. **Apply-handlingene** (enter_data/
      incorporate_subrecipe) for å LØSE disse hullene kommer i fase 3.
- [~] **Fase 3 – Fullfør apply-laget:**
  - [x] `edit_steps` (ADR 0112): admin retter fremgangsmåte/utstyr på `/admin/pipeline/[candidateId]`,
        deterministisk; flate steg blir autoritative, strukturerte steg re-genereres ved requeue.
  - [x] `enter_data` – APPLY-MOTOR (ADR 0113): kildebelagt `EvidenceItem` bygges + valideres
        deterministisk, kryssjekkes mot kildeutdraget (ADR 0101, varsler ved avvik), og persisteres i et
        nytt skrivbart `admin-evidence`-lag som bevis-oppslagene union-er inn (fylt hull teller i skåring).
  - [x] `enter_data` – ADMIN-UI (ADR 0113): «Legg inn data»-skjema i `ReviewIssueForm` (kildeutdrag +
        tall/enhet/grunnlag/kilde, enheter/grunnlag filtrert per dimensjon) tilbys for
        `missing_environment`/`missing_price`/`missing_welfare`/`missing_nutrition`. Admin-bevis bakes inn
        i web-bundlet (`sync:recipes`) og teller i web-skåringen.
  - [x] `incorporate_subrecipe` (ADR 0114): admin oppgir underoppskriftens tekst for et
        `composite_ingredient`-issue → apply-laget legger den i Fase 1-innboksen (`RecipeSubmission`) med
        provenance tilbake til foreldreretten; tilbys i review-skjemaet. Innsendingen tas nå inn i
        pipelinen via `intake-submissions` (ADR 0116). Selve innfletting-aggregeringen (foreldrerett ←
        underoppskriftens underliggende råvarer, prinsipp 8) er nå LØST via ADR 0120-kjeden under
        (`buildEffectiveRecipe`) – komplett ende-til-ende.
  - [x] `borrow_data` (ADR 0115): admin låner næring fra en lignende ingrediens for et
        `missing_nutrition`/`borrowed_nutrition`-issue; lånte bevis bevarer kilde, men får lavere
        confidence + «lånt»-merking. Inkluderer `missing_nutrition`-deteksjon (gjenstod fra Fase 2).
        **Apply-handlingskatalogen er nå komplett.**
  - [x] **Intak av `recipe_submissions` gjennom pipelinen (ADR 0116):** `pipeline intake-submissions`
        broer admin-innboksen (`recipe_submissions`, status `inbox`) til fil-pipelinens innboks – skriver
        et `INBOX_ITEM` per innsending (dedikert kilde `src-admin-manual-entry` + synket on-domain
        sourceUrl, ingen policy-unntak) og flytter raden til `queued`. Idempotent (deterministisk filnavn
        + prefilter-fingeravtrykk). Admin «Ny oppskrift» (Fase 1) når nå pipelinen ende-til-ende.
  - [x] `choose_match` – RESOLUSJON (ADR 0117): `uncertain_ingredient_match` tilbyr nå `choose_match`;
        apply-laget re-nøkler linjens `ingredientId` til den admin-valgte kanoniske ingrediensen
        (requeue ⇒ re-skåring), og «Velg match»-feltet er i review-skjemaet. Apply-handlingskatalogen er
        nå fullstendig effektuert (alle ni handlinger).
  - [x] `uncertain_ingredient_match` – DETEKSJON (ADR 0118): kanoniseringens match-avgjørelser
        (merge-confidence per linje) persisteres nå (`canonicalizations/<id>.json`) og leses i review-
        steget; matcher under terskelen (0,8) flagges som `blocker` (holder til needs_review så
        `choose_match` er tilgjengelig). Hele løkken deteksjon → choose_match → requeue → re-skåring
        virker ende-til-ende. «Velg match»-feltet har nå autocomplete (`<datalist>`) over hele det
        kanoniske ingrediens-korpuset (Matvaretabellen + utkast) – admin søker på navn/id og velger,
        i stedet for å taste id-en (ikke-begrensende fallback til fri id beholdt).
  - [x] **Underoppskrift-aggregering (foreldrerett ← underoppskriftens underliggende råvarer, prinsipp 8) –
        KOMPLETT ende-til-ende (ADR 0120/0121):** verifisert 2026-07-01 at hele kjeden er wiret (domene →
        `buildEffectiveRecipe` → alle fire skårere → web + worker → `link_subrecipe` → visning). **Design (ADR 0120):** et
        deterministisk flat-ut-lag i `@etisk-mat/scoring` (`buildEffectiveRecipe`) bytter en
        `subRecipeId`-linje mot underoppskriftens egne ingredienslinjer, masse-skalert til mengden
        foreldreretten bruker, slik at de fire skårerne kjører uendret over de FAKTISKE råvarene
        (ikke underoppskriftens ferdige skår). Implementeres i slices:
    - [x] **Slice 1 (#316):** additivt `subRecipeId`-felt på `RecipeIngredient` (domene + test).
    - [x] **Slice 2 (#317):** `buildEffectiveRecipe` – masse-skalert utflating med bevart dekningshull,
          degradering, rekursjon/sykkel-vakt og `isExampleData`-forplantning.
    - [x] **Slice 3 (#318):** valgfri `recipesById` + utflatings-pre-pass wiret inn i de fire skårerne
          (`recipeScoresV1`/`recipeHealthV2`/`recipePrice`/`recipeNutrients`).
    - [x] **Slice 4:** DB-migrasjon `recipe_ingredients.sub_recipe_id` (nullable FK → `recipes`,
          ON DELETE SET NULL) + RPC-er + repository-mapping + `verify.sql`-sjekk.
    - [x] **Slice 5 – ta i bruk i kallerne + lenking:**
      - [x] **5a – web-visningspath:** `recipe-data.ts` bygger `pipelineRecipesById` og sender `recipesById`
            til skåre-/faktafunksjonene; ingrediens-/bevis-oppslagene utvides via `buildEffectiveRecipe` så
            de dekker underoppskriftens råvarer. `estimateRecipeEnvironmentPerServing` wiret på samme
            mønster som de fire i slice 3. No-op for oppskrifter uten `subRecipeId`.
      - [x] **5b – worker-pipeline-skåring:** `runScoreStep` (apps/worker) løser refererte underoppskrifter
            transitivt via ny valgfri `CorpusPort.getRecipeById` (fil-storen leser `recipes/<id>.json`) og
            sender `recipesById` + utvidede ingrediens-/bevis-oppslag til `recipeScoresV1`.
      - [x] **5c – lenking (ERSTATTET av admin-bekreftet flyt, ADR 0121):** repo-eier valgte admin-bekreftet
            lenking (`link_subrecipe`) framfor automatisk lenking. Se Slice 5c under. Auto-lenking er dermed
            bevisst forlatt.
    - [x] **Slice 6:** oppskriftsvisningen viser nå «underoppskrift «X»: råvare, råvare …» under en
          `subRecipeId`-linje (RecipeView-modellen bærer `subRecipe`-sammensetningen, bygd fra
          `buildEffectiveRecipe`s `lineOrigins`). No-op for vanlige linjer.
    - [x] **Slice 5c – admin-bekreftet lenking (ADR 0121):** repo-eier valgte admin-bekreftet flyt. Ny
          review-handling `link_subrecipe` på `composite_ingredient`-issues setter `subRecipeId` på
          foreldrelinjen til den oppskriften admin bekrefter (forhåndsfylt fra detektorens tittelmatch,
          `matchedRecipeId`) og re-køer for re-skåring. Domene (handling + handlingskatalog + detektor-id)
          + apply-effektuering (`planReviewResolutions`) + worker-caller + web-review-skjema (felt +
          server-action) + tester. `incorporate_subrecipe` beholdes for når underoppskriften ikke finnes
          ennå. **ADR 0120-kjeden er nå komplett ende-til-ende.**
- [~] **Fase 4 – Admin-review UX + audit/provenans + angre.** Audit-modellen design klart (ADR 0122):
      append-only logg ved siden av `review_resolutions` (som forblir fasit for gjeldende beslutning),
      slik at angre ikke sletter sporløst og overskriving ikke mister historikk. Slices:
  - [x] **Slice 1 (#325):** domenemodell `ReviewResolutionAuditEntry` (`applied`/`undone`, med snapshot
        av resolusjonen) + `buildReviewAuditEntry` + `auditEntriesForIssue` (sorterer på parset instant)
        + delt `refineResolutionPayload` (snapshot håndhever samme payload-krav som `ReviewResolution`).
        Ren datakontrakt + tester. Ingen migrasjon/persistens ennå.
  - [x] **Slice 2 (#326):** migrasjon `review_resolution_audit` (append-only, RLS uten policyer) +
        `verify.sql`-sjekker (ingen unik over issue_id; event-CHECK finnes). Kjørt mot DEV.
  - [x] **Slice 3 (#327):** repository (`SupabaseReviewResolutionAuditRepository`: `append` + `listByIssue`/
        `listByCandidate`/`list`, append-only) + row/store-mapping + tester.
  - [x] **Slice 4 (#328):** `resolveIssue` skriver en `applied`-audit-rad og `undoIssueResolution` en
        `undone`-rad (best-effort, etter at fasit-raden er skrevet), med best-effort aktør (innlogget
        admin-e-post). Delt ren `reviewResolutionSnapshot`-helper + data-lag-lesere
        (`loadAuditEntriesForIssue`/`-ForCandidate`). Angre er ikke lenger sporløst.
  - [x] **Slice 5 (#329):** admin-UI – «Beslutningshistorikk»-seksjon på `/admin/pipeline/[candidateId]`
        (append-only audit-loggen via `loadAuditEntriesForCandidate`, nyeste først: hvem/når/hva, Lagret/
        Angret) + bekreftelses-dialog (`ConfirmSubmitButton`) på begge angre-handlingene. **Audit/
        provenans-arven (ADR 0122) er nå komplett ende-til-ende: angre er ikke lenger sporløst.**
  - [x] **Egen redigeringsflate for publiserte oppskrifter (ADR 0132, repo-eier-spec 2026-06-29; flyttet
        til selve oppskriftssiden i ADR 0152 – `/admin/recipes/[slug]/edit` er fjernet):** admin
        kan slette/legge til ingredienser, endre mengder/visningsenhet, slette/legge til utstyr og redigere
        stegtekst – men ALDRI overstyre skår (formlene regner alltid på nytt). To spor: ⚡ umiddelbart/
        deterministisk (mengde/enhet, slett ingrediens, legg til ingrediens som finnes i DB → recompute +
        Supabase-overlegg «DB vinner») vs. 🤖 agent (ny ingrediens som må importeres, utstyr, stegtekst →
        re-køet kandidat). Slices:
    - [x] **Slice 1:** domenemodell (`RecipeEditChange`/`RecipeEdit`) + ren `classifyRecipeEdit(changes,
          ctx)` som avgjør spor per endring (hele settet er «umiddelbart» kun hvis ingen endring krever
          agent) + `recipeEditFeedback` (repo-eiers ordlyd: «Oppdater oppskriften nå» / «Overlat til
          agentene nå») + tester. Ingen persistens/UI/pipeline ennå.
    - [x] **Slice 2:** DB-migrasjon `recipe_overrides` (text-nøkkel `recipe_id`, jsonb `ingredients`,
          RLS uten policyer) + atomiske RPC-er (`upsert_recipe_override`/`delete_recipe_override`,
          service_role) + `verify.sql`-sjekker; domenemodell `RecipeOverride` (validerer hele
          ingredienslista mot `RecipeIngredient`); `SupabaseRecipeOverrideRepository` (+ row/store-mapping,
          `findByRecipeId` for lese-stien) + tester. «DB vinner»-mønster (speiler ADR 0124/0131). Kjørt mot DEV.
    - [x] **Slice 3:** web-lesesti union-er overlegg inn i `publishedRecipeViews` per forespørsel
          («DB vinner», degraderer til rask statisk sti uten overlegg). Ren `applyRecipeOverride` bytter
          ingredienslista FØR `pipelineRecipeView` (skår/næring/pris regnes på nytt – admin overstyrer
          aldri skår); beholder strukturerte steg KUN når posisjonene er bevart (mengde/enhet/tillegg),
          slipper dem ved fjerning/omrokering så posisjonsbaserte steg-refs ikke peker feil. Server-only
          loader `loadActiveRecipeOverrides` (request-cached, tom map uten Supabase). Tester.
    - [x] **Slice 4a (erstattet av ADR 0152):** admin-redigeringsflate `/admin/recipes/[slug]/edit` – interaktiv editor for
          MENGDE/ENHET + linjefjerning, med live-klassifisering (feedback + to-modus bekreft-knapp fra
          `recipeEditFeedback`) og «umiddelbar»-lagring til `recipe_overrides` (skår regnes på nytt).
          Ren, testet `buildOverrideIngredients`/`buildEditedIngredientLine` (kanonisk re-regnet via
          `displayToCanonical`); server-action `applyRecipeEdits` (admin-auth, deterministisk klassifisering,
          fjerning av steg-brukt linje holdes til agent-sporet). «Rediger»-lenke i admin-oppskriftslista.
    - [x] **Slice 4b:** editoren `/admin/recipes/[slug]/edit` støtter nå å LEGGE TIL ingredienser (korpus-
          søk på vanlig navn + mengde/oppløselig enhet + valgfritt notat), endre UTSTYR (fjern/legg til) og
          skrive om FREMGANGSMÅTEN (ett steg per linje). Tillegg av en KJENT ingrediens med oppløselig enhet
          er umiddelbart – ny linje bygges deterministisk (`buildAddedIngredientLine`, kanonisk masse via
          `displayToCanonical`/standard-/delenhet-vekt) og legges til på SLUTTEN av `recipe_overrides`-lista
          så eksisterende posisjoner (og posisjonsbaserte steg-refs) bevares; skår regnes på nytt. Ukjent ny
          ingrediens, utstyrsendring og omskrevet stegtekst klassifiseres deterministisk til agent-sporet og
          holdes tilbake (status `agent`) inntil slice 5 kobler på selve overleveringen. Rene kjerner
          (`isUnitUsableForNewLine`/`resolvableUnitsForNewLine`/`buildAddedIngredientLine` + `additions`-arg
          på `buildOverrideIngredients`) + tester; server-siden re-validerer og re-klassifiserer alt
          (defensivt mot rå forespørsler).
    - [x] **Slice 5:** agent-sporet er nå koblet på. En redigering som krever agent (NY fritekst-ingrediens
          som må hentes inn, endret utstyr, omskrevet stegtekst, eller fjerning av en steg-brukt ingrediens)
          sendes som en re-køet kandidat til pipeline-innboksen (`recipe_submissions`, ADR 0110/0116) med
          full redigeringskontekst: en ren, testet `buildRecipeEditSubmissionText` rendrer HELE den gjeldende
          oppskriften + en «endringer admin ber om»-seksjon til rå tekst, som `intake-submissions` broer inn i
          pipelinen (ingen ny tabell/migrasjon). Editoren lar nå admin legge til en IKKE-eksisterende
          ingrediens som fritekst (korpus-søket tilbyr «+ Legg til «X» som ny ingrediens» når det ikke er
          eksakt treff) – ny domene-endringstype `add_new_ingredient` (fritekst-navn, alltid agent-sporet).
          Status `queued` melder «sendt til agentene». Ingenting lagres som overlegg i agent-sporet.
          **Gjenstår (kjent):** pipelinen produserer i dag en NY kandidat (dedup lenker den); å oppdatere selve
          den publiserte oppskriften på plass er dypere pipeline-arbeid.
    - [x] **Slice 6:** audit + angre (ADR 0122-mønsteret) for det umiddelbare sporet. Ny append-only tabell
          `recipe_override_audit` (snapshot av ingredienslista + FORRIGE liste per hendelse, `applied`/
          `undone`) ved siden av `recipe_overrides` (fasit). Domene: `RecipeOverrideAuditEntry` +
          `buildRecipeOverrideAuditEntry` + ren `planOverrideUndo` (angre = gjenopprett forrige liste, eller
          slett overlegget om redigeringen var den første → bunt-versjonen). Repository
          (`SupabaseRecipeOverrideAuditRepository`, append-only). Web: `applyRecipeEdits` skriver en sporbar
          `applied`-rad (best-effort, aktør = innlogget admin), ny `undoRecipeOverride`-action, og editoren
          viser «Endringshistorikk» + «Angre siste endring» (bekreftet via delt `ConfirmSubmitButton`, flyttet
          til `_components/`). Migrasjon + `verify.sql`-sjekk (append-only) kjørt mot DEV. **Fase 4-
          redigeringsflaten (ADR 0132) er nå komplett ende-til-ende.** Gjenstår (kjent): agent-innsendinger
          angres ikke fra denne flaten (spores i pipeline-innboksen).
  - [x] **Handlingsflate for `needs_review`-oppskrifter (ADR 0072-arven):** overstyr/forkast/rediger er
        nå på plass på `/admin/pipeline/[candidateId]`: rediger = per-problem-resolusjoner (ADR 0102/0103,
        set_quantity/remove/enter_data/edit_steps/choose_match/…), forkast = `rejected`, overstyr =
        **blokker-bevisst** godkjenning (ADR 0148): en godkjenning omgår publiseringsgaten, så
        en kandidat med åpne blokkere (Falafel: uspesifisert frityrolje/pitabrød; Rød linsesuppe: mengde i
        notat) kunne før publiseres MED manglene uten et eneste varsel. Nå lister UI-et de åpne blokkerne,
        bytter «Godkjenn» ut med en bekreftet «Overstyr og publiser likevel», og server-actionen re-sjekker
        + krever eksplisitt overstyring og fører antallet i beslutningsnotatet (audit, ADR 0122). Ren
        `openBlockerIssues`-helper (leser blokkere fra selve issue-artefaktet, ikke fra ikke-anvendte
        Supabase-resolusjoner – Codex P1) + test.
    - [x] **Forhåndsvisning av effekt FØR lagring (ADR 0149):** admin ser nå deterministisk hva en
          resolusjon gjør før den lagres. Den rene apply-planleggeren (`planReviewResolutions`) er løftet
          fra workeren til `@etisk-mat/domain` (`reviewResolutionPlan.ts`) så worker-apply OG web-preview
          deler ÉN sannhet (ingen divergens). Ny ren `buildResolutionPreview` (`data/review-preview.ts`)
          gir en før/etter-diff: endrede/fjernede ingredienslinjer, utstyr, omskrevne steg + skår-diff per
          dimensjon – re-skåret med SAMME `pipelineRecipeView` som visningen (deterministisk, prinsipp 9;
          for `enter_data` injiseres det planlagte beviset via et nytt additivt `extraEvidenceByIngredientId`
          på `pipelineRecipeView`). «Forhåndsvis effekt»-knapp (klient `ReviewIssueForm` + `useActionState`
          mot server-action `previewIssueResolution`; delt `parseResolutionForm` så preview = lagring)
          persisterer INGENTING. «Din vurdering» gjør nå eksplisitt hva godkjenning faktisk publiserer.
          Tester for preview-kjernen; planleggerens tester flyttet med til domenet.
- [x] **Fase 5 – Ingrediensside:** vis pris/miljø/dyrevelferd uavhengig av korpus-medlemskap; mangler
      → agent-innboks. Korpus-uavhengig visning + «fyll hull»-flyten er ferdig, og agent-KJØRINGEN som
      konsumerer hint-køen er nå BEVIST i drift (første ekte runde 2026-07-02, se under).
  - [x] **Slice 1 (#330):** miljø/dyrevelferd vises nå korpus-uavhengig. Ny ren `ingredientImpactScores`
        (`@/data/ingredient-impact`) henter miljø-/velferdsskår fra `@etisk-mat/impact`-datasettene nøklet
        på ingrediens-id; `publishedIngredientNutrition` delegerer (ingen endring for korpus-stien), og
        ingrediens-detaljsiden bruker den for den oppslåtte ingrediensen – så en live-ingrediens (f.eks.
        egg) som ikke er i det publiserte korpuset nå viser miljø/velferd. Tester.
  - [x] **Slice 2 (#331):** admin-innlagte miljø-/velferdsbevis (enter_data, ADR 0113) union-es nå inn i
        `ingredientImpactScores`, så et manuelt fylt hull teller på ingredienssiden – konsistent med
        oppskriftsskåringen (`recipe-data.ts`). Ren kjerne `impactScoresFromEvidence` + tester.
  - [x] **Slice 3 – admin-innlagt PRIS på ingredienssiden:** `ingredientPriceView` faller nå tilbake til
        admin-innlagt pris (enter_data, ADR 0113) for ingredienser Kassalapp ikke dekker – samme union-/
        fallback-mønster som miljø/velferd. Ren kjerne `priceViewFromEvidence` (kr/kg fra per_kg/per_100g,
        bevarer kilden) + `IngredientPriceView.source` så admin-pris ikke feilattribueres til Kassalapp
        (ingredienssiden viser kildens eget merke). Tester.
  - [x] **Slice 4 – admin-innlagt NÆRING på ingredienssiden:** `publishedIngredientNutrition` union-er nå
        admin-innlagte næringsbevis (enter_data, dimension `health`) inn i BÅDE næringstabellen og
        helseskåren – samme union-mønster som miljø/velferd og pris. `nutritionSources` utledes per kilde
        (`distinctNutritionSourceTags`), så admin-fylte rader ikke feilattribueres til Matvaretabellen
        (ingredienssiden viser kildens eget merke). Tester.
  - [x] **Slice 5 – live-stien henter ALLE dimensjoner:** `getLiveIngredientDetail` leser nå
        ingrediensens `environment`/`welfare`/`price`-bevis fra Supabase (ikke bare `health`) og utleder
        miljø-/velferdsskår + kr/kg-pris via de samme rene kjernene som katalog-stien
        (`impactScoresFromEvidence`/`priceViewFromEvidence`). Ny ren, testbar `deriveLiveIngredientDimensions`
        ruter bevis per dimensjon. Ingredienssiden bruker disse for en LIVE ingrediens (egne UUID-er, ikke i
        korpuset), så et hull admin har fylt i databasen viser miljø/velferd/pris i stedet for «Ikke vurdert»
        – uten å vente på en `sync:recipes`-bundling. Katalog-/korpus-stien er uendret. Tester.
  - [x] **«Fyll hull»-flyten (repo-eier-spec 2026-07-01, PR #437):** systemet KJENNER hullene automatisk
        (deterministisk: hvilke av næring/miljø/velferd/pris som mangler per ingrediens), så manuell «meld
        inn at noe mangler» er forkastet. Levert:
        (a) admin-flate «Mangler» (/admin/gaps) = auto-generert liste over ingredienser med hull; dekkede/
        skjulte faller AV av seg selv; per manglende dimensjon en lenke → ingredienssiden (`#gap-<dim>`).
        (b) på ingredienssiden er en admin-modul (fritekst-kommentar + valgfri kilde-lenke, http(s)-gate)
        EMBEDDET nederst i hvert manglende dimensjons-kort → `ingredient_gap_hints` (agent-innboks, kø nå);
        redigerbart/kan trekkes tilbake/skjules per dimensjon; kortet viser «Sendt til agentene».
        (c) pris-kortet vises nå ALLTID, med «mangler pris»-melding for ALLE brukere når pris mangler.
        Domene `IngredientGapHint` + tabell/RPC-er (kjørt mot DEV) + repository + ren deteksjonskjerne
        `missingGapDimensions`. «Ikke vurdert» vs. «ikke relevant» bevart (velferd kun når relevant).
  - [x] **AGENT-KJØRING som konsumerer hint-køen (ADR 0147, egen arv, bygger på PR #437):**
        agenten leser et hint fra `ingredient_gap_hints`, tolker admins hint til en oppslagsnøkkel
        (LLM = kun tekst, prinsipp 9), og henter det manglende tallet DETERMINISTISK fra en godkjent
        kilde; forslag → review før det teller (ADR 0113). Admins kilde-lenke crawles aldri (ADR 0051).
    - [x] **Slice 1 – domene-primitiv:** `GapFillSuggestion` + `gapFillSuggestionSchemaFor(ingredient,
          dimensjon)` (bundet til hullet, aldri `published` direkte) + test. Speiler `WelfareSourceSuggestion`.
    - [x] **Slice 2 – prompt + frakoblet workflow:** versjonert `gap-fill-source-selection@0.1.0`
          (per-dimensjon oppslag; forbyr faktatall + crawling) + `suggestGapFill(input, client)` +
          run-type `gap_fill_suggestion` (migrasjon) + tester.
    - [x] **Slice 3a – Routine-håndtrykk (konsumer køen):** `pnpm agent gap-fill list/start/submit`
          leser hint-køen fra Supabase (`ingredient_gap_hints`, injiserbar i test), bygger
          kilde-oppslags-konteksten (ingrediensnavn/-kategori fra korpuset + admins kommentar/URL med en
          deterministisk godkjent-domene-sjekk, `isApprovedSourceUrl`), kjører `suggestGapFill` via
          ekko-klienten og skriver et sporbart forslags-artefakt. «Usikker» (lookupKey null) innhentes
          aldri → til admin. Ikke-godkjent kilde-lenke merkes som kandidat til kilde-review (ADR 0051).
    - [x] **Slice 3b – deterministisk innhenting:** `gap-fill submit` kjører nå dimensjonens
          eksisterende, kildebelagte innhenting i DRY-RUN med agentens `lookupKey` som søkenavn og legger
          kandidat-verdien + kilden DETERMINISTISK på forslags-artefaktet (prinsipp 9: tallet fra kode,
          aldri modell). Næring → `runNutritionAcquire` (kilde-match), miljø → `runEnvironmentAcquire`
          (P&N-produkt-mapping), pris → `runPriceAcquire` (kr/kg-tall, best-effort, degraderer uten nøkkel),
          velferd → peker til det eksisterende kildedyr-sporet (`agent welfare-source`, ADR 0138), ingen
          duplikat. Nett/katalog/token er injiserbare i test (`AgentCliIo`), så CLI-testene kjører offline.
          Persisterer fortsatt ingenting i skåringen – forslag → review.
    - [x] **Slice 4a – godkjenning materialiserer (worker):** `pnpm agent gap-fill approve --ingredient
          <id> --dimension <dim>` leser forslags-artefaktet fra submit og kjører SAMME deterministiske
          innhenting på EKTE (ikke dry-run) med agentens `lookupKey` – skriver den kildebelagte raden til
          dimensjonens fixture (`runNutritionAcquire`/`runEnvironmentAcquire`/`runPriceAcquire`), så dataen
          teller i skåringen (prinsipp 9) – og lukker hintet i køen (`ingredient_gap_hints`, injiserbar
          `closeGapHint`). Velferd ruter til kildedyr-sporet (ADR 0138), materialiseres ikke her. Feiler
          materialiseringen (mangler nøkkel/treff) lukkes hintet ALDRI. Skriver et sporbart `approval.json`.
          CLI-testene kjører offline (injiserbar katalog/fixtures/token/fetch/closer).
    - [x] **Slice 4b – intuitiv godkjenning i admin-flaten (ADR 0149):** `/admin/gap-fill` viser
          forslagene i KLARTEKST (ingen sjargong/ids/kommandoer, CLAUDE.md-prinsippet): «‹X› mangler pris/
          klima- og miljøtall» + foreslått verdi, med «Godkjenn og legg inn» / «Ikke nå». Godkjenning
          bygger de deterministiske, kildebelagte bevisene (`buildGapFillEvidence`: pris → `nok`/`per_kg`;
          miljø → 5 P&N-per-kg-bevis) og lagrer dem LIVE i den nye tabellen `ingredient_admin_evidence`,
          som skåringen union-er inn (`ingredientImpactScores`/`ingredientPriceView`/`publishedIngredient
          Nutrition` + hull-detektoren) – så verdien vises umiddelbart, uten deploy/terminal. «Ikke nå»
          skjuler hullet. Allerede godkjente/skjulte faller av lista. Worker-steget `gap-fill approve`
          (4a) består som utviklerverktøy. Næring/velferd har egne spor (ADR 0130/0138), ikke her.
    - [x] **Slice 4c – dyrevelferd + næring i samme godkjenning (ADR 0150):** `/admin/gap-fill` dekker nå
          ALLE fire dimensjonene. **Dyrevelferd:** et velferds-forslag vises i klartekst («‹X› mangler
          dyrevelferd. Systemet foreslår: ku (kumelk).») og «Godkjenn og legg inn» skriver kildedyret til
          det eksisterende registeret (`ingredient_welfare_sources`) via den vakt-sikrede `saveWelfareSource`
          (gjenbruk, IKKE `ingredient_admin_evidence`); velferds-skåren beregnes deterministisk fra dyrets
          rubrikk og plukkes opp live (`loadActiveWelfareExpansion`). Alle vaktene (animalsk ingrediens,
          ikke-norsk meieri, gyldig/kjent kildedyr) gjenbrukes; «usikker»/ugyldig vises aldri. **Næring:** en
          egen seksjon «Mangler næringsinnhold» peker hvert nærings-hull i klartekst til datalån-flaten
          (`/admin/data-borrow`) med «Sett opp næringslån» + et lignende-hint – IKKE ett-klikks auto-fyll,
          fordi likhets-vurderingen (ADR 0130) er menneskelig, ikke et maskin-treff. Et forslag faller av
          lista når hullet er løst (velferd: DB-kildedyr finnes; næring: næringslån finnes). Rene, testede
          kjerner (`buildGapFillReviewItems` utvidet + ny `buildNutritionGapPointers`); `approveGapFill`
          ruter velferd til kildedyr-registeret. **«Fyll hull»-godkjenningen dekker nå alle dimensjoner.**
    - [x] **FØRSTE EKTE «fyll hull»-runde kjørt ende-til-ende (2026-07-02):** tre reelle hull fra
          hint-køen (`ingredient_gap_hints`) gjennom hele håndtrykket (`pnpm agent gap-fill
          list/start/submit`): **bakepulver/pris** (admins eget hint med kassal.app-lenke → oppslag
          «bakepulver», kandidat 82,22 kr/kg, Coop Bakepulver 225 g), **limesaft/miljø** (oppslag «lime»
          → P&N «Citrus Fruit») og **tomat/pris** (oppslag «tomater norge» → 38,60 kr/kg, Tomater Vår
          Laveste Pris 1 kg, Oda). Tekst-tolkningen valgte bevisst et PRESIST søkenavn for tomat: det
          generiske «tomat» ga feil vare (Makrellfilet i Tomat, 0,16 kr/kg) fordi pris-innhentingen
          deterministisk velger laveste kr/kg blant ALLE navnetreff – et kjent svakt punkt ved frie
          navnesøk (kandidaten går uansett til admin-review, som designet). Bakepulver-kandidaten viste
          seg ALLEREDE dekket (`already_present`: prisraden kom i #440) – hintet ble lukket, og både
          synk-skriptet og visningslaget hopper nå over `already_present`-forslag så admin aldri ser et
          falskt «mangler …» (Codex P2 på #454). Forslagene for limesaft + tomat er bakt inn
          (`sync:gap-fill-suggestions` → 2 innslag) og vises på `/admin/gap-fill`; venter på admins
          godkjenning (ett klikk) der. Flyten er dermed BEVIST i drift; Fase 5 er komplett.
          **Oppfølging (repo-eier-tilbakemelding etter #454):** `/admin/gap-fill` manglet en egen knapp
          i admin-menyen – «Forslag» er lagt til i `AdminNav` (ved siden av «Mangler»).
    - [x] **Slice 4c-oppfølging – lukk nærings-hint når næringslån opprettes (ADR 0150):** `saveDataBorrow`
          (`/admin/data-borrow`) lukker nå nærings-hintet best-effort etter et vellykket næringslån (speiler
          `approveGapFill`), og revaliderer `/admin/gap-fill` + `/admin/gaps` så «fyll hull»-køen oppdateres
          umiddelbart. Blokkerer aldri lagringen om lukkingen feiler. Lukker det kjente hullet fra ADR 0150
          («Sendt til agentene»-markøren blir ikke lenger hengende). Ny test på server-handlingen.
    - [x] **«Fyll hull»-køen koblet inn i den daglige Routinen (repo-eier-spørsmål 2026-07-04):** hint
          admin sender via «Send til agentene» ble ALDRI plukket opp automatisk – oppskrifts-Routinen
          (`pnpm pipeline`) rører ikke hint-køen, og `pnpm agent gap-fill` var kun dokumentert som et
          separat, manuelt håndtrykk. Routine-prompten (`docs/runbooks/routine-oppskriftsimport.md`)
          tømmer nå køen som fast steg 7 hver kjøring: `gap-fill list` → per hull `start` → svar
          (`select.response.json`) → `submit` → `sync:gap-fill-suggestions`, committer forslagene, og
          reglene/commit-lista dekker `data/pipeline/agent/gap-fill/` + `agent-gap-fill-suggestions.generated.json`.
          Oppsett-runbooken (`agent-routine-oppsett.md`) + hurtigoppsettet fikk `kassal.app` i nettverks-
          allowlisten og `KASSALAPP_API_TOKEN` (pris-oppslag), og «fyll hull»-håndtrykket er dokumentert i
          `agent-suggestion-handshake.md`. **Manuelt gjenstår for repo-eier (én gang):** lim inn den
          oppdaterte Routine-prompten på nytt i claude.ai/code-routinen, og legg til `kassal.app` +
          `KASSALAPP_API_TOKEN` i Routine-miljøet – deretter fanges pris-hint (Bulgurgryn/Egg m.fl.)
          automatisk ved neste kjøring.
    - [x] **Gjenåpne en dekket dimensjon for ny agent-kjøring + fiks UUID-navn (repo-eier-tilbakemelding
          2026-07-04):** to feil da Bulgurgryn/Egg ikke lot seg re-kjøre via UI. (1) «Send til agentene»-
          modulen (`GapFillModule`) viste seg KUN når en dimensjon manglet data – når alt var «godkjent» var
          det ingen vei til en ny kjøring. Nå vises modulen for admin uansett (`gapModuleFor` gate lempet i
          `ingredienser/[slug]/page.tsx`), med egen «hent på nytt»-ordlyd og sammenslått start når dataen
          finnes (`covered`-prop). `/admin/gaps` behandler et aktivt innsendt hint på et dekket hull som en
          gjenåpning (`reopenedKeys` → `effectiveApprovedKeys`), så re-kjørings-forslaget faktisk vises selv
          om det finnes data fra før. (2) Et nærings-/prishull for en LIVE (admin-opprettet, UUID-id)
          ingrediens fikk tittelen «‹e13bf2bf-0389-…› mangler …» fordi `gap-fill start` bare slo opp
          fil-korpuset og falt tilbake på et id-utledet «navn». Nå slår `handleGapFillStart` opp det ekte
          navnet fra Supabase (`resolveLiveIngredientName`, injiserbar i test) før fallback – og `/admin/gaps`
          overstyrer i tillegg det bakte navnet fra den levende katalogen (`getLiveIngredients`) + tar med
          live-slug så «Lån»-lenken virker. Ny worker-test (live-navn + trygg fallback). Rene bygg/typecheck/
          lint/2397 tester grønt.
    - [x] **Godkjent prisspenn kollapset til ett tall i visningen (repo-eier-rapport 2026-07-04, PR #486):**
          agenten fant et reelt egg-prisspenn (98,33–105,91 kr/kg, n=3) og godkjenningen LAGRET det korrekt i
          `ingredient_admin_evidence` (verifisert i DEV), men ingredienssiden viste «ca. 100 kr» – identisk med
          den gamle enkeltverdien. Årsak: `roundPriceDisplay` (`format-price.ts`) valgte avrundingssteg fra
          `floor(log10(verdi))`, så 98,33 rundet på nærmeste 5 (→100) mens 105,91 rundet på nærmeste 50 (→100);
          `priceEstimateLabel` kollapset da 100–100 til ett tall. Fikset i #487; **generalisert i #488**
          (repo-eier-regel): et spenn rundes ALLTID med avrundingsregelen til den MINSTE verdien (dens finere
          steg brukes på begge ender), så hele spennet ligger på samme skala og et reelt spenn aldri kollapser
          pga. ulik avrunding (→ «ca. 100—105 kr»). Sammenfaller de likevel etter det, vises den ene
          sammenfalte verdien. Tester dekker egg-caset + skalering (8—16, ikke 8—15). (Verdien var aldri feil –
          kun visningen.)
    - [x] **Godkjent «fyll hull»-forslag vistes ALDRI for en LIVE ingrediens + forhåndsvisning/tilbakemelding
          ved godkjenning (repo-eier-rapport 2026-07-06, «Bønnespirer»-miljødata):** to ting. **(1) Ekte feil:**
          en godkjenning materialiserer bevisene i en EGEN tabell (`ingredient_admin_evidence`). Katalog-stien
          på ingredienssiden union-er dem inn, men LIVE-stien (`getLiveIngredientDetail`, admin-opprettede
          UUID-ingredienser) leste kun hoved-bevistabellen – så et godkjent pris-/miljøforslag ble ALDRI synlig
          for en live ingrediens («ingenting vises etter godkjenning»). Nå union-er live-stien inn de
          admin-godkjente bevisene (dedup på id) før skåring, akkurat som katalog-stien. Regresjonsvakt på
          derive-kjernen. **(2) Forhåndsvisning + ærlig tilbakemelding (repo-eier-ønske):** «Forslag du kan
          godkjenne» viser nå FØR godkjenning nøyaktig hvilke verdier som legges inn (f.eks. de fem P&N-tallene
          med enhet) og hva som fortsatt mangler etterpå – miljø-utfallet regnes med den EKTE
          `environmentScoreV1`-formelen, så «gir en skår / mangler fortsatt naturmangfold + plantevernmidler»
          alltid stemmer med ingredienssiden. Etter godkjenning gjenbrukes samme sannhet i bekreftelsen, og
          hvis dataen IKKE er nok til en skår sies det tydelig fra. Ny ren `buildGapFillPreview` + tester.
- [~] **Fase 6 – Enheter/mengder:** g↔ml, 60 ml-regel, delenhets-standardvekter (fedd/skive/båt), note
      uten mengde.
  - [x] **Del 1 – domene-kjerne (ADR 0119):** `displayUnitOptions(canonical, facts)` gir gyldige
        visningsenheter for en kanonisk mengde (g/ml) med ingrediensdata – masse↔volum ved tetthet, ts/ss
        kun < 60 ml (`SMALL_VOLUME_ML_THRESHOLD`), stk↔g ved standardvekt; `primary`/`derived`-flagg. Ren
        og testet.
  - [x] **Del 2 – INTERAKTIV enhetsveksling (ADR 0119):** ingredienslinjene klikk-veksler nå gjennom ALLE
        gyldige visningsenheter (g↔ml↔ts↔ss↔stk) ut fra linjens tetthet/standardvekt, drevet av domenets
        `displayUnitOptions`. Forener den tidligere volum-only-veksleren og det komplementære masse↔volum-
        hintet i ÉN modell (`apps/web/src/lib/recipe-line-units.ts`: `buildLineUnitCycle`/`nextLineUnit`/
        `selectedLineOption`/`lineComplementaryAside`; erstatter `ingredient-units.ts` + `recipe-line-mass.ts`).
        60 ml-regelen (ts/ss kun < 60 ml, også skalerte skje-linjer) og delenhet-semantikken (ADR 0099:
        delenhet beholder «fedd»-etiketten, hel-vare-vekt brukes aldri for et fedd) er bevart. Tetthets-/
        standardvekt-utledede mål merkes som anslag («~»); volum↔volum er deterministisk. Per-porsjon-
        skalering + avrundings-synk bevart (`lineRatios` bruker SAMME effektive enhet som vises). Det
        komplementære «~»-hintet flipper nå med den viste enheten.
  - [x] **Del 3 – kildebelagte delenhets-standardvekter (gram per fedd/skive/båt), ADR 0123:** repo-eier
        pekte på Mattilsynets «Mål, vekt og porsjonsstørrelser» (NLOD). Dataene ligger allerede i
        Matvaretabellens API (`portions`-feltet) som plattformen henter/snapshotter – f.eks. «1 fedd = 3 g»
        for hvitløk – og som `resolvePortionMassFacts` i dag filtrerer BORT (kun hele stykker → `gramPerPiece`).
        Ingen ny kilde/lisens-beslutning. Slices:
    - [x] **Slice 1 (#332):** additivt domenefelt `Ingredient.gramPerCountedUnit` (delenhet-etikett → gram)
          + ADR 0123 + test.
    - [x] **Slice 2 (#333):** `resolvePortionMassFacts` utleder nå `gramPerCountedUnit` fra delenhets-
          porsjoner (portionName = fedd/skive/båt, portionUnit «stk», unit «g»), nøklet per delenhet, med
          kildebelagt EvidenceItem + AttributeProvenance (delt `massFactDescriptor`). Hvitløk får
          `{ fedd: 3 }` ved siden av hel-vare-vekten 45 g. Begge mass-fakta-konsumentene (`mapFood`,
          `resolveMassFacts`) + prismassekonteksten i worker oppdatert.
    - [x] **Slice 3 (#334):** masselaget (`resolveIngredientMassGrams`) bruker nå `gramPerCountedUnit[
          countedUnit]` (antall × kildebelagt delenhet-vekt) i stedet for å degradere til
          `missing_canonical_mass`; eksplisitt `canonicalQuantity` har forrang; hel-vare-vekten brukes
          aldri. Provenance-gaten (`assessMassProvenanceCoverage`) godtar nå `gramPerCountedUnit.<delenhet>`
          som dekning for en delenhet-linje (ved siden av eksplisitt canonicalQuantity). ADR 0099-loopen er
          lukket. Tester.
    - [x] **Slice 4 (#335):** `displayUnitOptions` (ADR 0119) tilbyr nå delenhet↔g når `gramPerCountedUnit`
          finnes – ett alternativ per delenhet (`unit: "stk"` strukturelt + `countedUnit`-etikett, så det
          kontrollerte enhetsvokabularet ikke utvides). Hel-vare (stk) og delenhet er distinkte alternativer;
          hel-vare-vekten brukes aldri for en delenhet (ADR 0099). Domene + test.
    - [x] **Web-hookup (#336):** ingredienslinjenes enhetsveksler (`recipe-line-units.ts`) tar nå inn
          `gramPerCountedUnit` fra linjens ingrediens (`recipe-data.ts`: `RecipeIngredientView` +
          `pipelineRecipeView`) og veksler delenhet↔g med `countedUnit`-etiketten («2 fedd» ↔ «6 g»,
          2 × kildebelagt 3 g/fedd) – speiler masselagets delenhet-gren, hel-vare-vekt brukes aldri.
          Gjelder linjer SKREVET som delenhet (`stk` + `countedUnit`); masse-skrevne linjer dekkes av
          oppfølgingen under. ADR 0123-datakjeden (domene → mass → gate → domeneenhet) er lukket.
    - [x] **Oppfølging – masse-skrevne linjer → delenhet-etikett (Codex P2, #337):** en linje skrevet i
          gram («6 g» hvitløk) får nå «fedd»-alternativet. `buildLineUnitCycle` sender `gramPerCountedUnit`
          videre i ikke-`stk`-grenen, og vekslesyklusen nøkles nå på (enhet + delenhet) via en stabil
          `LineUnitOption.key` («stk» vs. «stk:fedd»): `nextLineUnit`/`selectedLineOption`/
          `lineComplementaryAside` + `RecipeDetail`-tilstanden skiller de to strukturelt-`stk`-alternativene
          (hel-vare-vekt vs. delenhet-vekt). Hel-vare-vekt brukes fortsatt aldri for en delenhet (ADR 0099).
          **ADR 0123-kjeden er nå komplett også for masse-skrevne linjer.**
- [x] **Fase 7 – Substitusjoner:** `IngredientSubstitution`-modell + UI + cook-mode + globale
      brukerpreferanser. **KOMPLETT.** Linjenivå-substitusjonene (ADR 0124) er kildebelagte, oppskrift-
      scopede data (slice 1–10, ende-til-ende). De GLOBALE brukerpreferansene (`SubstitutionRule`/
      ADR 0045) er nå anvendt ende-til-ende (ADR 0146, PR #434): konto-UI «Mine faste bytter» +
      persistens (user_preferences) + anvendelse i oppskrifts- og cook-visning (ren `applyGlobalSubstitutions`-
      kjerne; brukervalg, ikke kildebelagt, endrer ikke skår). Slices under:
  - [x] **Slice 1 (#339):** domenemodell `IngredientSubstitution` (`recipeId` +
        `recipeIngredientPosition`, prioriterte `alternatives` med valgfri `ratio`/`note`, påkrevd
        `confidence` + `source`, `status`/`isExampleData`-invariant, ingen duplikat-alternativ) +
        ADR 0124 + Vitest-test. Additivt og isolert (ingen DB/scoring/cook-mode/UI ennå).
  - [x] **Slice 2 (#342):** DB-migrasjon `ingredient_substitutions` (per-oppskrift-samling, FK →
        `recipes` on delete cascade, RLS uten policyer, jsonb `alternatives`/`source`, eksempel-ikke-
        publisert-CHECK) + atomisk `replace_ingredient_substitutions`-RPC (service_role) +
        `verify.sql`-sjekker + `SupabaseIngredientSubstitutionRepository` (validerer, UUID-policy,
        linjeposisjon-pre-sjekk; `replaceForRecipe`/`listByRecipe`, speiler RecipeStep-repoet) +
        row/store-mapping + tester. Kjørt mot DEV via GitHub Actions.
  - [x] **Slice 3 (#344):** visning i ingredienslista – `RecipeIngredientView.substitutions` (oppslåtte
        alternativnavn + valgfri ratio/rationale, nøklet på linjeposisjon) bygges i `pipelineRecipeView`
        (navn løst mot hele korpuset, `mvtIngredientById`), og `RecipeDetail` viser en «↔ kan byttes
        med …»-note under linjen (speiler `SubRecipeNote`). Eksempel-substitusjoner (`recipe-substitutions.ts`,
        `isExampleData`, merket «eksempel») for `recipe-eggerore` (smør → olivenolje/rapsolje) og
        `recipe-rod-linsegryte` (rapsolje → olivenolje) + ren resolver + tester. Ekte data leses senere
        fra `ingredient_substitutions`-laget (#342).
  - [x] **Slice 4 (#345):** visning i matlagingsmodus (cook-mode) – «finn frem»-lista viser nå «↔ kan
        byttes med …» under hver ingrediens (`GatherItem.substitutions`, samme resolver/kilde som
        ingredienslista; navn løst mot korpuset i `cook/page.tsx`). Eksempeldata merket «eksempel».
        «Vis i appen» er nå dekket på begge flatene.
  - [x] **Slice 5 (#347):** admin-UI for å legge inn substitusjoner – `/admin/substitutions` lister
        DB-oppskriftene med linjer + eksisterende substitusjoner, og et skjema legger til en ny
        (velg linje, alternativ-id-er fra korpus-datalist, begrunnelse, confidence, kilde). Ren domene-
        builder `buildIngredientSubstitution` (manual_entry-kilde, http(s)-gate på URL, `draft`/ikke-
        eksempel) + tester; server-actions (`addSubstitution`/`clearSubstitutionsForRecipe`, leser+
        skriver hele settet via repo); Supabase-wrappere (`ingredient-substitution.ts`/`recipe.ts`).
        Skriving krever at oppskriften er i DB (FK + RPC-validering), så admin velger blant DB-
        oppskriftene – samme begrensning som live brukervurderinger.
  - [x] **Slice 6 (#348):** les EKTE substitusjoner fra `ingredient_substitutions` (#342) i web-
        visningen. Ny `getLiveLineSubstitutions(recipeFixtureId)` (fixture→uuid-bro som live-ratings,
        navn løst mot korpuset) + ren `withLineSubstitutions`-override; oppskrifts- og cook-sidene
        foretrekker DB-substitusjoner per forespørsel og faller tilbake til eksempeldata når DB er tom
        (DB «vinner» for hele oppskriften, som live brukervurderinger). Tester. **Datakjeden er nå
        komplett: admin legger inn → DB → visning + cook-mode.**
  - [x] **Slice 7 (#349):** admin-UX-redesign (repo-eier-tilbakemelding) – `/admin/substitutions` er
        nå en intuitiv flate: hver ingrediens i oppskriften vises med VANLIG navn og en «+ Legg til
        substitutt»-knapp; substitutter legges inn ÉN og ÉN via søk på vanlig navn (ingen rå
        `ing-mvt-`-ider, ingen kommaliste). Interaktiv klient-komponent (`SubstitutionsAdmin`) +
        server-actions med objekt-argument (`saveSubstitution`/`deleteSubstitution`, korpus-validering +
        samtidighetstrygt append beholdt). Kilde/confidence settes automatisk (manual_entry) så admin
        slipper system-felter. Per-substitusjon «Fjern». **Fikset også (repo-eier-feilrapport):** admin
        redigerte en eldre DB-kopi av oppskriften (færre linjer) enn den appen viser, så substitusjoner
        havnet på feil ingrediens (rapsolje→løk) og ikke alle ingredienser vistes. Admin redigerer nå
        NØYAKTIG den viste oppskriften (`publishedRecipeViews`, alle linjer); posisjon valideres app-side
        mot den, og substitusjoner lagres på samme fixture→uuid-nøkkel som lesingen. Migrasjon dropper
        FK-en til `recipes` + fjerner RPC-enes recipe_ingredients-validering (validerte mot feil
        oppskrift), så det virker for ALLE viste oppskrifter.
  - [x] **Slice 8 – KI-agent FORESLÅR substitusjoner (frakoblet, #350):** versjonert prompt
        `substitution-suggestion@0.1.0` (`packages/prompts`, kun tekst-tolkning; forbyr deterministiske
        faktatall, prinsipp 9; korpus-id-er) + domeneskjema `SubstitutionSuggestionResult` (konvolutt,
        agent-vurdering, aldri `published` direkte) med `substitutionSuggestionSchemaFor(lineIngredientIds,
        allowedAlternativeIds)` bundet til oppskriftens linjer OG korpuset (avviser ugyldig posisjon,
        «erstatt X med X», og oppdiktet id utenfor korpuset – Codex P2) + ny run-type
        `substitution_suggestion` (migrasjon på `provenance_runs.run_type`-CHECK, kjørt mot DEV) +
        frakoblet workflow `suggestSubstitutions(input, client)` i `apps/worker` (bygg prompt → `runAgent`
        → valider → `ProvenanceRun`; injisert `ModelClient`, stub i test). Tester for domene/prompt/workflow.
  - [x] **Slice 9 – review→persistens-bro (domene-primitiv):** `buildSubstitutionFromSuggestion(
        suggestion, ctx)` gjør ETT godkjent agent-forslag om til en validert, persisterbar
        `IngredientSubstitution`. Delegerer til `buildIngredientSubstitution` (samme validering, http(s)-
        gate, `manual_entry`-kilde) og knytter på `provenanceRunId` for sporbarhet til agent-kjøringen.
        **Kilde-arkitektur (ADR 0124):** et agent-forslag har ingen egen kilde; review-steget fester en
        ekte kilde (admin), agent-runen spores via `provenanceRunId`. Tester.
  - [x] **Slice 10 (#351) – konsistent, jargongfri admin-UX på tvers av ALLE flatene** (ikke bare
        substitusjoner). Delt komponentkit (`apps/web/src/app/admin/_components/`): `admin-ui.tsx`
        (`PageHeader`/`Section`/`Banner`/`Pill`/`EmptyState`/`BackLink`), `labels.ts` (oversetter rå
        pipeline-statuser/beslutninger til menneskespråk – `candidateStatusLabel` m/tone), og
        `AdminNav.tsx` (vedvarende navigasjon mellom verktøyene, mest spesifikke lenke aktiv) montert
        i admin-layouten. Anvendt på pipeline, ingrediens-review, ingrediensregister, oppskrifter, ny
        oppskrift, substitusjoner og kandidat-detalj: rå statuser → «Til vurdering»/«Under arbeid»/
        «Publisert»/«Mangler ingrediensdata» m/farge; interne id-er, ADR-referanser og CLI-kommandoer
        fjernet fra brukerrettet tekst; «Supabase» → «Databasen» i admin-varsler. Codex-review fanget
        at `blocked_on_ingredients` (ADR 0093) falt til nøytral «Under arbeid» – nå eksplisitt
        «Mangler ingrediensdata» m/advarselstone + handlingsrettet «neste steg». Vitest for
        labels-helperen.
  - [~] **Senere slices (egne PR-er):** modell-tilkobling i drift er nå på plass (ADR 0140):
        `suggestSubstitutions` kjøres via Routine-håndtrykket (`pnpm agent substitutions start/submit`),
        validerer forslaget og lagrer det som artefakt. **Oppskrift→kontekst-sammenstilling er nå på
        plass:** `agent substitutions start --recipe <id>` bygger konteksten automatisk fra en
        pipeline-oppskrift + korpuset (ren, testet `buildSubstitutionContext`; håndskrevet `--input`
        beholdt som reserve). **Admin-review-UI er nå på plass (spor A, fil-artefakt + web-leser):**
        `sync:substitution-suggestions` baker committede agent-forslag inn i web-bundlet, og
        `/admin/substitutions` viser «KI-forslag til vurdering» der admin godkjenner ett forslag →
        `buildSubstitutionFromSuggestion` → publisert `IngredientSubstitution` (sporbar via
        `provenanceRunId`; posisjon validert mot den viste oppskriften). **Substitusjons-flyten er nå
        komplett ende-til-ende: agent foreslår → review → vises i app.**
- [~] **Fase 8 – kcal-skalering for alle med tilstrekkelig energidata** + full konsistens
      forberedelser/tilbereding/utstyr/cook (navngitte beholdere koblet til steg).
  - [x] **kcal-skalering ved tilstrekkelig (≥ 90 %) dekning (ADR 0125):** ren kjerne
        `energyBaseForScaling(nutrients, { minCoverage })` i `@etisk-mat/scoring` returnerer
        `{ baseKcalPerServing, isEstimate } | null`. Gate på BÅDE masse-dekning OG energidekning etter
        masse (`coveredMassGrams / totalResolvedMassGrams`) ≥ 0,9 (repo-eier/lege-valg). Anti-overdriv:
        en delsum løftes til fullt anslag (`/ energidekning`) så faktoren ikke blir for høy. Nytt additivt
        felt `EnergyPerServing.coveredMassGrams`. Wiret inn i `recipe-data.ts` (`energyPerServingKcal` +
        nytt `energyPerServingKcalIsEstimate`); `RecipeDetail` merker anslag med «~» + fotnote (som
        avrundings-fotnoten). Fullt kildebelagte oppskrifter uendret. Tester.
  - [x] **Masse-dekning etter VEKT, ikke linjeantall (ADR 0125-tillegg):** den linjebaserte masse-gaten
        var for streng for krydrede retter (f.eks. «Krydret tomatsuppe»: 2 av 7 linjer er krydder i ts
        uten tetthet → 5/7 = 71 % blokkerte, selv om krydderne veier < 0,5 %). Masse-gaten måler nå etter
        vekt: uløste linjer begrenses ovenfra (`unresolvedLineUpperBoundGrams`: volum × maks tetthet 2 g/ml,
        eller eksakt gram), dekning = `løst / (løst + Σ øvre grenser)`; ubegrensbare linjer (telt vare uten
        vekt) faller tilbake til linjebasert. Additivt `upperBoundGrams` på uløste masse-linjer. «Krydret
        tomatsuppe» og «Eggerøre» får nå kcal-skalering (anslag). Tester.
  - [x] **«Etter smak»-ingredienser teller ikke mot terskelen (ADR 0125-tillegg 2):** bevisst
        mengdeløse linjer (`unspecifiedQuantity`, ADR 0054, f.eks. «salt etter smak») er neglisjerbare
        og holdes utenfor kcal-skalerings-terskelen. Nytt `MassResolutionReason`-alternativ
        `unspecified_quantity` (skilt fra `missing_canonical_mass` = telt vare uten standardvekt, som
        fortsatt blokkerer). «Amerikanske pannekaker», «Bruschetta», «Guacamole», «Salsa», «Tabbouleh»
        får nå kcal-skalering; «Lasagne»/«Pico de gallo» forblir blokkert (ekte ukjente mengder). Tester.
  - [~] **Oppfølging – kildebelagte tettheter (g/ml) for krydder:** legg inn tetthet for pepper,
        kajennepepper m.fl. så ts→g regnes EKSAKT (mer nøyaktig kcal + riktige gram i ingredienslista).
    - [x] **Slice 1 – skje-utledet tetthet (ADR 0126):** `resolveSpoonDensityFact` utleder tetthet fra
          Matvaretabellens teskje-/spiseskje-porsjon (gram ÷ kanonisk skjevolum, 1 ts = 5 ml / 1 ss = 15 ml)
          som deterministisk fallback når matvaren mangler dl-porsjon OG ikke har FAO-alias. Prioritet:
          dl > FAO > skje (begge konsumenter: korpus `mapRow` + utkast/visning `fromMatvaretabellen`).
          Pepper får 0,6 g/ml, muskatnøtt 0,8 g/ml; ts-linjer round-tripper eksakt. Tester.
    - [x] **Slice 2 – FAO-tetthet for ml-målte råvarer (ADR 0127):** jalapeño → FAO «Chili, red» (0,5 g/ml)
          og limesaft → FAO sitrusjuice (1,038 g/ml), lagt til den kuraterte `NORWEGIAN_TO_FAO`-aliasen
          (Matvaretabellen mangler volumdata for begge – verifisert mot live-API-et). **Pico de gallo får
          nå kcal-skalering.** Repo-eier-beslutning på kilde (FAO, allerede godkjent). Tester.
    - [x] **Slice 3 – Lasagne (ADR 0128):** «Vann, drikkevann» (Matvaretabellen 13.033) hentet inn som
          korpus-ingrediens `ing-mvt-vann` (0 kcal + 1,0 g/ml → både tetthet og 0-kcal-næring, så
          energidekningen holder); lasagnens vann-linje re-nøklet og det ubrukte `ing-vann`-utkastet
          slettet. Miso-linjen skrevet om til veid grammål (4 ss ≈ 70 g; miso-paste mangler tetthet i
          godkjente kilder). **Lasagne får nå kcal-skalering.** Dermed har alle publiserte oppskrifter
          med tilstrekkelig energidata kcal-skalering. Tester.
    - [x] **Kajennepepper låner Chilipulver-data (ADR 0129):** «Chilipulver» (Matvaretabellen 06.152)
          hentet inn i korpuset (`ing-mvt-chilipulver`, tetthet 0,6 g/ml via teskje). Kajennepepper låner
          tettheten + næringen (`buildBorrowedNutritionEvidence`, ADR 0115; lånte admin-bevis med lavere
          confidence + «lånt»-merking, kilde bevart). Beholder «kajennepepper»-navnet i oppskriften.
          Bonus: «Krydret tomatsuppe» går fra kcal-anslag til fullt kildebelagt. **Datafiksen for
          kcal-skalering er nå komplett** – alle publiserte oppskrifter med tilstrekkelig energidata skalerer.
  - [~] **Deklarativt datalån mellom ingredienser (ADR 0130):** generaliserer de ad-hoc-lånene over
        (kajennepepper/limesaft) til en gjenbrukbar kobling: en ingrediens som mangler egen næring/tetthet
        i Matvaretabellen LÅNER fra en lignende korpus-ingrediens, definert ÉN gang og gjeldende i ALLE
        oppskrifter. Kun næring + tetthet (IKKE miljø/dyrevelferd). «Lånt fra X»-forklaring med lenke på
        ingredienssiden; utlåner må finnes i korpuset (sporbart). Slices:
    - [x] **Slice 1 – domene-primitiv:** `IngredientDataBorrow`-skjema (minst én utlåner, ingen selv-lån)
          + ren `expandIngredientDataBorrows` (bygger lånte næringsbevis via `buildBorrowedNutritionEvidence`
          + lånt tetthet, nøklet på låntaker; kjøres likt i web og worker) + tester. Additivt.
    - [x] **Slice 2 – register + web + UI:** kuratert register `INGREDIENT_DATA_BORROWS` (limesaft →
          sitronsaft, kajennepepper → chilipulver) m/korpus-håndheving av utlåner. Delt web-modul
          `@/data/ingredient-data-borrow` (utvider lån mot korpuset) brukt i oppskriftsskåring
          (`recipe-data`), ingrediens-katalog (`published-ingredients` – setter lånt tetthet + tar med
          utlånere så lenken virker) og ingrediensside (`published-ingredient-detail` – union lånt næring
          + «lånt fra X»-info). Banner på `/ingredienser/[slug]`. **Migrert:** den statiske kajennepepper-
          admin-bevis-fila (#366) og limesaft-FAO-tettheten (#364) er erstattet av registeret. Tester.
    - [x] **Slice 3 – worker-pipeline-skåring:** `runScoreStep` (apps/worker) anvender nå datalånet med
          samme `expandIngredientDataBorrows`-kjerne (henter utlånerens næring/tetthet via de samme
          storene), så lånet gjelder også utenfor web-bundlet. Lukker Codex-P1 (migreringen regredierte
          ikke worker-stien). **Datalån-funksjonen er nå komplett: web + worker + UI, deklarativt og
          dynamisk.** Tester. Codex-P2: tetthetslån vises nå med «lånt fra X»-kilde på «Volum og vekt».
  - [x] **Redigerbare datalån i DB + admin-UI (ADR 0131):** løft det kuraterte kode-registeret til en
        DB-tabell + admin-UI, så repo-eier kan legge inn/endre/fjerne datalån uten kode. Speiler
        substitusjons-arkitekturen (ADR 0124): DB + atomisk RPC + repository + admin-UI, «DB vinner,
        seed som fallback». Kode-registeret beholdes som seed. **KOMPLETT** (DB + admin-UI + web
        (ingredienssside + oppskriftsskåring + katalog) + worker, alle med DB∪seed). Slices:
    - [x] **Slice 1 – DB-migrasjon:** `ingredient_data_borrows` (text-nøkkel `ingredient_id`, nullable
          `nutrition_from_id`/`density_from_id`, `rationale`, created/updated; CHECK minst én utlåner +
          ingen selv-lån; RLS uten policyer) + atomisk `upsert_ingredient_data_borrow`/
          `delete_ingredient_data_borrow` (service_role) + `verify.sql`-sjekker. Kjørt mot DEV (#369).
    - [x] **Slice 2 – repository:** `SupabaseIngredientDataBorrowRepository` (Zod-validering,
          korpus-håndheving av utlåner, ingen selv-lån) + row/store-mapping + tester (#370).
    - [x] **Slice 3 – admin-UI:** `/admin/data-borrow` + AdminNav-lenke; korpus-søk på vanlig navn for
          låntaker + utlåner, velg næring/tetthet, fritekst-begrunnelse; server-actions. Validerer at
          utlåneren faktisk HAR dataene som lånes (Codex P2). (#371)
    - [x] **Slice 4 – wiring (DB vinner, seed fallback):** felles ren kjerne `expandBorrowsFor` +
          `unionIngredientDataBorrows` (DB∪seed, delt via `@etisk-mat/domain`) + async
          `loadActiveBorrowExpansion` (server-only).
      - [x] **4a – ingredienssiden:** `/ingredienser/[slug]` leser DB∪seed per forespørsel → lånt næring,
            «lånt fra X»-banner og lånt tetthet slår ut uten ny deploy. Tester. (#372)
      - [x] **4b – oppskriftsskåring:** `pipelineRecipeView(recipe, expansion)` + `publishedRecipeViews()`
            bruker DB∪seed per forespørsel (rekalkulert kun når DB-lån finnes; rask seed-sti ellers,
            request-memoisert). Verifisert 2026-07-01: `recipe-data.ts` bruker `loadActiveBorrowExpansion`.
            Tester for at et lån endrer kcal-dekning/helseskår.
      - [x] **4c – ingrediens-katalog:** per-forespørsel `loadPublishedIngredients()`/
            `loadPublishedIngredientBySlug()` (DB∪seed): DB-utlånere får alltid en oppføring/side
            (sporbarhet) + lånt tetthet i katalogen. Ingrediens-liste + -detaljside bruker den.
            Statisk seed-katalog beholdt for synkrone konsumenter. Tester.
        - [x] **Duplikat-opprydding på `/ingredienser` (#424):** fjernet den overflødige «Fra
              databasen»-seksjonen som duplikerte hver DB-ingrediens etter at katalogen ble DB∪seed.
              Live-ingrediensene slås nå sammen med katalogen i SAMME kategori-visning og de-dupliseres
              på slug (katalog vinner ved kollisjon – samme regel som `/sok` og detaljsiden), så DB-kun-
              ingredienser (verken oppskriftsbrukt eller datalån-utlåner) beholdes under sin kategori i
              stedet for å forsvinne (Codex P2).
      - [x] **4d – worker:** `runScoreStep` union-er DB-lån over kode-seedet (DB vinner) via en valgfri
            `dataBorrows`-store-port (`PipelineStores.dataBorrows`); utelatt ⇒ kun seed (filpipelinen
            har ingen Supabase ennå). Tester med fake store. Delt `unionIngredientDataBorrows` i domenet.
  - [x] **Redigerbare kildedyr i DB + admin-UI (ADR 0131-speil):** løft kildedyr-klassifiseringen
        (ADR 0136/0138) fra kuratert kode-seed til en DB-tabell + admin-UI, så repo-eier kan legge inn/
        endre/fjerne kildedyr uten kode. Speiler datalån (ADR 0130/0131) NØYAKTIG: DB + atomisk RPC +
        repository + DB∪seed-wiring + admin-UI, «DB vinner, seed som fallback». Velferdstallene er fortsatt
        deterministiske (prinsipp 9); DB endrer kun HVILKET kildedyr en ingrediens klassifiseres som.
        **KOMPLETT** (DB + repository + impact-seam + web (ingredienssside + oppskriftsskåring) + worker
        (store-port) + admin-UI, alle med DB∪seed). Slices:
    - [x] **Slice 1 (#414) – DB-migrasjon:** `ingredient_welfare_sources` (text-nøkkel `ingredient_id`,
          `source_animal` CHECK mot `WelfareSourceAnimal`-vokabularet, `rationale`, nullable
          `provenance_run_id`) + atomisk upsert/delete-RPC (service_role) + `verify.sql`. Kjørt mot DEV.
    - [x] **Slice 2 (#415) – repository:** `SupabaseIngredientWelfareSourceRepository` (upsert/delete/
          list; Zod-validering + UUID-policy på `provenanceRunId`). Eksportert fra `@etisk-mat/repository`.
    - [x] **Slice 3a (#416) – impact-seam:** `buildPipelineWelfareEvidence(sources)` eksponert i
          `@etisk-mat/impact` (behaviorsbevarende; `pipelineWelfareEvidenceByIngredientId` bygges via den).
    - [x] **Slice 3b (#417) – web DB∪seed-loader:** ren `@/data/ingredient-welfare-source`
          (`expandWelfareSources`/`unionWelfareSources`/`SEED_WELFARE_EXPANSION`) + server-only
          `loadActiveWelfareExpansion` (`react`-cache). Wiret inn i `ingredient-impact.ts`,
          `published-ingredient-detail.ts`, ingrediens-detaljsiden og `recipe-data.ts` (`pipelineRecipeView`
          + `publishedRecipeViews`, velferds-signatur i visnings-cache-nøkkelen). Empty-DB ⇒ IDENTISK rask
          sti. Codex P2: emitterer bevis også for publiserte UTKAST-ingredienser (ikke-`ing-mvt-*`). Tester.
    - [x] **Slice 3c – worker:** `runScoreStep` (apps/worker) union-er DB-kildedyr over seedet (DB vinner)
          via en valgfri `welfareSources`-store-port (mirror `dataBorrows`-porten i `PipelineStores`);
          utelatt/feilende ⇒ kun seed. For ingredienser DB reklassifiserer byttes SEED-rubrikkens
          velferdsbevis ut med rubrikken for det aktive kildedyret (matchet på deterministiske id-er;
          admin-velferd urørt), også for utkast-id-er (Codex P2-paritet). Tester med fake store.
    - [x] **Slice 4 (#421) – admin-UI:** `/admin/welfare-source` (korpus-søk på vanlig navn – kun ANIMALSKE
          ingredienser, utenlandsk meieri utelatt via `NON_NORWEGIAN_DAIRY_IDS` (Codex P2) – + velg kildedyr
          fra `WelfareSourceAnimal` + fritekst-begrunnelse; server-actions med admin-auth; AdminNav-lenke
          «Kildedyr»). Speiler `/admin/data-borrow`. Repo-eier testet i UI før merge. **ADR 0131-speil-
          kjeden er nå komplett ende-til-ende: admin redigerer kildedyr → DB → web-skåringen leser DB∪seed
          live (worker via store-port når en Supabase-store wires inn i fil-pipelinen).**
  - [x] **Full konsistens forberedelser/tilbereding/utstyr/cook (navngitte beholdere koblet til steg,
        ADR 0145) – KOMPLETT:** mise en place-beholdere er nå et førsteklasses, maskinlesbart domene-
        primitiv, koblet ende-til-ende (domene → konsistenssjekk → review → agent → cook-UI → DB).
    - [x] **Slice 1 – domene-primitiv + konsistenssjekk:** `RecipeStepContainer` (`{ id, label }`) +
          additive `RecipeStep`-felter `introducesContainers`/`usesContainerIds` (etikett defineres ÉN
          gang der beholderen innføres; senere steg refererer via id). Ren `checkStepContainerConsistency`
          flagger ukjent/for-tidlig-brukt/dobbelt-innført/ubrukt beholder. Additivt/bakoverkompatibelt
          (tomme felter ⇒ ingen funn). ADR 0145 + Vitest. Ingen DB/UI/agent ennå.
    - [x] **Slice 2 – pipeline-deteksjon:** `detectContainerInconsistencyReviewIssues` løfter funnene fra
          `checkStepContainerConsistency` til `container_inconsistency`-review-issues (søster til
          `unused_equipment`/`prep_cook_inconsistency`): `recipe_step`-warning m/stegtekst og
          `problemKind`-kontekst, distinkt id per beholder (id-broen utvidet med `containerId`), rettes via
          `edit_steps`. Wiret inn i pipeline-review-steget (`apps/worker`). Tester.
    - [x] **Slice 3 – agent-prompt:** `guided-step-generation` bumpet til `@0.5.0` med ny regel R12 –
          agenten skal emittere de STRUKTURERTE beholder-feltene (`introducesContainers` m/`{id,label}` +
          `usesContainerIds`), maskinlesbart koblet, ikke bare skrive beholderen inn i trinnteksten (R11).
          Output validerer mot `RecipeStep` (bærer allerede feltene); inkonsistens fanges av Slice 2s
          detektor som review-warning (ikke hard avvisning). Prompt-tester oppdatert.
    - [x] **Slice 4 – utstyr/cook-visning + DB:** cook-UI-et tar beholderne inn i «Finn frem utstyret»-
          sjekklista (uten å duplisere det agenten alt førte opp) og viser «Ha klart i …»/«Hent fra …»
          per steg (rene, testede hjelpere i `apps/web/src/lib/step-containers.ts`; `containerLabelsById`
          slår opp etiketten for `usesContainerIds`). DB-persistens krevde INGEN migrasjon: beholder-
          feltene rir med i den eksisterende `structured_steps`-jsonb-en (ADR 0136) og round-tripper via
          `RecipeStep.parse` (verifisert i `recipeRow.test.ts`). `next build` grønt.

## Opprydding: alt oppskrifts-/ingrediensinnhold i databasen (DB som fasit)

> Repo-eier (2026-06-29) ville rydde i dobbeltsporet der innholdet som vises bor i repoet
> (pipeline-køen → innebakt `published-recipes.generated.json` + Matvaretabellen-snapshot), mens
> databasen har skjemaet men står tom for det. Valgt: **trinnvis** flytting med web som til slutt
> leser **ferskt fra databasen**.

- [x] **Steg 1 – seed hele det publiserte korpuset til databasen (ADR 0133):** ny idempotent, guardet
      dev-seed (`seed:published-corpus`) som skriver alle publiserte oppskrifter (16, 117 linjer) +
      pipeline-ingrediens-utkast (5) + kilde-records/snapshots, med Matvaretabellen-korpuset (50) som
      FK-grunnlag. Speiler eksempeloppskrift-seeden (ADR 0049): rene `prepare`/`seed`-funksjoner,
      UUIDv5-remapping, dry-run som standard, GitHub Actions-workflow + runbook. Skår/strukturerte steg
      seedes bevisst ikke (re-beregnes / egen tabell). Enhetstester + pg-integrasjonstest (hele køen
      seeder uten invariantfeil). **Kjørt mot DEV** (#379/#385/#386): inspeksjons- + reset+seed-workflow
      ryddet gammel eksempel-seed (egg-slug-kollisjon) og seedet hele korpuset rent (50 ingredienser +
      5 utkast + 16 oppskrifter + 117 linjer + kilder/snapshots).
- [~] **Steg 2 – web leser oppskrifter/ingredienser live fra databasen:** bytt visningsstiene
      (`recipe-data.ts`/`published-recipes.ts`/`published-ingredients.ts`) til å hente fra Supabase per
      forespørsel (som `getLiveIngredientDetail` allerede gjør for ingrediensdetaljer), og pensjonér det
      innebakte `published-recipes.generated.json`. Egen ADR/PR.
  - [x] **Del A – forutsetning: utvid recipe-persistenslaget (ADR 0136, #391):** `recipes`/
        `recipe_ingredients` + RPC-ene + `recipeRow`-mapperen holder nå ALLE visningsfeltene
        (`totalTimeMinutes`, `equipment`, `preparationSteps`, `cookingSteps`, `structuredSteps`,
        linje-`countedUnit`/`form`). Migrasjon + verify-sjekk + mapper-round-trip + pg-test. Kjørt mot
        DEV + korpuset re-seedet så radene fylles. (Codex-P2 på #379.)
  - [x] **Del B – selve omleggingen (ADR 0141, #405):** de brukerrettede lese-stiene henter nå de
        publiserte oppskriftene LIVE fra Supabase per forespørsel, bak seamen `loadPublishedPipelineData()`
        (nå async + request-cachet). `pipelineRecipeView`/`applyRecipeOverride`/`scoresFromRecipeResult`
        er uendret.
    - 🔴 **Id-nøkling LØST:** id-broen (`recipe-id-bridge.ts`) inverterer den deterministiske
      fixture→UUIDv5-mappingen og gjenoppretter fixture-id-ene (ingrediens-id-er fra korpus/utkast;
      oppskrifts-id fra `recipes.external_id` – ADR 0144 – med `recipe-${slug}` + lite unntakskart som
      verifisert fallback), **verifisert mot den lagrede UUID-en** så overlegg/substitusjoner/vurderinger
      aldri stille brytes. Eggerøre beholder substitusjoner/overlegg.
    - 🟠 **Sync→async LØST:** seamen er nettverks-backet + `react`-cachet; den synkrone bundle-leseren
      beholdt som `loadStaticPipelineData()` for sekundærflater/tester + fallback uten Supabase.
  - [x] **Del C – sekundærflatene som lister/teller oppskrifter leser live (ADR 0142):** ingrediens-
        registeret (bruksopptelling + slett-vakt), admin-oppskriftslista og admin-dashboard-tellingen
        leser nå de publiserte oppskriftene LIVE via `publishedRecipes()`/`publishedRecipeViews()`
        (degraderer til bundlet uten Supabase). Ingen produksjonsflate viser lenger et frosset
        oppskrifts-bilde; man trenger ikke kjøre `sync:recipes` for at admin skal se en nypublisert
        oppskrift. Bundlet er innsnevret til fallback + synkron referansedata + testfixtur.
  - [x] **Del D – full pensjonering av bundlet (ADR 0143):** den synkrone referansedataen
        (`ingredientDrafts`/`adminEvidence`/`reviewable`) + ingrediens-katalogens id-indeks
        (`recipeIngredientIds`) er flyttet til en liten committet, IKKE-oppskrifts fil
        (`pipeline-reference.generated.json`, via `pnpm sync:reference`), lest synkront ved modul-init via
        `loadPipelineReference()`. `published-recipes.generated.json` + `sync-published-recipes.mjs` +
        `pnpm sync:recipes` er **slettet**. Oppskriftene leses live fra DB; en Node-only filsystem-fallback
        (`pipeline-corpus.ts`, `loadFallbackRecipes()`) leser den traced `data/pipeline/`-køen ved
        forespørselstid (aldri prod-init) når Supabase er nede – dev/CI/tester og prod. `recipe-id-bridge.test.ts` + de pinnede
        skår-/nærings-testene kjører nå mot `data/pipeline/`-fasiten. `recipeViews`/`recipeViewBySlug`
        flyttet til Node-only test-fixturet `recipe-data.fixtures.ts`.
  - [x] **Del E – `recipes.external_id` som varig erstatning for fixture-id-broens gjetting (ADR 0144,
        #418):** DB er nå SELVBESKRIVENDE. Ny nullable kolonne `recipes.external_id` (+ unik partial
        index) lagrer den opprinnelige fixture-id-en (`recipe-eggerore`); seeden
        (`publishedCorpusSeed`) skriver den, og broen leser `recipe.externalId` direkte i stedet for å
        gjette `recipe-${slug}` + unntakskart (beholdt kun som verifisert fallback for rader uten
        external_id). Domenet fikk valgfri `Recipe.externalId`; RPC-ene utvidet additivt.
        `ingredients.external_id` bevisst IKKE innført (ingrediens-inversjonen er allerede robust).
        Migrasjon kjørt mot DEV + korpuset re-seedet (17/17 publiserte rader har external_id –
        verifisert over PostgREST, inkl. de tre unntaks-oppskriftene).

## Historikk

Den tidligere lange loggen «Fra kritisk gjennomgang» (fullført arbeid t.o.m. ADR ~0109) er fjernet for
oversiktens skyld – fullført arbeid spores i git-historikk og i `docs/adr/`. Gjenstående,
ikke-fase-spesifikke oppgaver står under «Neste anbefalte oppgaver». Én betinget post beholdt:

- [ ] **Mattilsynet open-data: hard gate-håndheving når API-et tas i bruk** (besluttet 2026-06-16).

## Neste anbefalte oppgaver

### Produkt og brukeropplevelse
- [~] **Veiledet matlagingsmodus («presentasjonsmodus»):** interaktiv, fortløpende steg-for-steg-
      veiledning med «play»-knapp, mise en place (klargjør alt først), utstyrsliste, og **flere parallelle
      timere**. Se `docs/product/guided-cooking-mode.md` for full beskrivelse, datamodell-skisse,
      foreslåtte forbedringer og mulig fasing.
  - [x] **Fase 1 – domenemodell (ADR 0026):** strukturert `RecipeStep`-skjema i `packages/domain`
        (`kind`-vokabular, påkrevd `text`-fallback, `ingredientRefs` med valgfri mengde, `equipment`,
        valgfri parallell-`timer`, `dependsOn`, `sensoryCue`) + tester. Kun datakontrakt – ingen
        `Recipe`-kobling, persistens, agent-generering eller UI ennå.
  - [~] **Fase 2 – steg-bygger:** deterministisk `buildGuidedSteps(recipe, ingredientsById)` i
        `@etisk-mat/scoring` som lager mise en place + ett strukturert steg per fritekst-linje, med
        heuristisk `kind` og auto-gjenkjente timere («3 minutter»→180 s). Ren/testbar, ingen KI/nettverk.
        Gjenstår: KI-agent-generering (validert JSON, confidence, `ProvenanceRun`, review-status) som
        forfiner stegene – krever tilkobling til modellleverandør (egen, senere fase).
  - [~] **Agent-prompt forberedt:** versjonert `guidedStepGenerationPrompt`
        (`guided-step-generation@0.1.0`, `packages/prompts`) som koder inn fire-fase-flyten (Ingredienser
        → Utstyr → Forberedelser → Tilbereding), kategorisert «finn frem», utstyrsutledning (inkl.
        mellomlagringsbeholdere), `recipeIngredientPosition`-referanser, timere og `confidence`/
        `needs_review`. Bygger kun tekst (ingen API-kall); klar når en modell senere kobles på.
  - [~] Fase 3 – kobling til `Recipe` + persistens. **Design klart (ADR 0027):** egen `recipe_steps`-
        tabell (komposittnøkkel `(recipe_id, position)`, atomisk RPC, `jsonb` for refs/utstyr/dependsOn,
        nullable `provenance_run_id`), eget `SupabaseRecipeStepRepository` (uendret `Recipe`-kontrakt),
        pre-sjekk av `recipeIngredientPosition`, og ny `guided_step_generation` run-type. Implementasjon:
    - [x] **`guided_step_generation` run-type:** lagt til i `ProvenanceRunType` (domene) + CHECK-migrasjon
          `20260609130000_*` + `verify.sql`-sjekk i migrasjons-CI + domenetest. Speiler `source_import` (ADR 0024).
    - [x] **`recipe_steps`-migrasjon + atomisk RPC:** tabell (komposittnøkkel `(recipe_id, position)`,
          cascade, RLS, `jsonb`-felt, nullable `provenance_run_id`-FK) + `replace_recipe_steps`-RPC; verifisert
          i migrasjons-CI. Skjema-doc oppdatert.
    - [x] **`SupabaseRecipeStepRepository` + mapping:** `replaceForRecipe` (validerer, krever unik `order`,
          pre-sjekker `recipeIngredientPosition` mot `recipe_ingredients`, skriver atomisk via RPC) +
          `listByRecipe` (`fromRecipeStepRow`). Skriver validerte `RecipeStep` rett som jsonb (domenefeltene
          matcher RPC-en). Enhetstestet med injisert store.
    - [ ] Gjenstår: lese/skrive i app + agent-generering (etter resten av design-reskinnen / modell-tilkobling).
  - [~] **Fase 4 – presentasjonsmodus-UI:** ny rute `/recipes/[slug]/cook` (server) bygger steg via
        `buildGuidedSteps` for eksempeloppskriftene og rendrer klient-komponenten `CookingMode`: ett steg
        om gangen (Forrige/Neste + framdrift), «Start timer» med **flere parallelle nedtellinger** i en
        bunnstripe (pip + «Ferdig!» ved 0), skjerm-våken (wake lock, best-effort). «▶ Start veiledet
        matlaging»-knapp på `/recipes`.
  - [x] **Kategorisert «finn frem»-sjekkliste (repo-eier-tilbakemelding):** «Finn frem»-steget vises som
        en avkryssingsliste gruppert etter ingredienskategori (kryddere/grønnsaker/oljer samlet); avkrysset
        rad blir delvis gjennomsiktig. Eksempeloppskriftene fikk realistiske tider så timerne kan testes.
  - [x] **UX-runde 2 (repo-eier-tilbakemelding):** liten forbokstav i ingredienslister; auto-videre når
        alt er krysset av; Forrige-knapp OVER kortet og Neste-knapp UNDER, begge med forhåndsvisning av
        nabokortet; tastatur-navigasjon (pil/mellomrom/backspace); serielle timere (Start-knappen disables
        med «Vent til forrige timer er ferdig om mm:ss» mens en timer løper); avslutnings-hilsen i 2 s.
        Gjenstår fra ønskelisten: ekte PARALLELLE timere krever steg-metadata (parallell/avhengighet) –
        agent-oppgave.
  - [x] **Opplesing (TTS) + lengre hilsen:** «🔊 Les opp»-bryter som leser gjeldende steg på norsk
        (`SpeechSynthesis`, best-effort) håndfritt, leser nytt steg ved hvert bytte og stopper ved av/
        avslutning. Avslutnings-hilsenen forlenget til 4 sekunder.
  - [x] **Avkryssing + lagret framdrift:** framdrift (gjeldende steg, avkryssede ingredienser, fullførte
        steg) lagres lokalt per oppskrift (`localStorage`), så man kan ta en pause og fortsette der man
        slapp. Fullførte steg markeres «✓ Fullført» (også i Forrige-forhåndsvisningen). «Start på nytt»-
        knapp nullstiller; framdriften ryddes ved fullføring.
  - [x] **Designsystem-reskin av matlagingsmodusen (Claude Design-handoff):** cook-modusen følger nå
        Etisk Mat-designsystemet (varme nøytraler + leire, serif-display, egne tokens) i stedet for den
        generiske emerald/gray-Tailwind-paletten. Tokens + cook-stiler + responsiv variant i `globals.css`;
        `CookingMode.tsx` reskinnet med `.emd-cook*`-klasser, linje-ikoner og chip-toner per steg-type,
        som en fokus-modus (fast overlay over global nav). **All logikk uendret.** Designreferansene fra
        handoffen ligger i `design/` (README + prototype + skjermbilder). Fonter (Source Serif 4, Hanken
        Grotesk, IBM Plex Mono) lastes via `@import`.
  - [x] **Reskin av øvrige brukerflater til designsystemet (4 PR-er):** komponent-CSS app-bredt + global
        ramme (nav/banner/footer/bakgrunn) + forside; delte UI-komponenter (`Card`/`ScoreBar`/
        `ExampleDataBadge`) + oppskriftssiden; ingredienser + ingrediensdetalj; metode + om. Varme
        nøytraler + leire + serif overalt; tabell-semantikk bevart. Admin/dev-sider beholder gammel stil.
  - [ ] Gjenstår: dødtid-forslag under lange timere, og å kjøre modusen på DB-oppskrifter (fase 3).
  - [~] **Fire-seksjons oppskriftsstruktur (repo-eier-visjon):** Ingredienser, Utstyr, Forberedelser,
        Tilbereding. **Innført i matlagingsmodusen:** `buildGuidedSteps` bygger nå fire seksjoner –
        `gather_ingredients` → `gather_equipment` (fra `recipe.equipment`) → forberedelser
        (`preparationSteps`) → tilbereding (`cookingSteps`), med grasiøs fallback til flat `steps` når de
        strukturerte feltene mangler (bakoverkompatibelt). Cook-UI-et viser utstyret som en avkryssingsliste
        (samme mønster som «finn frem»-ingrediensene, med lagret framdrift). Gjenstår: skjul/vis for
        Utstyr/Forberedelser, kategorisering av utstyr, og agent-basert utstyrsutledning + prep/tilbered-
        separasjon for vilkårlige (ikke håndskrevne) oppskrifter. Se `docs/product/guided-cooking-mode.md`.
- [~] **Naturlige/telte enheter uten tvungen masseomregning (ADR 0029):** `canonicalQuantity`/
      `canonicalUnit` er nå **valgfrie for `stk`** (påkrevd + konsistenssjekket for g/ml/ts/ss som før).
      Telte råvarer uten kjent standardvekt («frø fra 3 kardemommekapsler») kan lagres uten masse.
      Masselaget gir `missing_canonical_mass` (ingen massebidrag, ingen feil); provenance-/publiserbarhets-
      gaten krever ingen masse-faktatall for slike linjer. DB: `recipe_ingredients.canonical_quantity/-unit`
      gjort nullable + paringssjekk (verifisert i migrasjons-CI). `stk` beholdes i visningen.
      **Gjenstår (bevisst utsatt, ADR 0029):** sammensatte/kvalifiserte mengder (egen «fri mengde»-
      representasjon eller note-basert), og kildebelagte `gramPerPiece`-standardvekter der vi *ønsker*
      masse. Se `docs/product/natural-and-count-quantities.md`.

### Stabilisering (oppfølging fra Fase 9A-audit)
- [x] Harmonisér referanse-eksistenssjekk i repositoryene (Fase 9B-2B, ADR 0020).
- [x] Samle de strukturelt like `provenanceRunExists`-portene til én delt port (Fase 9B-2A).
- [x] Integrasjonstest som kjører alle migrasjonene mot en ephemeral Postgres (fanger skjema-drift).
      Innført i Fase 9B-1 (`migrations`-jobb i CI + `supabase/test/`).

### Datagrunnlag og policy
- [x] **Denylist vann fra Kassalapp-prissetting (#400, ADR 0139):** ny sentral
      `KASSALAPP_PRICE_DENYLIST` (vann o.l.) + status `denied`. `runPriceAcquire` avviser vann før
      token/nettverk, beredskapsskriptet `acquire-kassalapp-price` likeså, og denylisten håndheves ved
      kilden (`kassalappPriceSelection` filtreres) så ALLE konsumenter dekkes av én vakt. Den
      feilaktige flaskevannsraden (~7,93 kr/kg) er fjernet fra snapshotet. Vi priser vann verken til
      flaskevann eller en oppdiktet 0 – vi UTELATER det (prinsipp 9). Identifisert via Codex-review av
      PR #388 (Gulrotsuppe).
- [x] **Dyrevelferd for norsk meieri (matfløte) – LØST via ADR 0136:** `ing-mvt-matflote` arver nå
      melkeku-velferden deterministisk (kildedyr = melkeku; alle norske kumelkprodukter deler samme
      velferd). Ingrediensen står i den kuraterte `CATTLE_WELFARE_SELECTION` i `@etisk-mat/impact`
      (konfidens 0,3, ikke 0 %), så etikkskåren for meieri-oppskrifter er ikke lenger kunstig capped.
      Egen `acquire-welfare`-agentkjøring er ikke nødvendig for matfløte. (Den tomme
      `acquired-welfare-sources.json` gjelder kun den AGENT-auto-innhentede stien; det kuraterte
      kode-seedet dekker matfløte.)
- [~] Konkretiser **godkjente** kilder: vurder lisens/bruksrett og sett `approvalStatus = approved` per kilde. Kandidatliste + `SourceRecord`-register + praktisk vurderingsflyt (`/admin/sources`, `docs/source-policy/source-approval-policy.md`) er på plass. **Matvaretabellen er menneskelig godkjent for `nutrition`** (første reelle approved-kilde), og en **kontrollert testimport av 3–5 ingredienser** er gjennomført (`packages/matvaretabellen/`). Gjenstår: vurdering av øvrige kandidatkilder per dimensjon, og oppskalering av importen (mappingreview, workflow, DB, UI).
- [x] Enhetshåndtering for antall/stykk: `stk` innført, med standardvekt `gramPerPiece` eller eksplisitt `canonicalQuantity` som sporbart grunnlag (ADR 0006).
- [x] Tetthetsbasert konvertering volum→masse (`ml`→`g`) der `densityGramPerMl` finnes: forklarbart
      masselag i `@etisk-mat/scoring` (`mass.ts`). Gjenstår: `AttributeProvenance` på `densityGramPerMl`
      før bruk i publiserte skårer, og selve masse-vektede aggregeringen.
- [x] **Dekningshjelper for masse-faktatall (ADR 0022):** `assessMassProvenanceCoverage` rapporterer
      provenance-dekning + `publishable` for en oppskrifts masse-faktatall (tester for de tre
      `stk`-veiene + manglende provenance). Ren sjekk, ingen håndheving.
- [ ] **Ta provenance-/kildegaten i faktisk bruk:** fest `AttributeProvenance` for konkrete faktatall
      og sett kilder til `approved` (forutsetter reell lisens-/bruksrettsvurdering – en bevisst
      menneskelig beslutning, ikke automatisert). Eventuell confidence-terskel når terskler innføres.

### Domene og validering
- [x] ID-strategi: bred `Id` beholdt, `Uuid`/`ProductionId` + `isUuid`/`isFixtureId` innført (ADR 0009). Innstramming til UUID skjer i persistenslaget.
- [ ] Normalisér kilder: eget `sources`-register med `sourceId`-referanse (nå er `SourceMetadata` innebygd).
- [x] Kontrollert enhetsvokabular for `EvidenceItem.valueUnit` (`EvidenceValueUnit`, ADR 0010); `valueUnitText` som tillegg for spesialtilfeller.
- [ ] Definér lagringsmodell (DB-skjema) avledet av domenemodellene.

### Scoring
- [x] `health`-formel på ingrediensnivå (`health@0.2.0`, heuristisk: fiber/protein positivt;
      salt/sukker/mettet fett negativt, per 100 g; se `docs/scoring/health-0.2.0.md`). Gjenstår:
      kalibrering mot kildebelagt næringsdata (ikke validert ennå), energitetthet/flere variabler.
- [x] Utvid `EvidenceValueUnit` med `g_sugar`/`g_saturated_fat` (+ koordinert `evidence_items`
      DB-CHECK-migrasjon) og ta dem inn som negative variabler – gjort i `health@0.2.0`.
- [x] Oppskriftsaggregering for `health` (`health-recipe@0.2.1`, massevektet snitt av `health@0.2.0`,
      basis per_100g; delvis-dekning + dekningsbasert confidence; forklarende per-porsjon-
      massekontekst). Gjenstår: øvrige dimensjoner og kalibrering.
- [x] Faktabaserte per-porsjon-næringsmengder (`estimateRecipeNutrientsPerServing`, ADR 0021
      strategi C): konkrete gram per porsjon for fiber/protein/salt/sukker/mettet fett, med
      massedekning + delsum-merking. Ingen Score, ingen normalisering.
- [ ] Egen `per_serving`-helseskår (normalisert): semantikk avklart og bevisst utsatt i ADR 0021
      (krever terskler/valideringsgrunnlag; egen formelversjon + `dataVersion` med masse/servings +
      lav confidence ved manglende dekning når den lages).
- [x] Faktabasert per-porsjon-kostnad for `price` (`estimateRecipePricePerServing`, NOK, masse-vektet).
      Gjenstår: evt. normaliserte prisskårer når metodikk/terskler finnes. (`availability` er
      fjernet – se ADR 0089.)
- [x] Confidence fra dekning/kvalitet på bevis – innført i `health@0.1.0` (dekning × snitt av
      `EvidenceItem.confidence`); mønsteret skal gjenbrukes i øvrige formler.

### Agentpipeline (ADR 0052)
- [x] **ADR 0051 vedtatt** (repo-eier 2026-06-12): crawling kun fra domener med `approved` +
      `allowedUse: full` + `recipe`-dimensjon. CLAUDE.md presisert; policy-dokument
      `docs/source-policy/recipe-crawling-policy.md` opprettet.
- [~] Domeneutvidelser: GJORT i domenet (`RecipeCandidate` + statusmaskin, `RejectedCandidate`,
      `MIN_ETHICS_SCORE`, `form`/`condition`/`isGarnish` på `RecipeIngredient`). Gjenstår:
      Supabase-migrasjoner (`recipe_candidates`, `rejected_candidates`, nye
      `recipe_ingredients`-kolonner) + repositoryer.
- [x] Stilguide for standardisering (`RECIPE_STYLE_RULES` + docs) + prompt-splitt: ny
      `recipe-extraction@0.1.0` (kildespråk, kun felter, ingen prosa) separat fra
      `recipe-standardization@0.3.0`; `ExtractedRecipe`-skjema + `extractRecipe`-workflow.
- [x] `recipe-dedup@0.1.0`-prompt (semantisk «samme rett?», lav terskel) + `dedupRecipe`-workflow
      med referanse-lås + deterministiske fingeravtrykk-nøkler (`normalizeSourceUrlKey`/
      `normalizeTitleKey`). Selve forfilter-oppslaget (mot korpus/arkiv) kommer i orkestratoren.
- [x] Fagagent-instanser (ernæring/miljø/dyrevelferd): `evidence-gathering@0.3.0` med
      fagrolle-veiledning per dimensjon + `GatheredEvidence`-skjema + `gatherEvidence`-workflow
      med dimensjons-/subjekt-/kildelåser; `assessEvidenceSourceApproval` håndhever fortsatt
      kildegodkjenningen deterministisk før publisering.
- [x] Utstyrsregler R1–R9 inn i `guided-step-generation@0.2.0` (eksplisitt regelsett +
      beholder-gruppering etter tilsetningstrinn).
- [x] Orkestrator: import- OG vurderingshalvdelen er kjørbar fra én kommando. `pnpm pipeline run`
      (ADR 0086, `orchestrateCli.ts`) crawler (valgfritt) → `start`-er innboksen → avanserer hver
      kandidat: deterministiske steg (acquire-gaps, bevis, skåring) kjøres direkte, KI-steg via en
      injisert `respond`-funksjon (uten den: stopp + handoff-rapport til Routine; med den, f.eks.
      Anthropic-adapteren: helt til published/needs_review). `runImportPipeline` (in-memory) består.
      Gjenstår: koble `respond` til den sovende leverandør-adapteren (API-nøkkel), Routine-trigger,
      og at orkestratoren også kjører `apply-recipe-reviews` + `sync:recipes`.
- [x] **Crawler/henter (ADR 0086):** deterministisk `@etisk-mat/recipe-crawler` (robots.txt-parser,
      identifiserende User-Agent, rate limit/crawl-delay, snapshot via rå wikitekst, seen-sjekk mot
      `normalizeSourceUrlKey`). Tynt MediaWiki-API-lag (injiserbar fetch). Første godkjente
      crawlekilde: **Wikibooks Cookbook** (`src-wikibooks-cookbook`, CC BY-SA 3.0, repo-eier-godkjent
      2026-06-15) med kuratert frøliste på 5 enkle oppskrifter. CLI: `pnpm pipeline crawl
      [--limit N] [--dry-run]`. Testet med injisert nett (ingen live crawling i CI). GJENSTÅR
      (MANUELT/repo-eier): legg `en.wikibooks.org` i egress-allowlisten – uten det svarer hentingen
      403 og crawleren feiler forklarende. Per-domene må fortsatt godkjennes enkeltvis før crawling.
- [ ] **Oppfølging fra Fase A-kjøringen (2026-07-01, #440 – se `docs/reports/fase-a-oppskrifts-pipeline-2026-07-01.md`):**
  - [ ] **acquire-gaps navne-matcher bommer på norske variantnavn:** «koriander malt» traff ikke
        «Korianderfrø», «kajennepepper» ikke «Pepper, cayenne, rød», «laurbærblad» ikke «Laurbærblad,
        tørket» – selv om alle finnes i Matvaretabellen. Oppskrifter holdes da unødig tilbake. Styrk
        matcheren (ordrekkefølge-uavhengig token-match, «malt/tørket»-synonymer, bedre æ/ø/å-folding),
        eller la den foreslå kandidat-food-id-er til review i stedet for å gi opp.
  - [ ] **`servings` påkrevd selv når kilden mangler det:** `Recipe.servings` er påkrevd, så
        standardiserings-agenten må anslå et tall (Falafel-kilden oppga ingen). Vurder valgfritt felt,
        eller dokumentér at et anslag er tillatt for `servings` spesifikt.
  - [ ] **Kanoniserings-prompten blir «stale» rett etter acquire-gaps:** prompten skrives ved import
        (før acquire utvider korpuset); ferskhetssjekken regenererer den ved submit, men det koster en
        ekstra svarrunde. (Re)generer kanoniserings-prompten ETTER acquire-gaps.
  - [ ] **Cayenne kolliderer med «pepper»-sluggen:** `acquire --food-id 06.165` gir slug «pepper» →
        kolliderer med `ing-mvt-pepper`. Egen kildebelagt cayenne krever en slug-strategi som skiller
        den; dekkes i dag av datalånet fra chilipulver (ADR 0130).
  - [x] **Ekstraksjon aksepterer under-spesifiserte «maler» (Fase A-funn #3/#6-mal-klassen):**
        Fried Rice er en teknikk-mal (ingen mengder, stor valgfri seksjon), men godtas fordi den har
        liste + trinn. **Skjerpet (Codex, PR #457):** når ALLE linjer er `unspecifiedQuantity`, blir
        `gaps` tomme selv om retten er `blocked_on_ingredients`, og `fill-in` skrev en TOM
        utfyllingsmal – en blindvei for admin. **Strakstiltak (2026-07-03, ADR 0163):**
        `assessIngredientReadiness` teller substansielle/uspesifiserte linjer, `describeHeldBack`
        forklarer mal-tilfellet ærlig, `fill-in` nekter tom mal. **LØST (2026-07-03, ADR 0164):**
        bevissteget ruter den rendyrkede mala `canonicalized → needs_review` med
        `ill_defined_quantity`-blockere (ikke `blocked_on_ingredients`); ny statusmaskin-overgang;
        `set_quantity` utløser requeue (ny masse ⇒ re-skåring); `apply-review-issues` synker
        arbeidskopien så requeue re-skårer den korrigerte retten. Admin løser med `set_quantity`/forkast
        i vurderingsflaten (ADR 0160), og bevis → skåring → review kjører for første gang.

### Plattform
- [x] **Koble til Supabase/Postgres** (env via `.env`, aldri i repo): koblet til og i aktiv bruk – 52
      migrasjoner, Supabase Auth (konto/favoritter/handleliste/admin). Se ADR 0011–0018, 0047, 0105.
- [~] **Frakoblet agent-kjøringslag (`@etisk-mat/agents`, ADR 0030):** `ModelClient`-port + `runAgent`
      som validerer modell-output mot domeneskjema og pakker det i en `ProvenanceRun` (succeeded/
      needs_review/failed). Frakoblet stub + fulle tester. **Leverandør valgt og adapter bygget
      (ADR 0050):** Anthropic, `claude-opus-4-8`, `createAnthropicModelClient` i `apps/worker`.
      Gjenstår (krever repo-eier): legg `ANTHROPIC_API_KEY` i `.env`/GitHub-secret og kjør
      røyktesten; deretter confidence-rubrikk + retry/kritikk som ADR.
- [~] **`standardize-recipe`- og `build-ingredient`-workflowene (frakoblet, ADR 0030):** `apps/worker`
      har nå ekte, komponerbare `standardizeRecipe(input, client)` og `buildIngredient(input, client)` som
      bygger prompten (`@etisk-mat/prompts`), kjører den gjennom `runAgent` og validerer mot
      `Recipe`/`Ingredient` → `ProvenanceRun`. Tar en injisert `ModelClient` (stub i test), gjør ingen
      nettverkskall, lagrer ingenting.
- [~] **Kanoniserings-agent (frakoblet, ADR 0030):** `IngredientCanonicalization`-skjema (domene) med
      avgjørelse `match_existing`/`create_new`/`needs_review`, alias-/kategoriforslag og en terskel
      (`MIN_MERGE_CONFIDENCE`) som håndhever «ingen aggressiv merge». Prompt
      (`ingredient-canonicalization@0.1.0`) + `canonicalizeIngredient(input, client)`-workflow på samme
      frakoblede mønster.
- [~] **Skeptiker-agent (frakoblet, ADR 0030):** `SkepticReview`-skjema (domene) med status
      `pass`/`pass_with_warnings`/`fail`, kategoriserte funn, påkrevde handlinger og publiseringsblokkere
      – håndhever at røde flagg gir `fail` og at `pass` er fri for kritiske funn. Prompt
      (`skeptic-review@0.1.0`) + `runSkepticReview(input, client)`-workflow (run-type `evidence_review`,
      steg `critique`).
- [~] **Kildesøk-agent (frakoblet, ADR 0030):** `SourceCandidate`/`SourceSearchResult`-skjema (domene) +
      en DETERMINISTISK `enforceSourceAllowlist(candidates, allowlist)` som kun slipper gjennom kandidater
      fra godkjente domener (subdomener støttet) og tillatte dimensjoner – agenten kan ikke utvide
      allowlisten («ingen fri crawling»). Prompt (`source-search@0.1.0`) + `searchSources(input, client)`-
      workflow (run-type `source_import`, steg `source_review`) som kjører agenten og håndhever allowlisten.
- [~] **Forklarings-agent (frakoblet, ADR 0031):** `Explanation`-skjema (domene: `shortText` i klart
      språk + `technicalText` + `caveats[]`), ny run-type `explanation_generation` (additiv migrasjon av
      `provenance_runs.run_type`-CHECK, verifisert i `verify.sql`), prompt (`explanation-generation@0.1.0`,
      forbyr nye vurderinger) og `generateExplanation(input, client)`-workflow. Produserer de to
      forklaringene publiserings-gaten krever.
- [~] **Monitor-agent (frakoblet, ADR 0030):** `MonitorReview`-skjema (domene: shouldReview,
      triggerReason, newFindings[], likelyScoreImpact, diffSummary, recommendedNextStep, confidence;
      konsistensregler + subjekt-binding), prompt (`monitor-review@0.1.0`, forbyr direkte
      skåroppdatering og egen kildehenting) og `runMonitorReview(input, client)`-workflow (run-type
      `evidence_review`, steg `source_review`). Produserer kun review-kandidater med diff. Gjenstår:
      fagagentene/skåring (blokkert på skåringsmetodikk-beslutninger), ekte leverandør-adapter,
      Inngest-trigger.
- [~] **Publiserings-gate (deterministisk):** `evaluatePublication(input)` + `PublicationDecision`-skjema
      (domene) – en DETERMINISTISK guardrail (ikke KI) som avgjør publish/hold ut fra de ikke-forhandlelige
      kravene: kilde (provenance), ikke eksempeldata, confidence over `MIN_PUBLISH_CONFIDENCE`, ingen åpne
      røde flagg fra skeptikeren, og at kort+teknisk forklaring finnes. Samler alle blokkere. Gjenstår:
      forklaringsgenerering (eget LLM-steg), kildesøk-/monitor-agentene, `score`-workflowen (blokkert på
      skåringsmetodikk-beslutninger), ekte leverandør-adapter, Inngest-trigger.
- [ ] Sett opp Inngest-trigger i `apps/worker` (kobler arrangementer til `standardizeRecipe` m.fl.).
- [x] Legg til `.env.example` når miljøvariabler trengs (finnes i repo-rota).
- [~] Deploy-oppsett (Vercel): Vercel-prosjektet `etisk-mat-web` (root `apps/web`) er koblet til og
      bygger **preview-deployments** på PR-er automatisk (bekreftet 2026-07-01). **Kodesiden er nå
      produksjonsklargjort (2026-07-02):** SEO/domene-håndtering (`metadataBase`, `robots.txt`,
      `sitemap.xml`) løses automatisk fra Vercels egne miljøvariabler; full audit av miljøoppslag,
      secret-lekkasje og feilhåndtering funnet ren; `next build` verifisert grønn. Gjenstår (MANUELT, kun
      repo-eier har Vercel-dashbord-tilgang): domenevalg, sette miljøvariabler/secrets for produksjons-
      Supabase, trigge og verifisere selve deployen – full steg-for-steg-guide i
      [`docs/runbooks/produksjons-deploy.md`](docs/runbooks/produksjons-deploy.md).

### Verktøy/CI
- [x] ~~Vurder `eslint-config-next`~~ – dekket: `@next/eslint-plugin-next` (både `recommended` og
      `core-web-vitals`) er koblet inn i flat config (`eslint.config.mjs`). Den gamle
      `eslint-config-next`-pakken er ikke nødvendig med flat config.
- [x] **Prettier for formatering:** `prettier@3` + `.prettierrc.json` (printWidth 100, matcher
      eksisterende håndformatering) + `.prettierignore` (genererte/snapshot-JSON og markdown holdes
      utenfor). `eslint-config-prettier` slår av kolliderende ESLint-regler. Skript `pnpm format`/
      `pnpm format:check`. Hele kildebasen reformatert i én omgang (kun kode/konfig; docs/ADR/TODO og
      datasnapshots urørt).
- [x] **Færre Actions-minutter i CI (2026-12-11):** lint, typecheck og test kjører i én jobb
      («Lint, typecheck og test») med tre navngitte steg og én `pnpm install`, i stedet for tre
      parallelle jobber. `Migrations` og `Supabase-import (Postgres)` er uendret. Ingen påkrevde
      statuskontroller på `main` (ingen branch protection eller rulesets), så navnebyttet blokkerer
      ingen merges. Måling før og etter står i PR-en.
- [x] **Risikobasert testing og PR-kontroll (2026-12-12, ADR 20261212-d125):** CI velger kontroller
      ut fra hele PR-ens endringer og pakkegrafen (`scripts/kontrollomfang/`, sammendrag i hver
      kjøring); full regresjonstest på `main` hver natt i stedet for etter hver merge; migrasjoner og
      Postgres-tester i én databasejobb; CI bygger web-appen når den berøres; Vercel hopper over bygg
      uten driftseffekt; DEV-migreringen gjenbruker grønn full kontroll av samme kodeversjon;
      `pnpm kontroll` kjører samme utvalg lokalt. Instruksene (CLAUDE.md, Dev, Kunnskap, runbooks)
      sier at kontrolløren ikke gjentar CI-tester og at fast ventetid på review er erstattet av
      faktisk reviewstatus.
- [x] **App-prinsipper f706b2c innført (2026-12-13, ADR 20261213-ywct):** `AGENTS.md` er den ene
      felles instruksfila (`CLAUDE.md` importerer den), med nye kvalitetsregler for ærlig datastatus,
      presisjon, uavhengig fasit, felles regler på tvers av grensesnitt, agentfullmakter, beskyttelse
      mot overskriving, versjonsoverganger og resultatløse forsøk. UI-regler i
      `.claude/rules/brukerflate.md`. Rettet: «Ny oppskrift» husker teksten som utkast, editoren
      advarer om ulagrede endringer, miljøtall med to gjeldende siffer, kildeinnhold er data (ikke
      instrukser) i alle prompter og i MCP.
- [ ] Hindre at redigering overskriver en nyere versjon av oppskriften ([#601](https://github.com/peohol/etisk-mat/issues/601), høy).
- [ ] Uavhengig fasit for beregninger på hele oppskrifter ([#603](https://github.com/peohol/etisk-mat/issues/603), høy), med fasitverdier fra Kunnskap ([#602](https://github.com/peohol/etisk-mat/issues/602)).
- [x] Fasitverdier for de tre publiserte oppskriftene (Tzatziki, Gresk salat, Speilegg) i
      [`docs/scoring/fasit/`](docs/scoring/fasit/README.md) ([#602](https://github.com/peohol/etisk-mat/issues/602)):
      mengde → gram, næring, klima og pris per linje og per porsjon, med kilde og utregning, og
      maskinlesbart i `fasit-verdier.json`. Næring og masse stemmer med appen. Avvik:
  - [ ] Klima merkes «minstemål» selv når bare «ikke aktuelt»-linjer mangler ([#620](https://github.com/peohol/etisk-mat/issues/620), middels).
  - [ ] Pris vises som beløp når det meste av retten mangler pris ([#621](https://github.com/peohol/etisk-mat/issues/621), middels).
  - [ ] Bruk AGRIBALYSE-radene for balsamico og vineddik ([#622](https://github.com/peohol/etisk-mat/issues/622), lav).
  - [ ] Fyll manglende og lite representative priser i de publiserte oppskriftene ([#623](https://github.com/peohol/etisk-mat/issues/623), Kunnskap, middels).
- [x] Sortering og sammenligning innen usikkerheten ([#604](https://github.com/peohol/etisk-mat/issues/604)): oppskriftslista sorterer på de viste, avrundede verdiene (pris etter `format-price.ts`, skår som helt tall, snitt med én desimal), sikre før foreløpige og manglende, likt viste etter tittel. «Skår per krone» beholdt med forbehold og grov avrunding (to gjeldende siffer).
- [ ] Kort ned TODO.md til en sann oversikt ([#605](https://github.com/peohol/etisk-mat/issues/605), lav).
- [ ] Følg opp risikobasert CI etter en uke: sjekk at nattlig full kjøring ikke har funnet feil som
      PR-utvalget slapp gjennom, og at Vercel-hoppene ikke har holdt tilbake en nødvendig utrulling.
- [ ] Vurder Turborepo/Nx hvis antall oppgaver/pakker vokser.
- [ ] Vurder byggesteg for pakker hvis rene Node-konsumenter trenger kompilat.

- [x] **Handlingsorientert admin-forside (ADR 0072):** `/admin` er nå et dashbord med «Trenger
      oppmerksomhet» (ingrediens-review, needs_review-oppskrifter, innboks, **åpne review-problemer** –
      med antall + CTA), «Oversikt» (telletall) og «Verktøy» (forklart i klartekst). `loadAdminDashboard`
      + ren/testet `countCandidateStatuses`. Åpne review-problemer (ADR 0102) telles på tvers av
      oppskriftene (`loadAllReviewIssues` × `pendingReviewIssues` mot Supabase-resolusjonene), så
      detektorene (uklar mengde, ubrukt utstyr/ingrediens, feilplassert steg …) er synlige fra forsiden.
      Pipeline-lista viser nå et «N åpne problemer – se og løs →»-anker per IKKE-forkastede kandidat med
      åpne problemer (også `published` som beholdt warning-issues), og forsidetallet teller alle slike
      kandidater – så tallet har alltid en vei videre til detaljsiden der de løses (lukker blindveien
      Codex fant i #275). GJENSTÅR: egen handlingsflate for `needs_review`-oppskrifter
      (overstyr/forkast/rediger) + redigering av ferdige oppskrifter.
- [x] Prispilot (2026-12-09): 9 av 14 pris- og næringshull godkjent av kontrollen. Rettet: tom vare-URL fra REMA ga ugyldig bevis (intern feil), pris velger nå butikken i midten i stedet for laveste (ADR 0179, tillegg), og en tydelig feilmelding for ugyldige strekkoder (PLU-koder).
- [x] Robust prisutregning etter piloten (ADR 0179, tillegg 2): varer i lake prises etter avrent vekt eller avvises med grunn, bunt/potte/pakke regnes aldri som 1 stk, volumvarer får tetthet fra Matvaretabellen/FAO (kjernemelk), spennvarer som faller ut nevnes i svaret, `get_ingredient` viser gjeldende pris og `search` finner ingredienser på strekkode. Migrasjon `20261209500000` må kjøres mot DEV.
- [ ] Vaniljeekstrakt (og andre volumvarer uten godkjent tetthetskilde): faglig beslutning om proxy-tetthet (Kunnskap), ellers forblir prisen et ærlig hull.
- [ ] Prispilot, gjenstår: varer med lake eller annen vektbasis (oliven), «bunt» regnet som 1 stk (neper), volumvarer uten tetthet (kjernemelk, vaniljeekstrakt), spennvarer som forsvinner uten beskjed, pris i `get_ingredient`, strekkodesøk i `search`, og at kontrolløren kan sette en underkjent fylling som blokkert i stedet for å legge den i kø på nytt.
