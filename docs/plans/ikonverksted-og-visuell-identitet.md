# Ikonverksted og visuell identitet for Etisk mat

27. desember 2026 · Designplan for Etisk mat Dev

**Status 27. desember 2026:** Fase 1–3 er gjort. Peder valgte B Naturhåndbok, og ikonene er innført i hele appen (fase 4,
punkt 4). Kilden og reglene ligger i [`design/ikonverksted/`](../../design/ikonverksted/README.md). Typografien
(fase 4, punkt 1) er også valgt og innført: Naturhåndbok med Literata og Source Sans 3
([regler](../../design/typografi.md)).
Layouten (fase 4, punkt 2) er valgt og innført 29. desember ([regler](../../design/layout.md)). Ny
visning av skårene er valgt og innført 30. desember ([regler](../../design/skarer.md)). Illustrasjonene (punkt 3)
er valgt og innført samme dag ([regler](../../design/illustrasjoner/formsprak.md)). Teksturer på flatene
ble prøvd og valgt bort samme dag ([hvorfor](../../design/materialer.md)). Mørk modus er innført i
stedet ([regler](../../design/farger.md)).

**Første leveranse er et interaktivt ikonverksted.** Peder skal kunne velge en retning på mobilen ved å sammenligne samme oppskrift med dagens ikoner og tre nye familier. Valg av uttrykk og innføring i appen kommer senere. Behold logoen, fotografiene og dagens funksjonalitet.

## Hva skal kjennetegne Etisk mat?

En nordisk kokebok med naturhåndbokas presisjon og fargene fra et skandinavisk kjøkken. Fotografiene viser maten slik den faktisk ser ut. Ikonene skal gjøre det lett å kjenne igjen det man vil finne, særlig de fem vurderingsdimensjonene. Vanlige handlinger som søk, lukk, tilbake og slett beholder enkle linjeikoner.

Studer [monogrammets geometri](../../packages/ui/src/brand-geometry.ts), [ikonene](../../packages/ui/src/Icon.tsx), [designsystemet](../../apps/web/src/app/globals.css) og [navigasjonen](../../apps/web/src/components/app-nav.ts). Prøv å la én detalj fra monogrammet gå igjen, for eksempel U-svingen i et grytehåndtak eller parallelle linjer i en oppslått bok. Kontroller at motivet fortsatt er lett å lese.

## 1. Tegn tre familier

Bruk Logo Design av kaankiziltug til skisser og formutvikling, og prosjektets frontend-design til selve verkstedet. Lag originale, redigerbare SVG-er. Velg først én enkel og én krevende form, for eksempel gryte og dyrevelferd. Prøv dem i liten størrelse, juster og fullfør alle tre familiene i samme arbeidsøkt.

| Retning | Form og farge | Spørsmål ved sammenligning |
| --- | --- | --- |
| A · Nordisk kokebok | Rolige, presise silhuetter, to farger og åpne mellomrom | Får maten mest oppmerksomhet? |
| B · Naturhåndbok | Gjenkjennelige arter og redskaper i profil, én karakteristisk detalj per motiv | Hva er fortsatt lett å kjenne igjen i liten størrelse? |
| C · Skandinavisk retro | Brede geometriske flater, halvsirkler, rytme og lett asymmetri | Er slektskapet med logoen synlig uten at uttrykket blir barnslig? |

Familiene skal kunne skilles fra hverandre også i gråtoner. Bruk to eller tre flate farger per ikon, uten gradienter, skygger, emoji eller faste bakgrunnsbrikker. Prøv blåbær #50547E, rødbete #A74761, molte #DE963B, ert #91AA61, fjord #52899A og kantarell #EBC36B på dagens havregrunn og lyse kort. Juster for kontrast. Lyse aksenter trenger en tydelig mørkere form.

### Samme 13 motiver i hver familie

| Gruppe | Motiver som skal utforskes |
| --- | --- |
| Vurderinger | Helse – menneske med åpne armer. Miljø – to grantrær. Dyrevelferd – høne i profil. Etikk – to hender som møtes. Pris – mynter. |
| Funksjoner | Oppskrifter – åpen bok med bokmerke. Ingredienser – gulrot med gras. Hva kan jeg lage? – åpent kjøleskap. Handleliste – handlenett. Favoritter – hjerte. |
| Utstyr | Gryte med lokk, målebeger med helletut og kniv. |

Motivene er forslag. Bytt et motiv ved tydelig forveksling og vis hvorfor. Prøv særlig om høna oppfattes som en ingrediens og om hendene kan leses i lite format. Etikk og favoritter har samme hjerteform i dag og må skilles tydelig. Fremtidige funksjoner vises kun som eksempler i verkstedet.

## 2. La Peder sammenligne i nettleseren

Lag en isolert prototype på egen gren. Følg [prosjektinstruksen](../prosjekter/dev.md), [fellesreglene](../../AGENTS.md) og [reglene for brukerflaten](../../.claude/rules/brukerflate.md). Velg enkleste løsning som gir fungerende forhåndsvisning med gjeldende tilgangskontroll. Behold produksjonskoden uendret der det er mulig. Ingen nye driftsavhengigheter eller endringer i data, skårer eller tilganger.

- Start med et ekte oppskriftskort og en skåroversikt. Bruk eksisterende godkjente bilder og samme data, tekst, dimensjoner og rekkefølge i alle varianter. Vis også navigasjon og utstyr i matlagingsmodus. Bruk lokale eksempeldata hvis nødvendig og oppgi eventuelle avvik.
- La brukeren veksle mellom Dagens, A, B og C uten å miste plass på siden. På bred skjerm skal to valgte varianter også kunne ses ved siden av hverandre. Hold typografi, bakgrunn og layout fast i denne runden.
- Vis alle 39 nye ikoner samlet med dagens motstykker der de finnes. Vis faktisk bruksstørrelse og valg mellom 16, 20, 24, 32 og 48 px ved standard skriftstørrelse. Tilby gråtoner og en valgfri test med skjulte bildetekster i galleriet.
- Vis samme dimensjon med lav, høy og manglende skår. Ikonet beholder fargen. Tall, forklaring og eksisterende markering av manglende data skal fortsatt være tydelige. Kontroller også at valgt fane og lagret favoritt er forståelige uten farge.
- Prøv korte og lange titler, mobil og stor skjerm, forstørret tekst, tastatur og synlig fokus. Tekstmerkede symboler er dekorative for skjermlesere. Knapper med bare ikon trenger tilgjengelig navn. Forenkle detaljer som gror sammen ved små størrelser.

## 3. Lever et beslutningsgrunnlag

Åpne forhåndsvisningen selv og bekreft at den viser verkstedet med bilder. Følg repoets ordning for `forhandsvisning/`. Lever direktelenke, representative skjermbilder fra mobil og desktop, kort vurdering av hver familie og én anbefaling. Dokumenter geometri, farger, optisk størrelse og regler for nye motiver. Skill egne observasjoner fra eventuell brukertesting.

**Stopp før innføring.** Hold prototypen utenfor main. Peder velger familie eller kombinasjon, og hvilke motiver som bør tegnes om. En rolig A med enkelte formgrep fra C er en hypotese som skal prøves mot resultatene.

## 4. Videre arbeid etter valg

1. Prøv valgt familie først med dagens design, deretter med ny typografi og til slutt med endret layout. Sammenlign Quicksand med Fraunces og DM Sans eller Literata og Source Sans 3. Behold IBM Plex Mono til tekniske opplysninger.
2. Prøv oppskriftskort uten egen kortflate, mindre avrunding, tynne skillelinjer og færre pilleformer. Bevar synlige handlinger og trykkflater. Vurder om foto, tittel og vurderinger er enklere å skille.
3. Utforsk en skala med parallelle streker fra logoen. Bevar verdier, presisjon og sammenlignbarhet. Prøv små illustrasjoner ved tom handleliste, tomme favoritter og søk uten treff.
4. Etter godkjent helhet innføres valgte ikoner gradvis gjennom felleskomponentene i packages/ui. Begynn med vurderingene, kontroller dem på alle berørte flater og utvid så til navigasjon og utstyr. Hold eksperimenter og ubrukte familier utenfor produksjonsbygget.
