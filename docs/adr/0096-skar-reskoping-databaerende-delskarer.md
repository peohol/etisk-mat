# ADR 0096: Re-skop skåringsformlene til de databærende delskårene

Status: akseptert
Dato: 2026-06-17

> Reviderer **ADR 0032** (helse) og **ADR 0033** (miljø) på ett punkt: hvilke delskårer som inngår i
> den AKTIVE formelen, og dermed i confidence-nevneren. Delskår-verdiene, vektratioene og
> scenariohåndteringen er uendret. Beslektet med ADR 0093/0094 («Ikke vurdert»): dette gjør at de
> skårene vi faktisk kan beregne, fremstår med en ærligere (høyere) sikkerhet.

## Kontekst

`health@1.0.0` (ADR 0032) definerte fem delskårer (30/25/15/10/20) og `environment@1.0.0` (ADR 0033)
sju (25/15/20/10/10/10/10). Noen av disse hadde ingen egnet kilde for **noen** oppskrift:

- **Helse:** matrise/prosessering (15), biotilgjengelighet/interaksjoner (10) og utfallsdata for
  matgruppen (20) – til sammen **45 av 100 vektpoeng** – var hardkodet «ikke tilgjengelig ennå».
- **Miljø:** norsk logistikk/sesong/kjølekjede (10) var hardkodet «ikke tilgjengelig ennå». (De
  øvrige seks – klima, areal, biodiversitet, vann, eutrofiering/forsuring, pesticider – har faktisk
  kilder i datasettet via Poore & Nemecek, AGRIBALYSE og DeDuCE.)

Confidence ble beregnet som `dekning × … `, der `dekning = sum av tilgjengelige delskårers vekt / 100`.
Fordi de kildeløse delskårene aldri kunne dekkes, la denne nevneren et **konstant** trekk på
confidence: en perfekt kildebelagt rett kunne aldri få helse-confidence over ~0,55, og dette trekket
var **identisk for alle oppskrifter**. Det blåste opp usikkerheten på en måte som ikke skilte
oppskrifter fra hverandre – og appens hovedpoeng er nettopp **relativ** sammenligning av oppskrifter.

Repo-eier har besluttet (2026-06-17): formlene skal bare basere seg på det vi har kilder til, og
«sikkerheten» skal uttrykke hvor sikre vi er **gitt det vi faktisk har undersøkt**. Manglende data
som gjelder alle oppskrifter likt skal ikke trekke ned sikkerheten.

## Beslutning

Bump til `health@1.1.0` / `environment@1.1.0` (og tilsvarende oppskriftsversjoner
`health-recipe@1.1.0` / `environment-recipe@1.1.0`):

1. **Fjern de kildeløse delskårene fra den aktive formelen.** Helse består nå av næringstetthet (30)
   og uheldig belastning (25); miljø av klima (25), areal (15), biodiversitet (20), vann (10),
   eutrofiering/forsuring (10) og pesticider (10). Avgrensningen er «delskårer med datagrunnlag i
   dagens datasett».
2. **Confidence-nevneren er summen av de databærende delskårenes vekt** (helse 55, miljø 90), ikke
   100. `dekning = tilgjengelig vekt / nevner`. Da måler dekning fortsatt den **oppskriftsspesifikke**
   mangelen (mangler ett miljøtall for denne retten?), men ikke den strukturelle mangelen som gjelder
   alle. Full dekning gir nå dekning = 1,0.
3. **Verdiene er uendret.** Selve skåren re-normaliseres allerede over tilgjengelige delskårer
   (`vekt_i / Σ tilgjengelig vekt`), og de fjernede delskårene var aldri tilgjengelige. Derfor endres
   ingen skår*verdi* – og alle eksisterende sammenligninger mellom oppskrifter er bevart.
4. **Transparens beholdes.** De delskårene som er tatt ut nevnes som ett samlet forbehold på skåren:
   «Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): …». Slik
   er det fortsatt tydelig hva skåren omfatter og ikke.

Faktorenes `weight` re-baseres til nevneren, så de summerer til 1,0 over de databærende delskårene.

## Konsekvenser

- Skårer vi faktisk kan beregne får en ærligere, høyere confidence. Flere går fra «Foreløpig»
  (`confidence < 0,2`, `packages/ui`) til reelle sikkerhetsbånd, uten at terskelens betydning endres.
- Ingen skår*verdi* endres; sammenligning mellom oppskrifter er uberørt.
- Velferd (`welfare@1.0.0`) og etikk (`ethics@1.0.0`) er **uendret**: velferds-rubrikkene dekker alle
  fem `wq_*`-delskårer (ingen strukturell kildeløs delskår), og etikk komponerer bare oppstrøms
  delskårer – etikk-confidence stiger automatisk fordi helse/miljø-confidence stiger.
- Når egne bevistyper for de utelatte delskårene innføres (prosessering, biotilgjengelighet,
  matgruppe-utfall; logistikk/sesong/kjølekjede), lyser de opp igjen med en ny formelversjon som
  utvider nevneren tilbake. ADR 0032/0033 beholdes som historikk for den fulle målmetodikken.
- Dokumentasjon: `docs/scoring/health-1.1.0.md`, `docs/scoring/environment-1.1.0.md`; 1.0.0-docene
  beholdes som historikk.
