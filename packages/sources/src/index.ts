import { SourceRecord } from "@etisk-mat/domain";

// VIKTIG: Dette er fixture-/dev-data for en admin/kildevurderingsflyt.
// - Reelle approved-kilder etter menneskelig review (åpne/NLOD/CC der ikke annet er nevnt,
//   dimensjons-avgrenset): Etisk Mat egne oppskrifter + Wikibooks Cookbook (`recipe`); Matvaretabellen
//   + Fineli + USDA FoodData Central (`nutrition`, USDA også `density`, bare når de andre mangler tallet); Poore & Nemecek 2018 + AGRIBALYSE + DeDuCE + Helsedirektoratet/
//   Miljødirektoratet (klima/miljø-kostråd) (`environment`); Veterinærinstituttets Fiskehelserapport +
//   Animalia + Mattilsynet (åpne data/dyrevelferd) (`animal_welfare`); NNR 2023 + Helsedirektoratet
//   (kostråd/referanseverdier) + GBD/IHME (`scoring_methodology`); SSB + Kassalapp (`price`); FAO/INFOODS
//   Density Database (`density`, tetthet/vekt-volum-omregning); Mattilsynet, EFSA, Matvett, NDSU, PNW og Clemson
//   (`shelf_life`, hver for seg avgrenset). Se APPROVED_REAL_SOURCE_IDS.
// - IKKE-KOMMERSIELLE lisenser, men godkjent `full` fordi repo-eier behandler prosjektet som
//   ikke-kommersielt (beslutning 2026-06-15): Kassalapp (`price`, gratis-tilgang tiltenkt hobby/
//   ikke-kommersiell bruk) og GBD/IHME (`scoring_methodology`, IHME non-commercial agreement). Begge
//   MÅ revurderes (betalt/oppgradert tilgang + ny lisensvurdering) før en eventuell kommersialisering;
//   begge krever attribusjon.
// - PhyFoodComp er fortsatt `restricted` (CC BY-NC-SA): kun metode-/valideringsreferanse, aldri
//   innebygd data.
// - Øvrige reelle kilder er `candidate` (BarentsWatch, Open Food Facts, Mattilsynet-pesticid m.fl. –
//   lisens/endepunkt må bekreftes). Ingen live henting i v1.
// - Ingen live import, crawling eller eksterne API-kall skjer i denne filen. Den kontrollerte
//   test-snapshoten fra Matvaretabellen ligger i packages/matvaretabellen/, ikke her.
// - "TEST ONLY"-kildene er IKKE reelle kilder; de finnes kun for å teste gaten.
// Rike vurderingsfelter (review-dato, caveats, confidence, lisensnotater) ligger i admin-laget
// (`SourceAssessment`), ikke i domenet – se docs/source-policy/source-approval-policy.md.

/** Repo-eierens egne oppskrifter. Eieren har skrevet teksten, og kan rette den med et svar (#978). */
export const OWN_RECIPES_SOURCE_ID = "src-etisk-mat-egne-oppskrifter";

const TS = "2026-06-08T00:00:00.000Z";

const rawSourceRecords = [
  {
    id: OWN_RECIPES_SOURCE_ID,
    title: "Etisk Mat – egne oppskrifter",
    sourceType: "manual_entry",
    publisher: "Etisk Mat (repo-eier)",
    url: "https://www.etiskmat.no/egne-oppskrifter",
    license: "Eget originalinnhold – full opphavsrett og publiseringsrett.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["recipe"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Repo-eiers egne originaloppskrifter, registrert manuelt i pipeline-innboksen. Menneskelig godkjent av repo-eier 2026-06-12 KUN for recipe (ADR 0051-gaten: approved + full + recipe). Se docs/source-policy/reviews/etisk-mat-egne-oppskrifter.md.",
    createdAt: "2026-06-12T00:00:00.000Z",
    updatedAt: "2026-06-12T00:00:00.000Z",
  },
  {
    id: "src-admin-manual-entry",
    title: "Etisk Mat – admin-innsendt oppskrift",
    sourceType: "manual_entry",
    publisher: "Etisk Mat (repo-eier)",
    url: "https://www.etiskmat.no/admin",
    license:
      "Eget originalinnhold / manuell admin-registrering – full opphavs- og publiseringsrett.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["recipe"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Oppskrifter admin limer inn/skriver i admin-flaten (recipe_submissions, ADR 0110) og som intaket overleverer til fil-pipelinen (ADR 0116). Manuell registrering, samme ADR 0051-gate som egne oppskrifter (approved + full + recipe + manual). Synket sourceUrl ligger på etiskmat.no/admin/innsendinger/<id> – samme domene som denne oppføringen.",
    createdAt: "2026-06-27T00:00:00.000Z",
    updatedAt: "2026-06-27T00:00:00.000Z",
  },
  {
    id: "src-wikibooks-cookbook",
    title: "Wikibooks Cookbook",
    sourceType: "other",
    publisher: "Wikimedia Foundation / Wikibooks-bidragsytere",
    url: "https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents",
    license:
      "CC BY-SA 3.0 (Wikibooks-innhold er dobbeltlisensiert CC BY-SA 3.0 + GFDL). Fri bruk, også kommersielt, MED kildeangivelse og share-alike. Vi gjengir kun strukturerte FAKTA (ingredienslinjer, trinn, tider, porsjoner – aldri prosa/bilder) og omskriver dem til plattformens stilguide; opprinnelig kilde oppgis. Godkjent for recipe-crawling av repo-eier 2026-06-15 (ADR 0086).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["recipe"],
    // `api`: crawleren henter sidens wikitekst via leser-stien `/wiki/<tittel>?action=raw` (ADR
    // 0087 – action-API-et `/w/api.php` er robots-nektet; `action=raw` er fortsatt en programmatisk
    // MediaWiki-henting), robots-vennlig og med identifiserende User-Agent. `manual`:
    // fil-innboks-håndtrykket regnes som manuell registrering av import-gaten (ADR 0053/0055), så
    // begge kreves for at recipe-import-gaten skal slippe gjennom.
    retrievalMethodsAllowed: ["api", "manual"],
    updateCadence: "continuous",
    notes:
      "Åpent, fellesskapsdrevet kokebok-prosjekt (en.wikibooks.org/wiki/Cookbook:). Første godkjente OPPSKRIFTS-crawlekilde (ADR 0051/0086). Crawleren (@etisk-mat/recipe-crawler) henter et KURATERT, lite utvalg via leser-stien /wiki/<tittel>?action=raw (ADR 0087 – action-API-et /w/ er robots-nektet) – ingen systematisk tømming – respekterer robots.txt og rate limits, og snapshotter rå wikitekst med hash. CC BY-SA krever attribusjon + share-alike: publiserte oppskrifter oppgir «Kilde/inspirert av Wikibooks Cookbook». Se docs/source-policy/reviews/wikibooks-cookbook.md.",
    createdAt: "2026-06-15T00:00:00.000Z",
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-matvaretabellen",
    title: "Matvaretabellen",
    sourceType: "database",
    publisher: "Mattilsynet, Helsedirektoratet og Universitetet i Oslo",
    url: "https://www.matvaretabellen.no/api/",
    license: "Bruk tillatt med kildeangivelse (matvaretabellen.no/api); mellomlagring tillatt.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition", "density"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    notes:
      "Norsk matvare- og næringsdatabase med API (foods-endepunkt); krever kildeangivelse; årlige oppdateringer. Godkjent for nutrition (næringstall) og density (tetthet utledet av «1 dl = X g»-porsjonen, mapFood.ts; 1 dl = 100 ml ⇒ g/ml = X/100). Matvaretabellen er PRIMÆR tetthetskilde for norske varer; FAO/INFOODS er fallback (ADR 0082/0083). Godkjent for density av repo-eier 2026-06-15.",
    createdAt: TS,
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-helsedir-kostrad",
    title: "Helsedirektoratet – kostråd, næringsstoffer og referanseverdier",
    sourceType: "official_guideline",
    publisher: "Helsedirektoratet",
    url: "https://api.helsedirektoratet.no/innhold",
    license:
      "NLOD (Norsk lisens for offentlige data) – fri bruk, også kommersielt, med kildeangivelse. Krav: oppgi Helsedirektoratet som kilde og merk tydelig, ikke fremstå som/på vegne av Helsedirektoratet, ikke endre det faglige innholdet, hold deg innenfor loven. Godkjent av repo-eier 2026-06-14.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["scoring_methodology"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    notes:
      "Nasjonale faglige råd «Kostråd og næringsstoffer» + rapporten «Referanseverdier for energi og næringsstoffer», via Innholdstjeneste-API-et. Normativt/metodisk grunnlag for helseskår (ikke rå ingrediensdata – det er Matvaretabellens rolle). NLOD krever kildeangivelse. MERK: API-et krever en abonnementsnøkkel (Azure APIM) fra utvikler.helsedirektoratet.no (HELSEDIR_SUBSCRIPTION_KEY); klient klar i @etisk-mat/public-data (ADR 0077), ingen data hentet før nøkkel finnes. Brukes også til porsjonen av salat som tilbehør (100 g), etter repo-eiers valg 2026-12-29 (#957).",
    createdAt: TS,
    updatedAt: "2026-12-29T00:00:00.000Z",
  },
  {
    id: "src-helsedir-referanseverdier",
    title: "Referanseverdier for energi og næringsstoffer",
    sourceType: "official_guideline",
    publisher: "Helsedirektoratet (2023)",
    url: "https://www.helsedirektoratet.no/faglige-rad/kostradene-og-naeringsstoffer",
    license:
      "NLOD (Norsk lisens for offentlige data) – fri bruk, også kommersielt, med kildeangivelse. Krav: oppgi Helsedirektoratet som kilde, ikke fremstå som/på vegne av Helsedirektoratet, ikke endre det faglige innholdet. Numeriske referanseverdier er faktaopplysninger og gjengis med kildehenvisning. Godkjent av repo-eier 2026-06-25.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Helsedirektoratets «Referanseverdier for energi og næringsstoffer» (bygger på Nordic Nutrition Recommendations 2023). Brukes som referanse for «% av anbefalt daglig inntak» ved siden av de absolutte næringstallene (ADR 0102) – IKKE som rå ingrediens-næringsdata (det er Matvaretabellens rolle). Verdiene er manuelt transkribert (referanseintervallene ligger ikke i Matvaretabellens API) med moderat sikkerhet; se packages/scoring/src/referenceIntake.ts og docs/scoring/reference-intake-1.1.0.md. NLOD krever kildeangivelse der prosentene vises.",
    createdAt: "2026-06-25T00:00:00.000Z",
    updatedAt: "2026-06-25T00:00:00.000Z",
  },
  {
    id: "src-nnr-2023",
    title: "Nordic Nutrition Recommendations 2023 – bakgrunnsartikler",
    sourceType: "scientific_publication",
    publisher: "Food & Nutrition Research / Nordisk ministerråd",
    url: "https://pub.norden.org/nord2023-003/background-papers.html",
    license:
      "Bakgrunnsartiklene er åpne under CC BY 4.0 – kommersielt trygt med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["scoring_methodology"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "CC BY 4.0-bakgrunnsartikler (scoping reviews for kjøtt/fisk/meieri/egg/UPF m.m.) – metodisk/normativt grunnlag for matgruppe-helse. Ikke en database; tabeller hentes manuelt.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-klima-kostrad",
    title: "Helsedirektoratet/Miljødirektoratet – Gode valg for klima og miljø innen kostrådene",
    sourceType: "official_guideline",
    publisher: "Helsedirektoratet og Miljødirektoratet",
    url: "https://www.helsedirektoratet.no/faglige-rad/kostradene-og-naeringsstoffer",
    license:
      "Offentlig norsk myndighetsveiledning (Helsedirektoratet/Miljødirektoratet), NLOD – fri bruk, også kommersielt, med kildeangivelse (oppgi Helsedirektoratet/Miljødirektoratet, ikke fremstå som/på vegne av dem, ikke endre det faglige innholdet). Godkjent av repo-eier 2026-06-15.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Norsk klima-/miljøveiledning innen kostrådene («Gode valg for klima og miljø»). Normativt/kvalitativt grunnlag for miljø-dimensjonen (matgruppe-/valgnivå), ikke en LCA-tabell per ingrediens – kvantitative miljøtall kommer fra P&N/AGRIBALYSE/DeDuCE. NLOD krever kildeangivelse. Tekst/anbefalinger transkriberes manuelt med sitering; ingen API/crawling. Godkjent for environment av repo-eier 2026-06-15.",
    createdAt: TS,
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-agribalyse",
    title: "AGRIBALYSE",
    sourceType: "database",
    publisher: "ADEME (Frankrike)",
    url: "https://doc.agribalyse.fr/documentation-en/agribalyse-data/data-access",
    license:
      "Etalab Open License 2.0 – kommersielt trygt med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["api", "manual"],
    updateCadence: "periodic",
    notes:
      "Åpen EU-LCA-database (16 indikatorer, inkl. eutrofiering/forsuring/vannknapphet). Fransk/EU-kontekst – norsk overførbarhet må vurderes per vare.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-ssb",
    title: "Statistisk sentralbyrå (SSB)",
    sourceType: "database",
    publisher: "Statistisk sentralbyrå",
    url: "https://data.ssb.no/api/",
    license:
      "NLOD/CC BY 4.0 – fri bruk, også kommersielt, med kildeangivelse (oppgi SSB som kilde). Godkjent av repo-eier 2026-06-14.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["price"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "continuous",
    notes:
      "Åpent statistikk-API (PxWebApi på data.ssb.no), CC BY 4.0; brukes til å justere gamle butikkpriser for prisutviklingen i nærmeste varegruppe. Gir prisutvikling, ikke butikkpriser per ingrediens. Committet, hashet snapshot av konsumprisindeksen per måned og matvaregruppe (tabell 14700) i @etisk-mat/public-data. Attribusjon (SSB) kreves der en justert pris vises.",
    createdAt: TS,
    updatedAt: "2026-06-14T00:00:00.000Z",
  },
  {
    id: "src-kassalapp",
    title: "Kassalapp",
    sourceType: "database",
    publisher: "Kassalapp",
    url: "https://kassal.app/api",
    license:
      "Kassalapp API. Gratis-tilgang er tiltenkt hobby/IKKE-kommersiell bruk, med kildeangivelse (oppgi Kassalapp). Kommersiell bruk krever betalt tilgang. Godkjent av repo-eier 2026-06-14; hevet til allowedUse=full 2026-06-15 fordi prosjektet behandles som ikke-kommersielt.",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["price"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "continuous",
    notes:
      "Norsk dagligvare-/pris-API (faktiske butikkpriser per produkt). Brukes til kr/porsjon-ESTIMAT (faktatall, ingen prisskår). allowedUse=full for det IKKE-kommersielle prosjektet (gratis-tilgang) – men gratis-tilgangen tillater ikke kommersiell bruk: MÅ oppgraderes til betalt tilgang og allowedUse revurderes før en eventuell kommersiell lansering. Live henting krever API-nøkkel (KASSALAPP_API_TOKEN) + at kassal.app er i egress-allowlisten. Attribusjon (Kassalapp) kreves der pris vises.",
    createdAt: TS,
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  // ---- Nye reelle approved-kilder (menneskelig review 2026-06-10) ----
  {
    id: "src-poore-nemecek-2018",
    title: "Poore & Nemecek (2018) – Reducing food's environmental impacts",
    sourceType: "scientific_publication",
    publisher: "Science (AAAS)",
    url: "https://www.science.org/doi/10.1126/science.aaq0216",
    license:
      "Fagfellevurdert artikkel (Science 360:987–992, 2018; DOI 10.1126/science.aaq0216), åpent tilgjengelig. Numeriske LCA-faktatall brukes med eksplisitt kildehenvisning; faktaopplysninger er ikke opphavsrettsbeskyttet. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Global LCA-sammenstilling (~38 000 gårder, 5 sentrale indikatorer). Krever kildehenvisning til artikkelen. Verdier transkriberes manuelt fra artikkel/datasett – ingen API/crawling.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-veterinaerinstituttet-fiskehelse",
    title: "Veterinærinstituttet – Fiskehelserapporten", // siste utgave: 2025
    sourceType: "scientific_publication",
    publisher: "Veterinærinstituttet",
    url: "https://www.vetinst.no/rapporter-og-publikasjoner/rapporter/2025/fiskehelserapporten-2025",
    license:
      "Institusjonell overvåkingsrapport, åpent publisert. Faktatall (f.eks. dødelighet, velferdshendelser) gjengis med eksplisitt og sporbar kildehenvisning (rapport + årgang). Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Årlig fiskehelse-/velferdsrapport for norsk akvakultur (oppdrettsfisk). Sentral for den strenge fiskemodellen i welfare@1.0.0. Verdier transkriberes manuelt med presis sitering (rapport, årgang, side).",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-animalia-kjottets-tilstand",
    title: "Animalia – Kjøttets tilstand", // siste utgave: 2026
    sourceType: "scientific_publication",
    publisher: "Animalia AS",
    url: "https://www.animalia.no/no/dyr/kjottets-tilstand/",
    license:
      "Bransjens årlige statusrapport, åpent publisert. Faktatall (dyrevelferdsindikatorer, dødelighet/avgang, bedøvingsmetoder) gjengis med eksplisitt og sporbar sitering (rapport + årgang + side/tabell). Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Årlig velferds-/helsestatus for norsk husdyrhold (storfe, gris, fjørfe, egg). Grunnlag for landdyr-velferdsrubrikker i welfare@1.0.0. Verdier transkriberes manuelt med presis sitering.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-fao-infoods-density",
    title: "FAO/INFOODS Density Database",
    sourceType: "database",
    publisher: "FAO/INFOODS (Charrondiere m.fl.)",
    url: "https://www.fao.org/infoods/infoods/tables-and-databases/faoinfoods-databases/en/",
    sourceVersion: "2.0 (2012)",
    license:
      "© FAO 2012, «All rights reserved» (E-ISBN 978-92-5-107346-9). IKKE en åpen/CC-lisens: ikke-kommersiell bruk tillates gratis på forespørsel, kommersiell reproduksjon kan kreve gebyr/avtale (copyright@fao.org). Numeriske TETTHETSVERDIER (g/ml) er fysiske faktaopplysninger og ikke opphavsrettsbeskyttet – de transkriberes manuelt med eksplisitt kildehenvisning til FAO, på linje med Poore & Nemecek-tallene. Godkjent av repo-eier 2026-06-15.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["density"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Internasjonal sammenstilling av tetthet/spesifikk vekt (g/ml) for matvarer og væsker – grunnlaget for sporbar `ml`→`g`-omregning (densityGramPerMl, ADR 0006/masselaget). Kun de tetthetsverdiene vi trenger transkriberes manuelt med presis sitering (tabell/rad/side); ingen prosa/figurer gjengis utover normal sitering, ingen API/crawling. Krever attribusjon til FAO/INFOODS der avledede masser vises. Se docs/source-policy/reviews/fao-infoods-density.md og ADR 0082.",
    createdAt: "2026-06-15T00:00:00.000Z",
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-angor-2023-falafel",
    title: "Angor 2023 – oljeopptak i frityrstekt falafel",
    sourceType: "scientific_publication",
    publisher: "Frontiers in Sustainable Food Systems (Angor, M.)",
    url: "https://www.frontiersin.org/articles/10.3389/fsufs.2023.1156316/full",
    sourceVersion: "2023, 7:1156316, doi 10.3389/fsufs.2023.1156316",
    license:
      "CC BY 4.0 (åpen tilgang) – bruk tillatt med kildehenvisning. Godkjent av repo-eier 2026-12-10 (beslutningskort om olje til frityr).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["density"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Fagfellevurdert studie av oljeopptak i frityrstekte falafelboller (solsikkeolje, 180 ± 5 °C, 3 min). Kontrollen uten belegg har 23,96 % olje og 40,87 % fukt (tabell 1 «0% C» og tabell 2 «Control»). Brukes bare til å regne ut olje til frityr i falafel-oppskrifter (ADR 0184 pkt. 11, packages/domain/src/fryingOilUptake.ts); tallet transkriberes manuelt med presis sitering. Dimensjonen er `density` fordi tallet er et fysisk masseforhold for mengdeomregning, ikke næring. Se docs/source-policy/reviews/angor-2023-falafel.md.",
    createdAt: "2026-12-10T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
  },
  {
    id: "src-usda-canned-ripe-olives",
    title: "USDA – standard for hermetiske oliven (minste avrente vekt)",
    sourceType: "official_guideline",
    publisher: "U.S. Department of Agriculture, Agricultural Marketing Service",
    url: "https://www.ams.usda.gov/grades-standards/canned-ripe-olives-grades-and-standards",
    sourceVersion:
      "United States Standards for Grades of Canned Ripe Olives, 3. utg., gjeldende fra 1983-09-13 (48 FR 41011)",
    license:
      "Amerikansk offentlig dokument (public domain) – fri bruk med kildehenvisning. Godkjent av repo-eier 2026-12-10 (beslutningskort om avrent andel for oliven).",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["density"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "§ 52.3755 tabell II (minste avrente vekt i boks 300 × 407, small–large: hele 219,7 g, uten stein 170,1 g) og tabell III (vannkapasitet 430,9 g). Brukes bare til å regne ut avrent andel for oliven i lake når varen ikke oppgir avrent vekt (ADR 0191, packages/public-data/src/kassalapp/drainedFraction.ts). Dimensjonen er `density` fordi tallet er et fysisk masseforhold for omregning. Se docs/source-policy/reviews/usda-canned-ripe-olives.md.",
    createdAt: "2026-12-10T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
  },
  {
    id: "src-mattilsynet-holdbarhet",
    title: "Mattilsynet – oppbevaring og holdbarhet",
    sourceType: "official_guideline",
    publisher: "Mattilsynet",
    url: "https://www.mattilsynet.no/mat-og-drikke/forbrukere/rad-for-oppbevaring-av-mat",
    license:
      "Opphavsrett hos Mattilsynet. Kan brukes når kilden oppgis, og ikke der teksten kan misforstås eller villede. Godkjent av repo-eier 2026-12-27.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Råd til forbrukere om oppbevaring, rester, frysing, tining og datomerking. Vis forbeholdene sammen med tallet. Egen kilde, fordi vilkårene er andre enn for src-mattilsynet-opendata. Se docs/source-policy/reviews/holdbarhet-mattilsynet-efsa.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-efsa-apnet-mat",
    title: "EFSA – datomerking og mat etter åpning",
    sourceType: "scientific_publication",
    publisher: "European Food Safety Authority (EFSA)",
    url: "https://doi.org/10.2903/j.efsa.2021.6510",
    sourceVersion: "Guidance on date marking and related food information, part 2 (2021)",
    license:
      "CC BY-ND. Funn skrives med egne ord og med kilde, aldri oversatt eller omarbeidet tekst eller tabell. Godkjent av repo-eier 2026-12-27.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Godkjent bare for mat etter åpning. Brukt til å vurdere hvilke varer åpning gjør mindre trygge. Gir ikke dager per vare. Se docs/source-policy/reviews/holdbarhet-mattilsynet-efsa.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-matvett-brukopp",
    title: "Matvett – Brukopp-leksikon",
    sourceType: "other",
    publisher: "Matvett AS",
    url: "https://www.matvett.no/brukopp-leksikon",
    license:
      "Ingen bruksvilkår funnet på nettstedet. Bare enkeltopplysninger med egne ord og kilde, aldri tekst eller bilder. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Norske råd om å bruke opp mat. Brukt til tomatpuré. De fleste oppslagene gir ikke dager etter åpning. Se docs/source-policy/reviews/holdbarhet-etter-apning.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-ndsu-food-storage-guide",
    title: "NDSU Extension – Food Storage Guide (FN579)",
    sourceType: "official_guideline",
    publisher: "North Dakota State University Extension",
    url: "https://www.ndsu.edu/agriculture/sites/default/files/2025-09/fn579.pdf",
    sourceVersion: "FN579, gjennomgått januar 2023",
    license:
      "Creative Commons: navngivelse, ikke-kommersiell, del på samme vilkår. Bare enkelttall med egne ord og kilde. Må vurderes på nytt før en eventuell kommersialisering. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Veiledende lagringstider fra et amerikansk universitet, basert på råd fra USDA og andre. Brukt til hermetikk og yoghurt. Se docs/source-policy/reviews/holdbarhet-etter-apning.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-pnw-storing-food",
    title: "Pacific Northwest Extension – Storing Food for Safety and Quality (PNW 612)",
    sourceType: "official_guideline",
    publisher: "University of Idaho, Oregon State University og Washington State University",
    url: "https://extension.oregonstate.edu/sites/extd8/files/2023-08/pnw612.pdf",
    sourceVersion: "PNW 612, revidert mars 2023",
    license:
      "Teksten kan gjengis med tittel og kreditering, men ikke for å anbefale et kommersielt produkt. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Veiledende lagringstider for best kvalitet fra tre amerikanske universiteter. Brukt til matfløte, kjernemelk, salat, pak choi og dill. Se docs/source-policy/reviews/holdbarhet-etter-apning.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-clemson-hgic",
    title: "Clemson Extension – Selecting & Storing Fruits & Vegetables",
    sourceType: "official_guideline",
    publisher: "Clemson University Cooperative Extension Service",
    url: "https://hgic.clemson.edu/factsheet/selecting-storing-fruits-vegetables/",
    license:
      "Merket «Copyright © Clemson University», ingen vilkår for gjenbruk funnet. Bare enkelttall med egne ord og kilde. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["shelf_life"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "unknown",
    notes:
      "Veiledende lagringstider for frukt og grønt. Brukt til koriander, persille og sjampinjong. Se docs/source-policy/reviews/holdbarhet-etter-apning.md.",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  },
  {
    id: "src-mattilsynet-opendata",
    title: "Mattilsynet – åpne data og dyrevelferd",
    sourceType: "database",
    publisher: "Mattilsynet",
    url: "https://www.mattilsynet.no/om-mattilsynet/apne-data",
    license:
      "Mattilsynets åpne (gratis) data/API-er + regelverk/tilsyn/veiledning om dyrevelferd. Offentlige norske data, NLOD – fri bruk, også kommersielt, med kildeangivelse (oppgi Mattilsynet). Den eksakte lisensen til det konkrete åpne endepunktet bekreftes ved første kontrollerte henting. Godkjent av repo-eier 2026-06-15. Betalte API-er er ikke omfattet.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Sammenslått kilde (tidligere «Mattilsynet – åpne data/API-er» + «Mattilsynet – Dyrevelferd»): Mattilsynets ÅPNE (gratis) datasett/API-er fra tilsyn, samt regelverk/tilsyn/veiledning om dyrevelferd. Grunnlag for dyrevelferd (landdyr) sammen med Animalia. Aggregerte/offentlige data oversettes til artsspesifikke velferdskriterier (wq_*) før scoring – ikke direkte ingrediensskår. Kun åpne endepunkter; betalte API-er utsettes. Ingen live henting i v1 (egress-allowlist + bekreftelse av endepunktets lisens kreves først). Inntil det konkrete åpne endepunktets lisens er bekreftet ved en kontrollert prøvehenting er KUN manuell transkripsjon av åpent publisert dyrevelferdsregelverk/-veiledning autorisert (retrievalMethodsAllowed: ['manual']); «api» legges til – og API-/open-data-bevis opprettes – først etter den bekreftelsen, slik at ikke-verifiserte API-data ikke kan slippe gjennom publiserbarhetsgaten.",
    createdAt: TS,
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-meld-st-8-dyrevelferd",
    title: "Meld. St. 8 (2024–2025) Dyrevelferd",
    sourceType: "other",
    publisher: "Landbruks- og matdepartementet og Nærings- og fiskeridepartementet",
    url: "https://www.regjeringen.no/contentassets/c7a5163695754c3b948139760dd14b59/no/pdfs/stm202420250008000dddpdfs.pdf",
    license:
      "Offentlig dokument på regjeringen.no. Korte faktaopplysninger gjengis med kildeangivelse og sidetall. Godkjent av repo-eier 2026-12-31 (kort i prosjektet Kunnskap, #1013).",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Hvordan villfanget fisk lever, fanges og avlives (s. 52, 141–143 og 183). Grunnlag for `welfare-rubric-wild-fish`. Verdier leses manuelt. Se docs/source-policy/reviews/villfanget-fisk.md.",
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: "src-havforskningsinstituttet-dyrevelferd",
    title: "Havforskningsinstituttet – innspill om dyrevelferd for fisk",
    sourceType: "other",
    publisher: "Havforskningsinstituttet",
    url: "https://www.regjeringen.no/contentassets/e539497b3bdb410da11a693bbbefb50a/havforskningsinstituttet.pdf",
    license:
      "Offentlig dokument på regjeringen.no. Korte faktaopplysninger gjengis med kildeangivelse og sidetall. Godkjent av repo-eier 2026-12-31 (kort i prosjektet Kunnskap, #1013).",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Hva fangsten gjør med fisken (s. 6). Grunnlag for helse i `welfare-rubric-wild-fish`. Se docs/source-policy/reviews/villfanget-fisk.md.",
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: "src-deduce-deforestation",
    title: "DeDuCE / DeforestationFootprint",
    sourceType: "scientific_publication",
    publisher: "Singh m.fl. (Zenodo)",
    url: "https://zenodo.org/records/18953516",
    license:
      "CC BY 4.0 (Zenodo-pakke 2001–2023) – kommersielt trygt med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "medium",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Avskogings-/karbonfotavtrykk per vare–land–år (soya, storfe, palme, kakao, kaffe) – grunnlag for biodiversitets-/avskogingssignal, ikke per sluttmatvare.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-fineli",
    title: "Fineli Open Data (THL)",
    sourceType: "database",
    publisher: "Finnish Institute for Health and Welfare (THL)",
    url: "https://fineli.fi/fineli/en/avoin-data",
    license: "CC BY 4.0 – kommersielt trygt med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    notes:
      "Finsk åpen næringsdatabase per matvare. Nordisk reserve for næring/ingrediensmatching; finsk kontekst må harmoniseres mot norske matvarer.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-usda-fooddata-central",
    title: "USDA FoodData Central (SR Legacy)",
    sourceType: "database",
    publisher: "U.S. Department of Agriculture, Agricultural Research Service",
    url: "https://fdc.nal.usda.gov/",
    sourceVersion: "SR Legacy, april 2018",
    license:
      "Amerikansk offentlig datasett, public domain (CC0 1.0) – fri bruk; USDA ber om å bli oppgitt som kilde. Godkjent av repo-eier 2026-12-29 (kort i prosjektet Kunnskap, «Ja, fast ved hull», #941) og for vekt 2026-12-31 (kort i prosjektet Dev, «Ja, fra nå av»).",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition", "density"],
    retrievalMethodsAllowed: ["file_import"],
    updateCadence: "static",
    notes:
      "Reserve for næring når Matvaretabellen mangler matvaren. Agenten velger raden (`fdc:<id>`), og en annen agent kontrollerer hvert valg. Også reserve for vekt (per mål og per stykk) når Matvaretabellen og FAO mangler den; koblingene ligger i koden. Spiselig andel og alt annet krever ny godkjenning. Tallene leses fra en lagret kopi i repoet, aldri live. Se docs/source-policy/reviews/usda-fooddata-central.md.",
    createdAt: "2026-12-29T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: "src-barentswatch-fiskehelse",
    title: "BarentsWatch Fiskehelse-API",
    sourceType: "database",
    publisher: "BarentsWatch",
    url: "https://www.barentswatch.no/en/articles/open-data-via-barentswatch/",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "unknown",
    allowedForDimensions: ["animal_welfare"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "continuous",
    notes:
      "Åpne, gratis API-er (krever registrering/token) for lakselus, sykdom, rømming – per lokalitet/tid fra 2012. Sterkest for oppdrettsfisk-velferd. Gjenstår: bekreft eksakt lisens for endepunktet før godkjenning.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-openfoodfacts",
    title: "Open Food Facts",
    sourceType: "database",
    publisher: "Open Food Facts-fellesskapet",
    url: "https://openfoodfacts.github.io/openfoodfacts-server/api/",
    license:
      "ODbL (data). Tillater kommersiell bruk, MEN share-alike på avledet database må håndteres.",
    reliabilityTier: "medium",
    approvalStatus: "candidate",
    allowedUse: "unknown",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "continuous",
    notes:
      "Beste åpne kilde for NOVA/prosessering (produktnivå) og ingrediens-synonymer. ODbL-share-alike er et rødt flagg ved fremtidig redistribusjon av en avledet database – avklar bruksmønster før godkjenning.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-mattilsynet-pesticid",
    title: "Mattilsynet/NIBIO – restovervåking av plantevernmidler",
    sourceType: "official_guideline",
    publisher: "Mattilsynet og NIBIO",
    url: "https://www.mattilsynet.no/mat-og-drikke/uonskede-stoffer-i-mat/rester-av-plantevernmidler-i-mat",
    reliabilityTier: "high",
    approvalStatus: "candidate",
    allowedUse: "unknown",
    allowedForDimensions: ["environment"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "periodic",
    notes:
      "Norske empiriske restnivåer (årsrapporter). Beste norske pesticidsignal, men PDF/ikke eksplisitt open-data-lisens; må kombineres med en toksisitetsmetode (USEtox) for et pesticidsignal.",
    createdAt: TS,
    updatedAt: TS,
  },
  // ---- IKKE-KOMMERSIELLE lisenser ----
  // GBD/IHME er hevet til approved + full for det IKKE-kommersielle prosjektet (beslutning 2026-06-15);
  // PhyFoodComp forblir restricted (kun metode-/valideringsreferanse). Begge MÅ revurderes (egen lisens)
  // før en eventuell kommersialisering.
  {
    id: "src-gbd-ihme",
    title: "GBD 2019 / IHME – Dietary Risk Exposure Estimates (1990–2021)",
    sourceType: "database",
    publisher: "Institute for Health Metrics and Evaluation (IHME)",
    url: "https://ghdx.healthdata.org/gbd-2019",
    sourceVersion: "GBD / Dietary Risk Exposure Estimates 1990–2021",
    license:
      "IHME Free-of-Charge Non-Commercial User Agreement – fri bruk til IKKE-kommersielle formål med kildeangivelse (oppgi IHME/GBD). Godkjent av repo-eier 2026-06-15 med allowedUse=full fordi prosjektet behandles som ikke-kommersielt. MÅ revurderes (egen lisens fra IHME) før en eventuell kommersialisering.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["scoring_methodology"],
    retrievalMethodsAllowed: ["manual"],
    updateCadence: "static",
    notes:
      "Sterkeste maskinlesbare kilde for epidemiologiske utfall og kosteksponering per matgruppe (Dietary Risk Exposure Estimates 1990–2021: eksponerings-/inntaksnivå + relativ risiko per kostholdsrisikofaktor). Grunnlag/validering for helse-skåringsmetodikken (scoring_methodology), ikke per-ingrediens-næringstall. Ikke-kommersiell lisens: allowedUse=full gjelder det ikke-kommersielle prosjektet – revurder før kommersialisering. Verdier hentes manuelt fra GHDx-resultatverktøyet med presis sitering; attribusjon til IHME/GBD kreves.",
    createdAt: TS,
    updatedAt: "2026-06-15T00:00:00.000Z",
  },
  {
    id: "src-phyfoodcomp",
    title: "PhyFoodComp (FAO/INFOODS/IZiNCG)",
    sourceType: "database",
    publisher: "FAO/INFOODS/IZiNCG",
    url: "https://www.fao.org/infoods/infoods/tables-and-databases/faoinfoods-databases/en/",
    license:
      "CC BY-NC-SA 3.0 IGO (ikke-kommersiell). Siden appen kan bli kommersiell: KUN metode-/valideringsreferanse.",
    reliabilityTier: "medium",
    approvalStatus: "restricted",
    allowedUse: "reference_only",
    allowedForDimensions: ["scoring_methodology"],
    updateCadence: "static",
    notes:
      "Beste åpne database for fytat/jern/sink (biotilgjengelighet), men NC-lisens. Brukes til å bygge/validere en biotilgjengelighetsmodell, ikke som innebygde tall.",
    createdAt: TS,
    updatedAt: TS,
  },
  // ---- TEST ONLY-fixtures (IKKE reelle kilder) ----
  {
    id: "src-test-approved",
    title: "TEST ONLY – Approved Source Fixture",
    sourceType: "other",
    license: "TEST-FIXTURE (ikke en reell lisens)",
    reliabilityTier: "unknown",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    updateCadence: "static",
    notes: "Test-fixture for å teste positiv publiserbarhet. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-test-restricted",
    title: "TEST ONLY – Restricted Source Fixture",
    sourceType: "other",
    reliabilityTier: "unknown",
    approvalStatus: "restricted",
    allowedUse: "restricted",
    updateCadence: "unknown",
    notes: "Test-fixture for restricted-status. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: "src-test-rejected",
    title: "TEST ONLY – Rejected Source Fixture",
    sourceType: "other",
    reliabilityTier: "unknown",
    approvalStatus: "rejected",
    allowedUse: "unknown",
    updateCadence: "unknown",
    notes: "Test-fixture for rejected-status. IKKE en reell kilde.",
    createdAt: TS,
    updatedAt: TS,
  },
];

/**
 * Validerte kilderegister-oppføringer (domenemodell). Reelle approved-kilder dekker `recipe`,
 * `nutrition`, `environment`, `animal_welfare`, `scoring_methodology`, `price` og `density` (se
 * APPROVED_REAL_SOURCE_IDS); øvrige reelle kilder er fortsatt `candidate`.
 */
export const sourceRecords: SourceRecord[] = rawSourceRecords.map((raw) => SourceRecord.parse(raw));

/** Reelle, menneskelig godkjente kilder (id-er). Test-only-fixtures er holdt utenfor. */
export const APPROVED_REAL_SOURCE_IDS = [
  OWN_RECIPES_SOURCE_ID,
  "src-admin-manual-entry",
  "src-wikibooks-cookbook",
  "src-matvaretabellen",
  "src-poore-nemecek-2018",
  "src-veterinaerinstituttet-fiskehelse",
  "src-animalia-kjottets-tilstand",
  "src-agribalyse",
  "src-nnr-2023",
  "src-deduce-deforestation",
  "src-fineli",
  "src-usda-fooddata-central",
  "src-helsedir-kostrad",
  "src-helsedir-referanseverdier",
  "src-klima-kostrad",
  "src-ssb",
  "src-kassalapp",
  "src-fao-infoods-density",
  "src-angor-2023-falafel",
  "src-usda-canned-ripe-olives",
  "src-mattilsynet-opendata",
  "src-mattilsynet-holdbarhet",
  "src-efsa-apnet-mat",
  "src-matvett-brukopp",
  "src-ndsu-food-storage-guide",
  "src-pnw-storing-food",
  "src-clemson-hgic",
  "src-meld-st-8-dyrevelferd",
  "src-havforskningsinstituttet-dyrevelferd",
  "src-gbd-ihme",
] as const;

/**
 * Admin/dev-lagets vurderingsmetadata for en kilde. Dette er IKKE en domenemodell – det holder de
 * menneskelige review-feltene (geografi, lisensnotater, caveats, confidence, review-datoer) som
 * `SourceRecord` ikke bærer i v1. Knyttes til en `SourceRecord` via `sourceRecordId`.
 */
export interface SourceAssessment {
  sourceRecordId: string;
  /** Hvor kilden er representativ (Norge/Norden/EU/globalt). */
  geographicRelevance: string;
  /**
   * Konseptuell egnethet per dimensjon (inkl. skiller som ikke finnes i `SourceDimension`, f.eks.
   * "density/conversion", "health_guidance"). For gate-logikk gjelder `SourceRecord.allowedForDimensions`.
   */
  relevantDimensions: string[];
  licenseNotes: string;
  copyrightNotes?: string;
  qualityNotes: string;
  caveats: string[];
  /** Tillit til selve vurderingen, i [0, 1]. */
  confidence: number;
  reviewedBy?: string;
  lastReviewedAt?: string;
  nextReviewDueAt?: string;
  /** Hvorfor kilden ikke er `approved` (for ikke-godkjente kilder). */
  whyNotApproved?: string;
  /** Hva som mangler før eventuell godkjenning. */
  whatIsMissing?: string[];
  /** Fixture-only kilde som aldri skal vises som reell. */
  testOnly?: boolean;
  /** Repo-sti til et fyldigere kildevurderingsdossier, hvis det finnes. */
  reviewDoc?: string;
}

export const sourceAssessments: SourceAssessment[] = [
  {
    sourceRecordId: OWN_RECIPES_SOURCE_ID,
    geographicRelevance: "Norge",
    relevantDimensions: ["recipe"],
    licenseNotes:
      "Repo-eiers eget originalinnhold – full opphavsrett og publiseringsrett. Godkjent av repo-eier 2026-06-12.",
    qualityNotes:
      "Førstehånds originaloppskrifter levert manuelt til pipeline-innboksen; ingen tredjepartskilde.",
    caveats: [
      "Godkjenningen gjelder bare recipe-dimensjonen.",
      "Faktapåstander (næring, miljø, dyrevelferd) skal belegges av fagagentene mot egne godkjente kilder.",
    ],
    confidence: 0.95,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-12T00:00:00.000Z",
    nextReviewDueAt: "2027-06-01",
    reviewDoc: "docs/source-policy/reviews/etisk-mat-egne-oppskrifter.md",
  },
  {
    sourceRecordId: "src-admin-manual-entry",
    geographicRelevance: "Norge",
    relevantDimensions: ["recipe"],
    licenseNotes:
      "Eget originalinnhold / manuell admin-registrering – full opphavs- og publiseringsrett. Samme grunnlag som egne oppskrifter, dedikert kilde for intaket av recipe_submissions (ADR 0116).",
    qualityNotes:
      "Oppskrifter admin limer inn/skriver i admin-flaten og som intaket overleverer til fil-pipelinen; pipelinen tolker og belegger fakta som ellers (ekstraksjon/standardisering/bevis).",
    caveats: [
      "Godkjenningen gjelder bare recipe-dimensjonen.",
      "Faktapåstander (næring, miljø, dyrevelferd) skal belegges av fagagentene mot egne godkjente kilder.",
    ],
    confidence: 0.9,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-27T00:00:00.000Z",
    nextReviewDueAt: "2027-06-01",
    reviewDoc: "docs/source-policy/reviews/etisk-mat-egne-oppskrifter.md",
  },
  {
    sourceRecordId: "src-wikibooks-cookbook",
    geographicRelevance: "Internasjonalt (engelskspråklig; oppskrifter standardiseres til norsk)",
    relevantDimensions: ["recipe"],
    licenseNotes:
      "CC BY-SA 3.0 (+ GFDL). Fri, også kommersiell, bruk med kildeangivelse og share-alike. Vi henter kun strukturerte fakta og omskriver dem; opprinnelig kilde oppgis. Godkjent av repo-eier 2026-06-15.",
    copyrightNotes:
      "Vi gjengir IKKE den verna prosaen/historiene/bildene – kun ingredienslinjer, trinn, tider og porsjoner (faktaopplysninger). Share-alike (BY-SA) håndteres ved tydelig kildeangivelse til Wikibooks Cookbook der oppskriften vises.",
    qualityNotes:
      "Fellesskapsredigert kokebok uten redaksjonell fagfellevurdering – kvaliteten varierer per oppskrift. Egnet for enkle basisoppskrifter; faktapåstander (næring/miljø/velferd) belegges uansett av fagagentene mot egne godkjente kilder, ikke av oppskriftsteksten.",
    caveats: [
      "Godkjenningen gjelder bare recipe-dimensjonen (oppskriftsstruktur), ikke faktatall.",
      "Crawling skjer KUN fra et kuratert, lite utvalg via leser-stien /wiki/<tittel>?action=raw (ADR 0051/0086/0087) – robots.txt + rate limits håndheves i crawler-koden.",
      "CC BY-SA krever attribusjon + share-alike i brukerrettet visning («Kilde/inspirert av Wikibooks Cookbook»).",
      "Engelskspråklig – ingredienser/trinn oversettes og standardiseres til norsk bokmål av pipelinen.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2027-06-01",
    reviewDoc: "docs/source-policy/reviews/wikibooks-cookbook.md",
  },
  {
    sourceRecordId: "src-matvaretabellen",
    geographicRelevance: "Norge",
    relevantDimensions: ["nutrition", "density"],
    licenseNotes:
      "Bruk tillatt med kildeangivelse; mellomlagring tillatt (vurdert ut fra matvaretabellen.no/api). Godkjent av repo-eier 2026-06-08; utvidet til density 2026-06-15.",
    qualityNotes:
      "Offisiell norsk næringsdatabase; høy faglig kvalitet. Tetthet utledes entydig av «1 dl = X g»-porsjonen (mapFood.ts) – samme kilde og lisens som næringstallene.",
    caveats: [
      "API-et er ikke eksplisitt versjonert.",
      "Data oppdateres årlig.",
      "Matvaretabellen skal oppgis som kilde ved bruk.",
      "Snapshot/hentetidspunkt/hash må lagres ved senere import.",
      "Mapping fra Matvaretabellen-matvarer til egne Ingredient-id-er må reviewes.",
      "Næringsdata er inputdata, ikke direkte helseskår.",
      "Tetthet (density) settes KUN ved entydig «dl»-porsjon; ellers brukes FAO/INFOODS-fallback.",
    ],
    confidence: 0.9,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/matvaretabellen.md",
  },
  {
    sourceRecordId: "src-helsedir-kostrad",
    geographicRelevance: "Norge",
    relevantDimensions: ["health_guidance", "scoring_methodology"],
    licenseNotes:
      "NLOD – fri bruk (også kommersiell) med kildeangivelse. Krav: oppgi/merk Helsedirektoratet som kilde, ikke fremstå som/på vegne av Helsedirektoratet, ikke endre det faglige innholdet, hold deg innenfor loven. Godkjent av repo-eier 2026-06-14.",
    qualityNotes:
      "Nasjonale faglige råd + referanseverdier; autoritativt normativt/metodisk grunnlag for helseskår.",
    caveats: [
      "Ikke rå ingrediensdata; brukes ikke som direkte næringskilde (det er Matvaretabellens rolle).",
      "Normativt/metodisk grunnlag for helseskår, ikke per-ingrediens-tall.",
      "NLOD-attribusjon kreves i brukerrettet tekst.",
      "Egress åpnet, men API-et krever en abonnementsnøkkel (Azure APIM) fra utvikler.helsedirektoratet.no (miljøvariabel HELSEDIR_SUBSCRIPTION_KEY) – klient klar (ADR 0077), ingen data hentet før nøkkel finnes.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-14T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/helsedirektoratet.md",
  },
  {
    sourceRecordId: "src-helsedir-referanseverdier",
    geographicRelevance: "Norge/Norden",
    relevantDimensions: ["nutrition", "health_guidance"],
    licenseNotes:
      "NLOD – fri bruk (også kommersiell) med kildeangivelse (oppgi Helsedirektoratet). Referanseverdiene er faktaopplysninger og gjengis med kildehenvisning. Godkjent av repo-eier 2026-06-25.",
    qualityNotes:
      "Offisielle norske referanseverdier for energi og næringsstoffer (NNR 2023-grunnlag); autoritativt grunnlag for «% av anbefalt daglig inntak».",
    caveats: [
      "Referanse for daglig inntak, ikke rå ingrediens-næringsdata (det er Matvaretabellens rolle).",
      "Verdiene er manuelt transkribert (referanseintervallene er ikke i Matvaretabellens API) – moderat sikkerhet, bør verifiseres mot kilden.",
      "NNR/Helsedir oppgir ikke ett tall per kategori for energi/kjønnsdelte mikronæringsstoffer; «Generell (18–70 år)» bruker dokumentert referansenivå (2250 kcal) og kjønnssnitt.",
      "NLOD-attribusjon (Helsedirektoratet) kreves der prosentene vises.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-25T00:00:00.000Z",
    nextReviewDueAt: "2027-06-01",
  },
  {
    sourceRecordId: "src-nnr-2023",
    geographicRelevance: "Norden/Baltikum",
    relevantDimensions: ["scoring_methodology"],
    licenseNotes:
      "Bakgrunnsartiklene er CC BY 4.0 (kommersielt trygt). Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Bredt nordisk kunnskapsgrunnlag for matgruppe-helse (scoping reviews).",
    caveats: [
      "Metodisk/normativt grunnlag, ikke en database med ingrediensverdier.",
      "Tabeller hentes manuelt med sitering.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
  },
  {
    sourceRecordId: "src-klima-kostrad",
    geographicRelevance: "Norge",
    relevantDimensions: ["environment", "environment_guidance"],
    licenseNotes:
      "Offentlig norsk myndighetsveiledning (Helsedirektoratet/Miljødirektoratet), NLOD – fri bruk (også kommersiell) med kildeangivelse. Godkjent av repo-eier 2026-06-15.",
    qualityNotes:
      "Norsk klima-/miljøveiledning innen kostrådene; autoritativt normativt grunnlag for miljø-dimensjonen på matgruppe-/valgnivå.",
    caveats: [
      "Kvalitativ/semikvantitativ kilde; ikke en full LCA-tabell per ingrediens (kvantitative miljøtall kommer fra P&N/AGRIBALYSE/DeDuCE).",
      "NLOD-attribusjon (Helsedirektoratet/Miljødirektoratet) kreves i brukerrettet tekst.",
      "Tekst/anbefalinger transkriberes manuelt med sitering – ingen API/crawling.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/klima-kostrad.md",
  },
  {
    sourceRecordId: "src-agribalyse",
    geographicRelevance: "Frankrike/EU (import-proxy)",
    relevantDimensions: ["environment"],
    licenseNotes: "Etalab Open License 2.0 (kommersielt trygt). Godkjent av repo-eier 2026-06-10.",
    qualityNotes:
      "Etablert åpen LCA-database med 16 miljøindikatorer (inkl. eutrofiering/forsuring/vannknapphet).",
    caveats: [
      "Fransk/EU-kontekst; norsk produksjon/transport/import må vurderes separat per vare.",
      "Brukes som reserve der norske/P&N-tall mangler.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
  },
  {
    sourceRecordId: "src-ssb",
    geographicRelevance: "Norge",
    relevantDimensions: ["price"],
    licenseNotes:
      "NLOD/CC BY 4.0 (åpen) – fri bruk, også kommersiell, med kildeangivelse (oppgi SSB som kilde). Godkjent av repo-eier 2026-06-14.",
    qualityNotes: "Offisiell statistikk; høy pålitelighet for prisnivå/-utvikling og makro.",
    caveats: [
      "Gir prisnivå/-utvikling (konsumpris/prisindeks), ikke presise butikkpriser per ingrediens.",
      "Egress åpnet; kontrollert live henting gjort (ADR 0077): committet, hashet snapshot av konsumprisindeks per matvaregruppe (tabell 14700, siste måned). Gjenstår: versjonert pris-formel.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-14T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/ssb.md",
  },
  {
    sourceRecordId: "src-kassalapp",
    geographicRelevance: "Norge",
    relevantDimensions: ["price"],
    licenseNotes:
      "Gratis-tilgang tiltenkt hobby/ikke-kommersiell bruk, med kildeangivelse (Kassalapp). Kommersiell bruk krever betalt tilgang. Godkjent av repo-eier 2026-06-14; hevet til allowedUse=full 2026-06-15 fordi prosjektet behandles som ikke-kommersielt.",
    qualityNotes:
      "Faktiske norske butikkpriser per produkt; grunnlag for kr/porsjon-ESTIMAT (ikke en prisskår).",
    caveats: [
      "allowedUse=full gjelder det IKKE-kommersielle prosjektet (gratis-tilgang). Gratis-tilgangen tillater ikke kommersiell bruk: oppgrader til betalt tilgang + revurder allowedUse før en evt. kommersiell lansering.",
      "Butikk-/tidspunktspesifikke priser; ingrediens→produkt-mapping har usikkerhet (moderat confidence).",
      "Live henting krever API-nøkkel (KASSALAPP_API_TOKEN) + at kassal.app er i egress-allowlisten; ingen priser hentes ellers.",
      "Kassalapp-attribusjon kreves der pris vises.",
    ],
    confidence: 0.55,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/kassalapp.md",
  },
  {
    sourceRecordId: "src-poore-nemecek-2018",
    geographicRelevance: "Globalt (produsentvariasjon; norske forhold må vurderes per vare)",
    relevantDimensions: ["environment"],
    licenseNotes:
      "Fagfellevurdert, åpent tilgjengelig artikkel; faktatall brukes med kildehenvisning. Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Metodisk transparent global LCA-sammenstilling; mye brukt referanse.",
    caveats: [
      "Globale snitt med stor produsentvariasjon; norsk kontekst (produksjon/transport/sesong) må vurderes separat.",
      "Verdier transkriberes manuelt med kildehenvisning – ingen API/crawling.",
      "Krever attribution til artikkelen i brukerrettet tekst.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/poore-nemecek-2018.md",
  },
  {
    sourceRecordId: "src-veterinaerinstituttet-fiskehelse",
    geographicRelevance: "Norge (oppdrettsfisk)",
    relevantDimensions: ["welfare"],
    licenseNotes:
      "Åpent publisert institusjonell rapport; faktatall gjengis med sporbar sitering (rapport + årgang). Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Autoritativ norsk fiskehelse-/velferdsovervåking; høy faglig kvalitet.",
    caveats: [
      "Verdier transkriberes manuelt med presis sitering (rapport, årgang, side).",
      "Aggregerte nasjonale tall; må oversettes til artsspesifikke velferdskriterier (wq_*) før scoring.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/veterinaerinstituttet-fiskehelse.md",
  },
  {
    sourceRecordId: "src-animalia-kjottets-tilstand",
    geographicRelevance: "Norge (landdyr: storfe, gris, fjørfe, egg)",
    relevantDimensions: ["welfare"],
    licenseNotes:
      "Åpent publisert bransjerapport; faktatall gjengis med sporbar sitering (rapport + årgang + tabell). Godkjent av repo-eier 2026-06-10.",
    qualityNotes:
      "Autoritativ norsk husdyrvelferds-/helsestatus; god dekning av norske driftsforhold.",
    caveats: [
      "Verdier transkriberes manuelt med presis sitering (rapport, årgang, tabell).",
      "Mest kvalitative velferdsindikatorer; verpehøne-dødelighet beregnes ikke (rubrikken blir delvis sjablong).",
      "Næringens egen rapport – tolkes med faglig skjønn, ikke ukritisk.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
  },
  {
    sourceRecordId: "src-fao-infoods-density",
    geographicRelevance: "Globalt (fysiske tetthetsverdier; lite geografisk avhengige)",
    relevantDimensions: ["density"],
    licenseNotes:
      "© FAO 2012, «All rights reserved» (ikke CC). Ikke-kommersiell bruk gratis på forespørsel; kommersiell reproduksjon kan kreve gebyr. Numeriske tetthetsverdier er fysiske faktaopplysninger (ikke opphavsrettsbeskyttet) og gjengis manuelt MED kildehenvisning til FAO – samme faktatall-prinsipp som for Poore & Nemecek. Godkjent av repo-eier 2026-06-15.",
    copyrightNotes:
      "Vi gjengir IKKE rapportens tekst/figurer utover normal sitering; kun de enkelte tetthetstallene vi faktisk bruker, med presis kildeangivelse. Revurder dersom appen kommersialiseres bredt og store deler av tabellen reproduseres.",
    qualityNotes:
      "Autoritativ FAO/INFOODS-sammenstilling av tetthet/spesifikk vekt for et bredt utvalg matvarer og væsker; etablert referanse for enhetsomregning.",
    caveats: [
      "Tetthet varierer med temperatur, bearbeiding og form (hel/oppmalt/kokt) – velg riktig oppføring og noter antakelsen.",
      "Verdier transkriberes manuelt med presis sitering (tabell, rad, side, versjon 2.0/2012) – ingen API/crawling.",
      "Krever attribusjon til FAO/INFOODS i brukerrettet tekst der avledede masser/skårer vises.",
      "Ikke-kommersiell lisens: re-vurder rettighetene før en eventuell bred kommersiell reproduksjon av tabellen.",
    ],
    confidence: 0.85,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2027-06-01",
    reviewDoc: "docs/source-policy/reviews/fao-infoods-density.md",
  },
  {
    sourceRecordId: "src-angor-2023-falafel",
    geographicRelevance:
      "Jordan (falafeldeig fra lokalt marked); stekeforholdene er vanlige i hjemmefrityr",
    relevantDimensions: ["density"],
    licenseNotes:
      "CC BY 4.0 – åpen tilgang, bruk med kildehenvisning. Godkjent av repo-eier 2026-12-10.",
    qualityNotes:
      "Fagfellevurdert laboratoriemåling av olje- og fuktinnhold i ukledd frityrstekt falafel (kontrollgruppen). Én studie, én deig og ett stekeforhold.",
    caveats: [
      "Gjelder falafel. Andre frityrstekte retter trenger egen kilde.",
      "Studien oppgir oljeandel i stekt produkt, ikke vekt før og etter steking. Utregningen antar stekt vekt ≈ rå vekt (merket som antakelse).",
      "Basis (våt/tørr) er ikke oppgitt; tallet tolkes som andel av stekt vekt.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (beslutningskort 2026-12-10)",
    lastReviewedAt: "2026-12-10T00:00:00.000Z",
    nextReviewDueAt: "2027-12-01",
    reviewDoc: "docs/source-policy/reviews/angor-2023-falafel.md",
  },
  {
    sourceRecordId: "src-usda-canned-ripe-olives",
    geographicRelevance:
      "USA (hermetiske modne oliven); brukt som nedre grense for avrent vekt i norske glass og bokser",
    relevantDimensions: ["density"],
    licenseNotes:
      "Amerikansk offentlig dokument (public domain). Godkjent av repo-eier 2026-12-10.",
    qualityNotes:
      "Offisiell kvalitetsstandard med minste avrente vekt per boksstørrelse. Minstekrav, ikke gjennomsnitt.",
    caveats: [
      "Minsteverdi: faktisk avrent vekt er ofte høyere (norske glass rundt 50 %), så prisen per kilo blir et øvre anslag.",
      "Andelen er regnet mot boksens vannkapasitet, brukt som tilnærming til pakningens vekt med lake.",
      "Gjelder bare oliven. Andre varer i lake trenger egen kilde.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (beslutningskort 2026-12-10)",
    lastReviewedAt: "2026-12-10T00:00:00.000Z",
    nextReviewDueAt: "2027-12-01",
    reviewDoc: "docs/source-policy/reviews/usda-canned-ripe-olives.md",
  },
  {
    sourceRecordId: "src-mattilsynet-holdbarhet",
    geographicRelevance: "Norge",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "Opphavsrett hos Mattilsynet. Kan brukes når kilden oppgis, og ikke der teksten kan misforstås eller villede. Godkjent av repo-eier 2026-12-27.",
    qualityNotes: "Norsk myndighet, faglig gjennomgått.",
    caveats: [
      "Gir ikke dager etter åpning for enkeltvarer.",
      "2–4 dager for rester forutsetter rask kjøling, tett emballasje og kaldt nok kjøleskap.",
    ],
    confidence: 0.8,
    reviewedBy: "Repo-eier (2026-12-27)",
    lastReviewedAt: "2026-12-27T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-mattilsynet-efsa.md",
  },
  {
    sourceRecordId: "src-efsa-apnet-mat",
    geographicRelevance: "EU/EØS",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "CC BY-ND. Funn skrives med egne ord og med kilde, aldri oversatt eller omarbeidet tekst eller tabell. Godkjent av repo-eier 2026-12-27.",
    qualityNotes: "Europeisk fagmyndighet. Skrevet for produsenter.",
    caveats: ["Gjelder bare mat etter åpning.", "Bruken på en vare hjemme er vår tolkning."],
    confidence: 0.8,
    reviewedBy: "Repo-eier (2026-12-27)",
    lastReviewedAt: "2026-12-27T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-mattilsynet-efsa.md",
  },
  {
    sourceRecordId: "src-matvett-brukopp",
    geographicRelevance: "Norge",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "Ingen bruksvilkår funnet på nettstedet. Bare enkeltopplysninger med egne ord og kilde, aldri tekst eller bilder. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    qualityNotes:
      "Matbransjens selskap mot matsvinn. Bygger på norske varer, men oppgir ikke grunnlaget for tallene.",
    caveats: ["Ofte mindre streng enn Mattilsynet. Mattilsynet går foran."],
    confidence: 0.6,
    reviewedBy: "Kunnskap, etter fullmakt fra repo-eier (2027-01-01)",
    lastReviewedAt: "2027-01-01T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-etter-apning.md",
  },
  {
    sourceRecordId: "src-ndsu-food-storage-guide",
    geographicRelevance: "USA, brukt som anslag for norske varer",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "Creative Commons: navngivelse, ikke-kommersiell, del på samme vilkår. Bare enkelttall med egne ord og kilde. Må vurderes på nytt før en eventuell kommersialisering. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    qualityNotes: "Universitetets rådgivningstjeneste. Viser til USDA, men ikke per tall.",
    caveats: [
      "Skiller ikke mellom trygghet og kvalitet per vare.",
      "Oppgir to ulike tall for åpnede grønnsaker på boks (2 og 3–4 dager) og for tomatsaus (3–5 og 5–7 dager).",
      "Raden for persille er forskjøvet i tabellen og brukes ikke.",
    ],
    confidence: 0.6,
    reviewedBy: "Kunnskap, etter fullmakt fra repo-eier (2027-01-01)",
    lastReviewedAt: "2027-01-01T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-etter-apning.md",
  },
  {
    sourceRecordId: "src-pnw-storing-food",
    geographicRelevance: "USA, brukt som anslag for norske varer",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "Teksten kan gjengis med tittel og kreditering, men ikke for å anbefale et kommersielt produkt. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    qualityNotes:
      "Felles veileder fra tre universiteter. Frukt og grønt bygger på FoodSafety.gov (FoodKeeper).",
    caveats: [
      "Tidene gjelder kvalitet og er veiledende.",
      "Sier bare for noen varer at tiden gjelder etter åpning.",
    ],
    confidence: 0.6,
    reviewedBy: "Kunnskap, etter fullmakt fra repo-eier (2027-01-01)",
    lastReviewedAt: "2027-01-01T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-etter-apning.md",
  },
  {
    sourceRecordId: "src-clemson-hgic",
    geographicRelevance: "USA, brukt som anslag for norske varer",
    relevantDimensions: ["shelf_life"],
    licenseNotes:
      "Merket «Copyright © Clemson University», ingen vilkår for gjenbruk funnet. Bare enkelttall med egne ord og kilde. Repo-eier ga 2027-01-01 Dev og Kunnskap myndighet til å velge kildene til holdbarhet og pakninger (#1068).",
    qualityNotes: "Universitetets rådgivningstjeneste.",
    caveats: ["PNW 612 oppgir én uke for de samme urtene. Vi bruker det laveste."],
    confidence: 0.5,
    reviewedBy: "Kunnskap, etter fullmakt fra repo-eier (2027-01-01)",
    lastReviewedAt: "2027-01-01T00:00:00.000Z",
    nextReviewDueAt: "2028-01-01",
    reviewDoc: "docs/source-policy/reviews/holdbarhet-etter-apning.md",
  },
  {
    sourceRecordId: "src-mattilsynet-opendata",
    geographicRelevance: "Norge",
    relevantDimensions: ["welfare", "animal_welfare"],
    licenseNotes:
      "Mattilsynets åpne (gratis) data/API-er + regelverk/tilsyn/veiledning om dyrevelferd. Offentlige norske data, NLOD – fri bruk (også kommersiell) med kildeangivelse. Eksakt lisens for det konkrete åpne endepunktet bekreftes ved første kontrollerte henting. Godkjent av repo-eier 2026-06-15; betalte API-er ikke omfattet.",
    qualityNotes:
      "Offentlige tilsyns-/overvåkingsdata + dyrevelferdsregelverk; sterkt grunnlag for landdyr-velferd sammen med Animalia.",
    caveats: [
      "Sammenslått kilde (tidligere «åpne data/API-er» + «Dyrevelferd»).",
      "Gir ikke direkte ingrediensskår; aggregerte/offentlige data må oversettes til artsspesifikke velferdskriterier (wq_*) før scoring.",
      "Kun åpne (gratis) endepunkter; betalte API-er utsatt.",
      "Live henting gjøres ikke i v1 (krever egress-allowlist + bekreftelse av endepunktets lisens).",
      "Foreløpig kun manuell transkripsjon autorisert; API-/open-data-bevis opprettes først etter at det konkrete endepunktets lisens er bekreftet (da utvides retrievalMethodsAllowed med «api»). Slik holdes ikke-verifiserte API-data utenfor publiserbarhetsgaten.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/mattilsynet.md",
  },
  {
    sourceRecordId: "src-meld-st-8-dyrevelferd",
    geographicRelevance: "Norge",
    relevantDimensions: ["welfare", "animal_welfare"],
    licenseNotes:
      "Offentlig dokument, gjengis kort med kildeangivelse. Godkjent av repo-eier 2026-12-31.",
    qualityNotes:
      "Regjeringens gjennomgang av dyrevelferden i Norge, med kunnskapsgrunnlag per dyregruppe.",
    caveats: [
      "Beskriver fangst og avliving i ord. Ingen tall for hvor mye fisk som bedøves, eller for tid til død.",
      "Gjelder norske fiskerier. Importert fisk kan være fanget på andre måter.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (kort 2026-12-31)",
    lastReviewedAt: "2026-12-31T00:00:00.000Z",
    nextReviewDueAt: "2027-12-01",
    reviewDoc: "docs/source-policy/reviews/villfanget-fisk.md",
  },
  {
    sourceRecordId: "src-havforskningsinstituttet-dyrevelferd",
    geographicRelevance: "Norge",
    relevantDimensions: ["welfare", "animal_welfare"],
    licenseNotes:
      "Offentlig dokument, gjengis kort med kildeangivelse. Godkjent av repo-eier 2026-12-31.",
    qualityNotes:
      "Faglig innspill til stortingsmeldingen fra det statlige forskningsinstituttet for havet.",
    caveats: [
      "Kort oversikt uten tall. Instituttet skriver selv at det er forsket lite på fiskevelferd i fangsten.",
    ],
    confidence: 0.6,
    reviewedBy: "Repo-eier (kort 2026-12-31)",
    lastReviewedAt: "2026-12-31T00:00:00.000Z",
    nextReviewDueAt: "2027-12-01",
    reviewDoc: "docs/source-policy/reviews/villfanget-fisk.md",
  },
  {
    sourceRecordId: "src-deduce-deforestation",
    geographicRelevance: "Global (varestrøm)",
    relevantDimensions: ["environment"],
    licenseNotes: "CC BY 4.0 (kommersielt trygt). Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Åpent datasett for avskogings-/karbonfotavtrykk per vare–land–år.",
    caveats: [
      "Varenivå (soya/storfe/palme/kakao/kaffe), ikke per sluttmatvare – brukes som avskogings-/biodiversitetssignal.",
    ],
    confidence: 0.65,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
  },
  {
    sourceRecordId: "src-fineli",
    geographicRelevance: "Finland (nordisk reserve)",
    relevantDimensions: ["nutrition"],
    licenseNotes: "CC BY 4.0 (kommersielt trygt). Godkjent av repo-eier 2026-06-10.",
    qualityNotes: "Finsk åpen næringsdatabase per matvare.",
    caveats: ["Finsk kontekst må harmoniseres mot norske matvarer (Matvaretabellen er primær)."],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
  },
  {
    sourceRecordId: "src-usda-fooddata-central",
    geographicRelevance: "USA (reserve for matvarer Matvaretabellen mangler)",
    relevantDimensions: ["nutrition", "density"],
    licenseNotes:
      "Public domain (CC0 1.0). Godkjent av repo-eier 2026-12-29 (næring) og 2026-12-31 (vekt).",
    qualityNotes:
      "Offisiell amerikansk næringstabell. SR Legacy er avsluttet (april 2018), så tallene endrer seg ikke. Metoden bak hvert tall er oppgitt.",
    caveats: [
      "Amerikanske varer: sorter, oppskrifter og berikning kan avvike fra norske. Berikede varer velges ikke når det finnes en vanlig.",
      "Karbohydrat er oppgitt med fiber og regnes om. Salt regnes fra natrium (× 2,5).",
      "Næring brukes bare når Matvaretabellen mangler matvaren, og hvert valg kontrolleres av en annen agent.",
      "Vekt brukes bare når Matvaretabellen og FAO mangler den. Amerikanske stykker kan være større enn norske, så størrelsene følger bare linjer som nevner dem.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (kort 2026-12-29 og 2026-12-31)",
    lastReviewedAt: "2026-12-31T00:00:00.000Z",
    nextReviewDueAt: "2027-12-01",
    reviewDoc: "docs/source-policy/reviews/usda-fooddata-central.md",
  },
  {
    sourceRecordId: "src-barentswatch-fiskehelse",
    geographicRelevance: "Norge (oppdrettsfisk)",
    relevantDimensions: ["welfare"],
    licenseNotes: "Åpne, gratis API-er, men eksakt lisens for endepunktet er ikke bekreftet ennå.",
    qualityNotes:
      "Sterkeste norske datakilde for oppdrettsfisk (lus/sykdom/rømming, per lokalitet/tid).",
    caveats: ["Krever registrering/token.", "Live henting gjøres ikke i v1."],
    confidence: 0.6,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: "Eksakt lisens for det åpne endepunktet er ikke bekreftet.",
    whatIsMissing: [
      "Bekreft lisens (NLOD/CC BY?) for fiskehelse-endepunktet",
      "Sett allowedUse og godkjenn",
    ],
  },
  {
    sourceRecordId: "src-openfoodfacts",
    geographicRelevance: "Global (inkl. norske produkter)",
    relevantDimensions: ["nutrition", "scoring_methodology"],
    licenseNotes:
      "ODbL – tillater kommersiell bruk, men share-alike på avledet database må håndteres.",
    qualityNotes: "Beste åpne kilde for NOVA/prosessering (produktnivå) og ingrediens-synonymer.",
    caveats: [
      "Produkt-/butikkdata, ikke rene råvaredata.",
      "ODbL-share-alike er et rødt flagg ved fremtidig redistribusjon av avledet database.",
    ],
    confidence: 0.5,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    whyNotApproved:
      "ODbL-share-alike-konsekvenser for en kommersiell, avledet database må avklares.",
    whatIsMissing: ["Avklar bruksmønster mot ODbL (gjengivelse vs. redistribusjon av avledet DB)"],
  },
  {
    sourceRecordId: "src-mattilsynet-pesticid",
    geographicRelevance: "Norge",
    relevantDimensions: ["environment"],
    licenseNotes: "Offentlige rapporter; ikke eksplisitt open-data-lisens.",
    qualityNotes: "Beste norske empiriske restnivåer for plantevernmidler.",
    caveats: [
      "PDF/årsrapporter, ikke API/CSV.",
      "Må kombineres med toksisitetsmetode (USEtox) for et pesticidsignal.",
    ],
    confidence: 0.45,
    reviewedBy: "Triage (foreløpig)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    whyNotApproved:
      "Ingen eksplisitt open-data-lisens; krever metodelag for å bli et skåringssignal.",
    whatIsMissing: ["Avklar bruksrett for tabellgjengivelse", "Bygg pesticid→toksisitet-metodelag"],
  },
  {
    sourceRecordId: "src-gbd-ihme",
    geographicRelevance: "Global (inkl. Norge)",
    relevantDimensions: ["scoring_methodology", "health_guidance"],
    licenseNotes:
      "IHME Free-of-Charge Non-Commercial User Agreement – fri bruk til IKKE-kommersielle formål med kildeangivelse (IHME/GBD). Godkjent av repo-eier 2026-06-15 med allowedUse=full fordi prosjektet behandles som ikke-kommersielt.",
    copyrightNotes:
      "Ikke-kommersiell lisens. allowedUse=full gjelder kun så lenge prosjektet er ikke-kommersielt; en egen lisens fra IHME må innhentes før en eventuell kommersialisering.",
    qualityNotes:
      "Sterkeste maskinlesbare kilde for epidemiologiske utfall og kosteksponering per matgruppe (Dietary Risk Exposure Estimates 1990–2021).",
    caveats: [
      "Ikke-kommersiell lisens: revurder (egen IHME-lisens) før en evt. kommersialisering.",
      "Grunnlag/validering for helse-skåringsmetodikken, ikke per-ingrediens-næringstall.",
      "Verdier hentes manuelt fra GHDx-resultatverktøyet med presis sitering; IHME/GBD-attribusjon kreves.",
    ],
    confidence: 0.7,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-15T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    reviewDoc: "docs/source-policy/reviews/gbd-ihme.md",
  },
  {
    sourceRecordId: "src-phyfoodcomp",
    geographicRelevance: "Global",
    relevantDimensions: ["scoring_methodology"],
    licenseNotes:
      "CC BY-NC-SA 3.0 IGO (ikke-kommersiell). Appen kan bli kommersiell → kun referanse.",
    qualityNotes: "Beste åpne database for fytat/jern/sink (biotilgjengelighet).",
    caveats: [
      "Skal IKKE importeres som innebygd data (NC-lisens) – brukes til å bygge/validere modell.",
    ],
    confidence: 0.5,
    reviewedBy: "Repo-eier (menneskelig review)",
    lastReviewedAt: "2026-06-10T00:00:00.000Z",
    nextReviewDueAt: "2026-12-01",
    whyNotApproved: "Ikke-kommersiell lisens; utelukker innebygd bruk i en mulig kommersiell app.",
  },
  {
    sourceRecordId: "src-test-approved",
    geographicRelevance: "—",
    relevantDimensions: ["nutrition (test)"],
    licenseNotes: "Test-fixture – ikke en reell lisens.",
    qualityNotes: "Finnes kun for å teste positiv publiserbarhet i gaten.",
    caveats: ["IKKE en reell kilde. Skal aldri vises som reell eller brukes til reelle data."],
    confidence: 0,
    testOnly: true,
  },
  {
    sourceRecordId: "src-test-restricted",
    geographicRelevance: "—",
    relevantDimensions: [],
    licenseNotes: "Test-fixture.",
    qualityNotes: "Finnes kun for å teste at restricted-kilder ikke blir publiserbare.",
    caveats: ["IKKE en reell kilde."],
    confidence: 0,
    whyNotApproved: "Restricted (test): begrenset bruk.",
    testOnly: true,
  },
  {
    sourceRecordId: "src-test-rejected",
    geographicRelevance: "—",
    relevantDimensions: [],
    licenseNotes: "Test-fixture.",
    qualityNotes: "Finnes kun for å teste at rejected-kilder ikke blir publiserbare.",
    caveats: ["IKKE en reell kilde."],
    confidence: 0,
    whyNotApproved: "Rejected (test): forkastet.",
    testOnly: true,
  },
];

/** En kilde med tilhørende vurdering, for admin-visning. */
export interface AssessedSource {
  record: SourceRecord;
  assessment: SourceAssessment;
}

/** Slår sammen hver kilde med sin vurdering. Kaster om en kilde mangler vurdering (konsistenskrav). */
export const assessedSources: AssessedSource[] = sourceRecords.map((record) => {
  const assessment = sourceAssessments.find((a) => a.sourceRecordId === record.id);
  if (assessment === undefined) {
    throw new Error(`Mangler vurdering (SourceAssessment) for kilde ${record.id}`);
  }
  return { record, assessment };
});

/**
 * Kan kilden brukes til vanlig PUBLISERBAR bruk (reprodusere verdier i skår/faktapanel)? Krever
 * `approved` + `allowedUse = full`. Speiler gatens kildekrav (uten dimensjonssjekk). Brukes til å
 * vise tydelig advarsel i admin-visningen.
 */
export function isApprovedForFullUse(record: SourceRecord): boolean {
  return record.approvalStatus === "approved" && record.allowedUse === "full";
}

/** Slår opp en kilde i registeret på id. Returnerer `undefined` når id-en ikke finnes. */
export function findSourceRecord(sourceRecordId: string): SourceRecord | undefined {
  return sourceRecords.find((record) => record.id === sourceRecordId);
}

/** Normalisert vertsnavn (uten `www.`, små bokstaver) fra en URL, eller `undefined` ved ugyldig URL. */
function normalizedHost(url: string): string | undefined {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
    return host.length > 0 ? host : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Er en URL på et domene som allerede er GODKJENT for full bruk i kilderegisteret? Best-effort
 * vertsnavn-match (uten `www.`, subdomene godtatt begge veier) mot `sourceRecords`. Brukes til å
 * merke om admins hint-lenke peker på en godkjent kilde eller bare er en kandidat til kilde-review
 * (ADR 0051 – aldri fri crawling). Ren funksjon; returnerer `false` ved ugyldig/ukjent URL.
 */
export function isApprovedSourceUrl(url: string): boolean {
  const host = normalizedHost(url);
  if (host === undefined) return false;
  return sourceRecords.some((record) => {
    if (!isApprovedForFullUse(record)) return false;
    if (record.url === undefined) return false;
    const recordHost = normalizedHost(record.url);
    if (recordHost === undefined) return false;
    return (
      host === recordHost || host.endsWith(`.${recordHost}`) || recordHost.endsWith(`.${host}`)
    );
  });
}
