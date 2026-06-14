# ADR 0076: Auto-innhenting av nye ingredienser før kanonisering (`acquire-gaps`)

Status: akseptert
Dato: 2026-06-14

## Kontekst

Når en ny oppskrift trekkes inn i pipelinen og bruker en ingrediens korpuset ikke har, blir
ingrediensen et `create_new`-utkast i kanoniseringssteget – et hull som til nå er fylt MANUELT ved å
kjøre innhentingsagentene (`acquire`, `acquire-environment`, `acquire-welfare`) og kjøre kandidaten
på nytt (jf. potet-gjennomgangen i PR #171). Repo-eier har valgt at dette skal automatiseres «mest
mulig automatisk» (ADR 0073–0075-oppfølging; «leve sitt eget liv»).

To harde funn fra potet-gjennomgangen og en empirisk matche-test mot det live katalogen styrer
designet:

1. **Acquire-before-canonicalize.** Pipelinen leser datafixturene ved prosess-start. En ingrediens
   som hentes inn er derfor først synlig for NESTE stegs prosess. Innhentingen må skje FØR
   kanoniseringen, slik at kanoniseringen kan matche den nye ingrediensen i stedet for å lage et
   `create_new`-utkast.
2. **Komplett dekning, ikke bare ernæring.** Å hente KUN ernæring gir urepresentative skårer
   (Codex P2 på PR #171: pesticid-/biodiversitets-delskårene beregnes da uten den dominerende
   råvaren). Auto-innhentingen må derfor dekke ernæring + miljø (P&N + biodiversitet) i samme slag.
3. **Navnematching mot rå oppskriftslinjer er upålitelig.** Empirisk: flertallsformer
   («poteter», «gulrøtter») bommer eller treffer bearbeidede varianter, og mange vanlige
   ingredienser er ekte variant-tvetydige («potet» = høst/tidlig/lagring, «tomat» = norsk/importert,
   «egg» = økologisk). Matcheren skal da NEKTE å gjette (lav margin → review), ikke fabrikkere et treff.

## Beslutning

Et nytt, separat pipeline-steg `pnpm pipeline acquire-gaps --candidate <id> [--dry-run]`, kjørt på
status `deduped` (mellom dedup og canonicalize). Det er BEST-EFFORT og skadefritt: alt det ikke
trygt kan hente, faller gjennom til kanoniseringen og manuell review nøyaktig som før.

For hver ingrediensreferanse i kandidaten:

1. **Trekk ut et rent navn** fra kildelinjen (strip mengde/enhet/parentes/tilberedningsnotat) og
   normaliser lett norsk flertall (`parseIngredientName`, ren funksjon).
2. **Match mot det live Matvaretabellen-katalogen** (`bestAutoMatch`): kun et tydelig basisvare-treff
   med klar margin (score ≥ 80, margin ≥ 15) auto-hentes. Tvetydige varianter → review.
3. **Hvis trygt og ny:** hent inn ingrediensen på tvers av dimensjonene:
   - **Ernæring** (live Matvaretabellen): ny snapshot-rad + mapping → `ing-mvt-*` med utledet kategori.
   - **Miljø P&N** (`suggestPooreNemecekProduct`): mapping → `acquired-environment-selection.json`.
   - **Biodiversitet** (`suggestBiodiversityRisk`, ny ren rubrikk): avskogings-tier → ny
     `acquired-biodiversity-selection.json` (samme datadrevne mekanisme som P&N; `BIO_ROWS` var
     hardkodet før).
   - **Dyrevelferd hentes IKKE automatisk:** melkeku-rubrikken er NORSK-spesifikk (Animalia/regelverk),
     og katalog-matchingen kan ikke bekrefte opphav (f.eks. importert ost). Meieri-ingredienser
     flagges derfor for manuell velferdsvurdering (`acquire-welfare`) i stedet for å påføre norsk
     velferdsprovenans på antagelse (provenans-prinsippet).
   - **AGRIBALYSE-økotoksisitet forblir MANUELT** (krever verifikasjon mot kildefilen `*.xlsx`; kan
     ikke hentes live). Rapporteres som «gjenstår manuelt».
4. **Rapporter** per ingrediens: fullt hentet, DELVIS (hentet noe, men en dimensjon må vurderes
   manuelt – f.eks. biodiversitet for et bevisst utelatt produkt, eller velferd for meieri), allerede
   i korpuset, eller til-review (tvetydig/ukjent treff). `--dry-run` skriver ingenting.

Innhentingslogikken trekkes ut i gjenbrukbare kjernefunksjoner i `@etisk-mat/matvaretabellen` og
`@etisk-mat/impact` (CLI-ene `acquire*` bruker de samme funksjonene), og orkestreres fra
`apps/worker` (`handleAcquireGaps`).

## Konsekvenser

- **Mindre manuelt arbeid:** entydige basisvarer (løk, hvitløk, gulrot, squash …) hentes automatisk
  med full ernærings- + miljødekning før kanonisering. Variant-tvetydige og bearbeidede varer går
  trygt til review (kvalitetsgaten beholdes).
- **Biodiversitet blir datadrevet** (ny acquired-fixture), på linje med P&N – en forutsetning for at
  auto-hentede ingredienser ikke gjenskaper Codex P2 (ufullstendig miljødekning).
- **Økotoksisitet er fortsatt et bevisst hull** for auto-hentede varer (verifikasjonsgaten kan ikke
  automatiseres uten kildefilen); skåren reflekterer dette via confidence, og kommandoen lister hva
  som gjenstår å hente manuelt.
- Provenans og offline/reproduserbar skåring er uendret: kun strukturerte fakta fra godkjente kilder,
  validert mot domeneskjemaene, committet i fixturene.

## Designvalg fra kritisk gjennomgang

- **Ingen entallsnormalisering i navne-parseren.** Et blunt «-er»-strip korrumperer basisnavn
  («sukker» → «sukk», «pepper» → «pepp»). I stedet beholdes navnet som det står, og matcheren ble
  hardet (flere bearbeidingsmarkører: soltørket/innlagt/avrent/konsentrat …) så bearbeidede
  varianter ikke vinner et «trygt» treff (f.eks. «tomater» → soltørkede tomater). Flertalls-/
  variant-tvetydige navn faller trygt til review.
- **Biodiversitet gjettes aldri «low».** Hele den faste P&N-produktlisten er klassifisert eksplisitt;
  produkter vi ikke trygt kan tier-sette (tropiske med usikker avskogingskobling: Bananas, Cassava,
  Cane Sugar) er bevisst utelatt → review. En test vokter at hvert snapshot-produkt er klassifisert
  eller bevisst utelatt.
- **«Allerede dekket»-vakt for ALLE tre dimensjonene i orkestratoren.** Biodiversitet er kuratert i
  `BIO_ROWS` (ikke bare den auto-hentede fixturen), så orkestratoren gater bio på de kuraterte id-ene
  (som miljø/velferd) – ellers ville en allerede-kuratert ingrediens fått en duplikat-mapping som
  bryter `ALL_BIO_ROWS`-invarianten ved innlasting. Miljø-vakta bruker det P&N-SPESIFIKKE kartet (ikke
  det aggregerte), så en vare med kun økotoks/biodiversitet likevel får hentet P&N.
- **Kategori raffineres fra P&N-produktet.** `inferCategory` gir det grove «annet» for Matvaretabellens
  matvaregruppe 06 (grønt/frukt/belg). `pooreNemecekProductCategory` avleder en finere kategori fra
  P&N-produktet (Root Vegetables → grønnsak osv.), brukt KUN som reserve når matvaregruppe-utledningen
  gir «annet» (sikre grupper 01–08 overstyres aldri). Validert live: pastinakk/kålrot → grønnsak.
- **Gjenstår (oppfølging):** de manuelle CLI-ene `acquire-environment`/`acquire-welfare` bør delegere
  til de samme gjenbrukbare kjernene som `acquire-gaps` bruker (slik `acquire` for ernæring nå gjør),
  for å fjerne duplisert innhentingslogikk. Holdt utenfor denne endringen for å begrense omfanget.
