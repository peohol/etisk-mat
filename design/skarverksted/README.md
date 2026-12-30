# Verksted for skårvisualisering

Prototype, bestilt 29. desember 2026. Ingenting her er innført i appen. Koden ligger i
`apps/web/src/app/skarverksted/` og skal ikke slås sammen. Når en løsning er godkjent, bygges den på
nytt i `packages/ui`, og verkstedet slettes.

## Slik virker det

`/skarverksted` viser de ekte sidene i appen i en ramme og bytter bare visningen av skårene. Samme side,
innhold og rulling beholdes når man bytter. `/skarverksted/side/<visning>` er prøvesidene: galleri,
egne verdier, tilstander, oppgaver, sammenligning, ukemeny og ingrediensliste.

| Fil           | Innhold                                                                              |
| ------------- | ------------------------------------------------------------------------------------ |
| `settings.ts` | Alle innstillinger, hvilke som gjelder for hvilken form, og målene hver form starter med |
| `presets.ts`  | Retningene 0, A–G, ★ og ♥, som bare er forskjellen fra målene i `settings.ts`            |
| `viz/`        | Selve visningene                                                                     |
| `demo.ts`     | Tenkte verdier, merket som eksempeldata. De regnes med appens egen etikkformel        |
| `share.ts`    | Koden og lenken som deles. Ukjente og ugyldige verdier forkastes                      |

Et tomt oppsett er dagens design. Valg lagres bare i nettleseren.

## Valgt retning: ♥ Din blanding

Peder prøvde verkstedet 30. desember 2026 og valgte Ring (F), med tre endringer. Oppsettet ligger som ♥
i verkstedet og venter på godkjenning.

- **Svakt grunnlag** vises med «~» foran tallet. Den lille ringen (°) var lite intuitiv og er borte, og
  «~» gjelder nå i alle retningene som brukte et tegn.
- **Filteret** er som i dag, uten streker under, men med ringens farger. Fargen skifter mens man drar.
  Strekene ble valgt bort fordi de blir rotete med mange oppskrifter.
- **Øverst i oppskriftene** lå skårene over hverandre i nesten alle retningene. De får nå hele linjen,
  og «Se vurderingene» flytter ned når det er trangt. Målt i alle retningene fra 320 til 1440 px.

På siden og i «Hvorfor?» står teksten ved siden av ringen, så den ikke tar egne linjer.

## Funn om dagens løsning

Fra koden, skjermbilder og skårene til 36 synlige oppskrifter.

1. Kortene viser skåren bare med farge. Uten farger er alle rutene like.
2. En foreløpig skår er en grå rute uten forklaring.
3. Stolpene fylles alltid minst 6 %, så 0 ser ut som litt.
4. Fargeovergangen gir rødt i starten av stolpen også når skåren er 90.
5. Fargene skifter rundt 50, mens ordene skifter ved 40 og 65.
6. Sand og lys grønn har under 3:1 i kontrast mot kortet.
7. «Hvorfor?» har grønn hake foran alt, også det som trekker ned.
8. «Lav sikkerhet» kan leses som en dårlig egenskap ved maten. Verkstedet sier «Svakt grunnlag».
9. Filteret ser ut som en skår og viser ikke hvilken grense som er valgt.

## Vurdering av retningene

Dette er min egen vurdering etter å ha sett dem på PC, nettbrett og mobil. Ingen brukere har prøvd dem.

| Retning            | Styrke                                                              | Svakhet                                                                          |
| ------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 0 I dag            | Minst plass. Rolig oppskriftsside                                    | Kortene krever at man ser og husker farger                                        |
| A Raffinert        | Leses med en gang. Lett å sammenligne. Tåler små flater              | Lite særpreg                                                                      |
| B Monogram         | Mest eget uttrykk, i slekt med logoen                                | Urolig når mange kort står sammen. Omriss ved svakt grunnlag kan ligne lavere skår |
| C Måleskala        | Mest presis. Grensene synes                                          | Kan virke teknisk. Små merker forsvinner på kort                                   |
| D Termometer       | Morsom, og ikon og skala henger sammen                               | Høye kort. Leder tanken mot temperatur. Uvant for dyrevelferd                      |
| E Typografisk      | Vakrest på siden til en rett. Tallet er tydelig                      | Forskjeller må leses, ikke ses                                                     |
| F Ring             | Tett og vennlig. Ikonet er i sentrum                                 | Buer er vanskeligere å sammenligne enn lengder                                     |
| G Felles linje     | Viser spredningen i én rett på liten plass                           | Inviterer til å sammenligne helse med miljø, og ikoner kan ligge tett              |

Karakterer fra 1 til 5, der 5 er best:

|                       | 0   | A   | B   | C   | D   | E   | F   | G   | ★   |
| --------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Estetikk              | 3   | 4   | 4   | 3   | 3   | 5   | 4   | 3   | 5   |
| Forstås med en gang   | 2   | 5   | 4   | 3   | 4   | 4   | 4   | 2   | 5   |
| Presisjon             | 2   | 4   | 3   | 5   | 4   | 4   | 3   | 4   | 4   |
| Sammenligning         | 2   | 5   | 4   | 5   | 3   | 3   | 2   | 2   | 5   |
| Tilgjengelighet       | 2   | 5   | 4   | 4   | 4   | 5   | 4   | 3   | 5   |
| Plassbruk             | 5   | 4   | 3   | 4   | 2   | 4   | 4   | 3   | 4   |

## Første anbefaling: ★

Agentens forslag før Peder valgte. Beholdt for sammenligning.

Stolpen fra A, tallene i Literata fra E og grensemerkene fra C. Én form overalt, så det som læres på
kortet, gjelder på resten av siden.

| Flate                    | Anbefaling                                                                      |
| ------------------------ | ------------------------------------------------------------------------------- |
| Kort                     | Ikon, tall og tynn stolpe. To og to når kortet er smalt                         |
| Tette lister og ukemeny  | Alt på én linje, med like lange skalaer. Ingen snitt eller sum for uka          |
| Oppskrift og ingrediens  | Stort tall, ord og stolpe med små merker ved 40 og 65                           |
| «Hvorfor?»               | Samme stolpe med «Lav, Middels, God» under. Delene står etter hvor mye de trekker ned |
| Filter                   | Nøytral skala med firkantet håndtak, «Minst 60» og én strek for hver oppskrift  |

Farger: dagens skala, mørkere, så grafikken har minst 3:1 og tekst minst 4,5:1. Tallet er alltid i
vanlig tekstfarge.

### Usikkerhet

1. **Kort og lister:** «~» foran tallet når grunnlaget er svakt.
2. **Siden:** «~» og «Svakt grunnlag», og en forklaring under skårene.
3. **«Hvorfor?»:** nivået, og en setning om hva det betyr.

Foreløpige skårer mister i tillegg skårfargen. Manglende skår er stiplet, med strek i stedet for tall.
Det vises aldri som et intervall, for det har vi ikke regnet ut. I dag har 43 av 144 skårer svakt
grunnlag (23 av 36 kort har minst én). Blir det for mye, kan kortene nøye seg med de foreløpige
(«Datagrunnlag» i verkstedet).

## Hva som er prøvd

- **Automatisk:** kontrast for alle verdier 0–100, at manglende ikke blir 0, at svakt grunnlag ikke
  endrer skåren, at delene i de tenkte skårene gir summen, og at deling gir samme oppsett tilbake.
- **I nettleser (Chromium):** 320, 360, 390, 768, 1100 og 1440 px, uten farger, rødgrønn fargeblindhet,
  tastatur, opplest tekst, favoritter, lagring, kopiering, lenke og import.
- **Ikke prøvd:** ekte brukere, Safari og ekte skjermleser. «Test deg selv» i verkstedet måler tid og
  riktige svar, men tallene er bare en pekepinn for den som prøver.

Skillen «Logo Design» var ikke tilgjengelig. Geometrien i B er tegnet etter logoen i `design/`.

## Faglige spørsmål (ikke endret her)

1. En skår på 64,6 vises som 65, men regnes som middels og faller ut når filteret står på minst 65. Skal
   nivå og filter bruke det avrundede tallet?
2. «Uheldig næringsbelastning 98» betyr at retten er bra. Bør delen få et navn der høyt tall er godt?
3. Skal det finnes en grense for hvor svakt grunnlaget kan være før skåren holdes tilbake på kortene?
4. Hvilke oppskrifter er like gode i praksis? En avklart minste forskjell kan brukes i sortering (#604).

## Når en løsning er valgt

«Kopier valget til Claude» gir alle målene i klartekst og en kode. Det som skal inn i appen, er
visningen for den valgte formen, fargeskalaen og reglene for svakt grunnlag. Resten av verkstedet,
endringene i `next.config.mjs`, `layout.tsx`, `admin-auth.ts` og `usePreferences.ts` skal ikke med.
