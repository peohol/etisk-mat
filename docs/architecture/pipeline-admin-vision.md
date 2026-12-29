# Visjon: robust, deterministisk oppskrifts-/ingrediens-pipeline + produksjonsklart admin-UI

> **Status:** Kanonisk referanse for det pågående arbeidet med å gjøre oppskrifts-/ingrediens-
> pipelinen robust og admin-UI-et produksjonsklart. Lagret ordrett fra repo-eiers prompt (2026-06-26).
> Hold `TODO.md` synkronisert med hva som er gjort/gjenstår av punktene under. Den løpende
> kartleggingen og PR-sekvensen ligger i `docs/architecture/pipeline-admin-kartlegging.md`.

Målet er ikke å legge på små plaster her og der, men å gjøre oppskrifts-/ingrediens-pipelinen mer
robust, mer deterministisk og mer brukbar fra admin-grensesnittet.

## Arkitekturprinsipper som skal respekteres

- Ikke la admin redigere JSON-filer manuelt.
- Behold prinsippet «filer som innboks/arbeidsbenk, Supabase som fasit» der det allerede er valgt.
- Vercel runtime-filsystem er read-only; admin-skriving må gå via Supabase/server actions, ikke
  runtime-filskriving.
- Behold eksisterende provenance-/evidence-/sourceRecord-/AttributeProvenance-prinsipper.
- Ingen publiserte faktatall uten kilde eller tydelig markering av manglende/usikkert datagrunnlag.
- Modell-/agent-output valideres deterministisk med Zod/domenevalidering før persistens.
- Når en agent overfører tall fra fritekst til strukturert data, må en deterministisk krysssjekk varsle/
  stoppe hvis tallene ikke samsvarer med det admin oppga.
- Skriv ADR-er for vesentlige arkitekturvalg før/samtidig med implementering.
- Legg til/oppdater tester for domenemodeller, pipeline-steg, admin-actions, repository-lag og
  sentrale UI-hjelpere.
- Kjør relevante tester/typecheck/lint før avslutning, og rapporter hva som ble kjørt.

## Observerte problemer (oppskrifter)

> Punkt 2 og 3 er erstattet 29.12.2026 av
> [ADR 20261229-st09](../adr/20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md): teksten nevner
> beholdere bare når det hjelper kokken, og forberedelser gjøres når det passer i arbeidet.

1. **kcal-per-porsjon-skalering mangler** for mange oppskrifter som faktisk har energidata. Skalering
   skal oppdatere ingrediensmengder, næring/miljø/pris per porsjon og andre avledede per-porsjon-
   visninger konsistent.
2. **Mellomlagringsbeholdere i utstyrslisten forklares ikke** i Forberedelser/Tilbereding. Alle
   beholdere må refereres eksplisitt og navngis konsekvent («krydderbollen», «løkbollen»); tilberedings-
   steg refererer tilbake.
3. **Inkonsekvent Forberedelser vs. Tilbereding.** Regel: Forberedelser = mise en place (finne frem,
   vaske, skrelle, hakke, måle, blande forberedende, legge i navngitte beholdere). Tilbereding =
   varmebehandling, hovedsammenstilling, baking/steking/koking/trekking/hviling/servering. Deterministisk/
   semideterministisk review-sjekk som flagger åpenbare brudd.
4. **Grå tilleggstekst skalerer ikke** (f.eks. «ca. 2 kopper, uten frø»). Note/form/condition skal ALDRI
   inneholde mengde/vekt/volum – det hører i strukturerte mengdefelt. Pipeline flytter mengde ut av
   fritekst; uflyttbar mengde i note → admin-review. Lovlig: «uten frø», «finhakket», «revet»,
   «romtemperert», «avrent». Ulovlig: «ca. 2 kopper», «omtrent 100 g», «1 håndfull», «litt ekstra».
5. **Enhetsveksling for snever.** Alle ingredienser med tetthet skal kunne vises som både masse og
   volum. < 60 ml: også ts/ss. ≥ 60 ml: ml (ikke ts/ss som hovedvisning). Mangler tetthet men har
   gramPerPiece: stk ↔ g. Telte delenheter (fedd/skive/båt) skal IKKE bruke hel-vare-vekt; vurder
   ingrediens-/delenhets-spesifikke standardvekter (gram per fedd/skive/båt), kildebelagt eller merket
   anslag.

## Observerte problemer (ingredienser)

6. **Ingrediensside mangler miljø/dyrevelferd/pris** selv om data finnes/brukes i oppskrifter (f.eks.
   egg: dyrevelferd vises i oppskrift, men ikke på ingredienssiden; pris mangler tross Kassalapp).
   Ingredienssiden skal vise alle kildebelagte data (næring, volum/vekt, pris, miljø, dyrevelferd).
   Finnes data på evidensnivå men ikke vises → implementer mapping/visning. Mangler data → admin-review
   med tydelig årsak.

## Ny ønsket pipeline (sammendrag)

- **Admin «Ny oppskrift»:** fritekst inn → lagres som kandidat i pipeline-innboks (Supabase) med
  provenance (intern id, rå tekst, kilde/tittel/URL, tidspunkt, notat, status ubehandlet). Arkitektur
  åpner for crawling senere; manuell admin-innlegging prioriteres nå.
- **Ingrediensidentifikasjon/kanonisering:** match mot kanonisk navn/aliaser/synonymer/stavemåter/
  språk/produktnavn; ikke slå sammen aggressivt når form/ernæring avviker. Ny ingrediens: sjekk
  Matvaretabellen, så backup-kilder (kildehierarki). Flere usikre kandidater → admin-review med
  nedtrekksmeny; admin velger eller angir annet. Ingen kandidater → admin legger inn næring via
  fritekst, KI mapper til standardstruktur, admin oppgir kilde (legges i kilderegisteret), **deterministisk
  krysssjekk** parseresultat vs. admintekst (alle tall/enheter/næringsstoffer).
- **Mikronæring (manuell):** avkrysning om de legges inn; ellers markeres manglende (ikke null/gjett).
- **Lånt næringsdata** fra lignende ingrediens (f.eks. limesaft ← sitronsaft): tydelig merket som
  substituert/analogt, lavere confidence, kildebelagt, admin godkjenner.
- **Sammensatte retter som ingrediens** (f.eks. pico de gallo i guacamole): agent oppdager, admin-
  review med «Hva skal vi gjøre med denne ingrediensen?» + «Ingrediensen synes å være en matrett i seg
  selv.» Admin skriver underoppskrift; KI fletter inn → ny kandidat tilbake i innboks, kjøres gjennom
  HELE pipelinen på nytt.
- **Dårlig definerte mengder** («masse basilikum», «1 hvitløksfedd», «ca. ½ kopp løk», «1 klype salt»,
  valgfrie) → admin-review «Mengden må defineres tydelig». Mål: alle publiserte ingredienser har klart
  definert mengde. Vurder flere enheter (fedd) – ingrediens-/delenhets-spesifikke, mappes til gram med
  kilde/anslag. **Ingen `optional: true` i publiserte oppskrifter.**
- **Substitusjoner:** strukturert modell (IngredientSubstitution e.l.): hvilken ingrediens, erstatning,
  1:1/justering, enheter, sensorisk/teknisk begrunnelse, vegansk/vegetarisk/glutenfri/allergen-påvirkning,
  confidence, kilde. UI-knapp per ingrediens → dropdown; valg oppdaterer ingrediensliste, cook mode,
  næring/miljø/pris per porsjon, skårer, allergener/chips. Globale brukerpreferanser (konto +
  «Filtrer og sorter» + «Hva kan jeg lage?»; localStorage for utloggede) – samme preferanse på tvers,
  påvirker skårer.
- **Manglende miljø-/dyrevelferdsdata** → admin-review, admin skriver data + kilde (til kilderegisteret).
  Plante/ikke-relevant dyrevelferd håndteres eksplisitt som «ikke relevant», ikke «mangler».
- **Utstyr/steg:** alt ikke-trivielt utstyr (særlig beholdere) brukes/forklares i steg; admin kan gi
  fritekst-tilbakemelding (utstyr, forberedelses-/tilberedings-/veiledningssteg, beholdernavn/-bruk),
  agent foreslår omstrukturering, valideres/forhåndsvises før publisering.
- **Enhetsvisning:** g↔ml ved tetthet; <60 ml → ml↔ss↔ts; ≥60 ml → ml (+g), ikke ts/ss hovedvisning;
  stk/fedd/skive/båt↔g ved standardvekt. Mangler data → ikke lat som konvertering finnes; vis anslag
  tydelig. Samme underliggende skalerte mengde i UI og skåring.

## Generell review-modell (ønsket)

Handlingsbare review-punkter med: type problem, forklaring, kontekst, agentforslag, adminfelt (fritekst),
strukturerte valg, lagring i Supabase, audit/provenance, angre, send korrigert kandidat tilbake. Review
skal kunne KORRIGERE data, ikke bare godkjenne/forkast. Generalisert modell (`ReviewIssue`/`ReviewDecision`)
som dekker: usikker match, manglende/manuell/lånt næring, manglende mikronæring, sammensatt ingrediens,
dårlig mengde, valgfri ingrediens, mengde i note, manglende miljø/dyrevelferd/pris, ubrukt utstyr,
inkonsistent forberedelse/tilbereding, manglende kcal-skalering. Knyttes til kandidat/ingredienslinje/
kanonisk ingrediens/steg/utstyr/kilde/provenance-run. Løsning: deterministisk apply ELLER ny kandidat
gjennom pipeline (foretrekk ny kandidat ved store semantiske endringer som innfletting av underoppskrift).

## Implementeringsrekkefølge

- **A. Kartlegging** → kort analyse i `docs/architecture/`/`docs/adr/`: hva finnes, hva mangler, hva bør
  refaktoreres, foreslått PR-sekvens. (Se `pipeline-admin-kartlegging.md`.)
- **B. Design** → minste robuste review-modell; admin-fritekst-parsing/validering; representasjon av
  manglende data; substitusjoner; utvidet enhetskonvertering; underoppskrift-inkorporering+requeue;
  ADR-er for nye valg.
- **C. Første vertikal:** admin «Ny oppskrift» (fritekst → kandidat i Supabase + provenance + tester);
  generalisert review-issue-modell (domene/Zod + migrasjon + repository + server actions + adminliste +
  tester); pipeline-sjekker som oppretter review-issues (sammensatt ingrediens, dårlig mengde, optional,
  mengde i note, manglende miljø/dyrevelferd, ubrukt utstyr/beholder).
- **D. Trinnvis videre:** manuell næring m/krysssjekk → mikronæring → lånt næring → bedre matching m/
  admin-valg → utvidet enhetskonvertering → ingrediensside m/miljø/velferd/pris → substitusjoner (UI+cook)
  → globale preferanser → full konsistens forberedelser/tilbereding/utstyr/cook → kcal-skalering for alle.

## Akseptansekriterier (utdrag)

- Ingen publisert oppskrift med: udefinert mengde, `optional: true`, mengde i fritekstnote, eller
  selvstendig matrett som ingrediens → alle slike stoppes til review.
- Alle steg-ingredienser finnes i ingredienslisten; alt ikke-trivielt utstyr brukes/forklares.
- Ingrediensside viser næring/volum-vekt/pris/miljø/dyrevelferd når kildebelagt; manglende data eksplisitt
  representert. Manuelle data har kilde; lånte data merket; admin-tall kryssjekket deterministisk.
- Enheter: tetthet → g+ml; <60 ml → ts/ss ok; ≥60 ml → ikke ts/ss hoved; standardvekt → stk+g; delenheter
  bruker ikke hel-vare-vekt.
- Admin: ny oppskrift i fritekst; konkrete, forståelige review-issues med korrigerende input; beslutninger
  i Supabase med audit/provenance; angre; korrigerte kandidater anvendes deterministisk eller requeues.

## Arbeidsform

Ikke slett funksjonalitet uten begrunnelse; ikke bryt publiserte oppskrifter uten migreringsplan; ingen
store skjemaendringer uten migrasjoner+tester; ikke hardkod for egg/pico de gallo/hvitløksfedd – lag
generelle mekanismer; dokumentér arkitekturalternativer ved tvil og velg det som passer eksisterende
ADR-er; avslutt med kort rapport (endringer, berørte filer, nye tester, kjørte kommandoer, gjenstår).
