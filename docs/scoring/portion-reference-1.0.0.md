# Vanlige porsjoner (portion-reference@1.0.0)

Det standardporsjonen til en oppskrift kontrolleres mot ([ADR 20270101-h4x4](../adr/20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md)).
Tallene gjelder voksne og er **sammenligningsgrunnlag, ikke kostråd**. Utenfor betyr «se på den», aldri «rett den».
De inngår ikke i noen skår. Kilder, utregning og hva som er skjønn, står i
[faggrunnlaget](../plans/porsjonssystem/faggrunnlag.md). Tallene står i
[`portionReference.ts`](../../packages/domain/src/portionReference.ts), og bare repo-eier endrer dem.

## Energi

| Måltid | Referanse | Intervall |
| --- | ---: | ---: |
| Frokost | 400 kcal | 250–550 |
| Lunsj | 500 kcal | 350–700 |
| Middag | 600 kcal | 400–800 |
| Kveldsmat | 250 kcal | 150–450 |
| Mellommåltid | 200 kcal | 100–350 |

- **Et helt måltid** måles mot hele intervallet. Veier det minst 450 g, godtas det ned til 85 % av nedre grense.
- **En hovedrett som trenger tilbehør**, måles mot det som er igjen når tilbehøret er trukket fra. Nedre grense regnes bare med det
  retten må ha (`servering`), for den skal være et måltid også når det anbefalte tas bort. Øvre grense regnes med alt
  standardtilbehøret ([ADR 20270101-ws1v](../adr/20270101-ws1v-hele-maltider-tilbehor-teller-nar-maltider-sammenlignes-og-a.md)).
  Er tilbehøret ukjent, er det 45–70 % av måltidet.
- **Tilbehør, forretter og desserter** vurderes bare på vekt. Et mellommåltid måles mot hele intervallet.
- Er under 90 % av energien i retten kjent, blir den ikke vurdert.

## Ferdig vekt

Er typen rett kjent, gjelder den vanlige vekten i `DISH_WEIGHTS` (suppe 350 g, gryte 300 g, omelett 125 g og så videre),
± 50 %. Ellers gjelder gruppen:

| Retten er | Intervall |
| --- | ---: |
| Et helt måltid | 300–600 g |
| Hovedrett som trenger tilbehør | 150–450 g |
| Tilbehør | 25–200 g |
| Noe annet | 40–350 g |

Ferdig vekt er et anslag med laveste og høyeste verdi. Hele spennet må ligge utenfor før det gir et avvik.

## Én råvare

Mer enn dette per porsjon tyder på feil mengde eller feil antall: tørr pasta 110 g, tørr ris 85 g, rå laks 260 g, annen rå
fisk 400 g og rått kjøtt 300 g.

## Regneeksempler

- Spagetti med laks: 2593 kcal på 2 porsjoner er 1297 kcal, over 800. På 4 er det 648, innenfor.
- Italiensk kyllinggryte: ris er 160 g × 111 kcal / 100 g = 178 kcal. Da er det plass til 222–622 kcal i retten, og 368 er
  innenfor.
- Ovnsbakt torsk, 800 kcal, med ris (178 kcal) og anbefalt brokkoli (26 kcal): plassen er 400 − 178 = 222 til 800 − 204 = 596 kcal.
  4 porsjoner gir 200, og 3 gir 267. Det blir 3.
- Ris med svarte bønner: 2 porsjoner på 400–425 g gir 314 kcal, under 400. Vekten er under 450 g, så grensen senkes ikke.
  Én porsjon ville veid over 800 g, så avviket er godtatt med begrunnelse.

## Nye oppskrifter

En agent vurderer porsjonen i agentkøen, og en annen kontrollerer (`set_portions`, [agent-API-et](../runbooks/agent-api.md)).
Oppskriften publiseres ikke før det er gjort. Koden håndhever punkt 1–3.

1. **Er kildens antall innenfor, skal det stå,** også når et annet antall ligger nærmere midten.
   Oppgir kilden et intervall, er kildens antall midten, rundet opp: 4–6 er 5. Linsesuppe til fire, 450 g
   per person, trenger brød og er innenfor: fire.
2. **Er det utenfor, velges nærmeste hele antall som er innenfor.** Spagetti med laks går fra to til fire.
3. **Finnes det ikke noe slikt antall, går de øvre grensene foran:** det nærmeste antallet som ikke er for mye, med færrest
   avvik under de nedre. Avviket godtas ved navn med en begrunnelse. Ris med svarte bønner går fra fire til to.
4. **Oppgir kilden enheter** («12–14 pannekaker») eller ingenting, velges et antall som passer med hele enheter.
5. Ved tvil står kildens antall.
