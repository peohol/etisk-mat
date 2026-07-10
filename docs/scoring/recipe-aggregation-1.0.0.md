# Oppskriftsskårer `*-recipe@1.0.0` (rett-nivå)

> **Status (helse/miljø):** GJELDENDE. **Status (dyrevelferd/etikk): UTDATERT** – erstattet av
> `welfare-recipe@2.0.0` / `ethics-recipe@2.0.0`, se
> [`recipe-aggregation-2.0.0.md`](recipe-aggregation-2.0.0.md) og ADR 0175. Dette dokumentet beholdes som
> historikk. Beskrivelsene under av «massevektet over animalske ingredienser», `not_applicable` for planter
> og egen planteformel for etikk gjelder IKKE lenger på oppskriftsnivå (den kalorivektede modellen gir
> plantebaserte retter dyrevelferd 100 og bruker samme etikkformel 0,30/0,35/0,35 for alle retter).
>
> Opprinnelig: GODKJENT (repo-eier, forslag 05), implementert som `recipeScoresV1` (nå fjernet). Se
> ADR 0037 og `proposals/05-oppskriftsaggregering.md`.

## Vedtatte prinsipper

1. **Dimensjonsspesifikk aggregering fra underliggende data** – aldri naivt snitt av ferdige
   ingrediensskårer (godkjent som foreslått).
2. **Rå råvarer + tilberedningsforbehold:** beregningen tar utgangspunkt i rå råvarer. Alle
   helseskårer bærer et standard forbehold om at den ferdig tilberedte retten kan avvike
   (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling).
   Tilberedningskorreksjon via agentvurdering er fremtidig arbeid.
3. **Publisert grunnlag er per 100 g** (avklart valg): porsjonsstørrelse er forfatterdefinert og
   derfor urettferdig som sammenligningsgrunnlag. Per-porsjon-fakta (kcal, CO₂e, pris) beholdes som
   tilleggsinformasjon.
4. **Ingen tilbakeholdelse:** manglende skåringsdata holder ALDRI oppskriften tilbake. Retten vises;
   manglende data signaliseres med null-skår/lav confidence og tydelige caveats.

## Aggregering per dimensjon

| Dimensjon | Metode | Versjon |
| --- | --- | --- |
| Helse | Σ næringsstoff (masse-vektet) → rettens næringsprofil per 100 g → samme delskår-avbildninger som `health@1.0.0` | `health-recipe@1.0.0` |
| Miljø | Massevektet intensitet per kg per indikator (Σ intensitet × masse / Σ dekket masse) → samme avbildninger som `environment@1.0.0`; konservativt scenario per ingrediens | `environment-recipe@1.0.0` |
| Dyrevelferd | Massevektet `welfare@1.0.0` over rettens ANIMALSKE ingredienser MED velferdsdata (intensiv størrelse); `not_applicable` uten animalske; «Ikke vurdert» når animalske finnes men ingen har data (ADR 0135) | `welfare-recipe@1.1.0` |
| Etikk | Vedtatt geometri/caps (`composeEthics`, identisk med ingrediensnivået) over rettens helse/miljø/velferd; kritiske velferdsflagg → `ethicsVetoes` (publiserings-gaten); uvurdert dyrevelferd → helse+miljø med senket confidence, ingen velferds-cap (ADR 0135) | `ethics-recipe@1.1.0` |

Avbildningene deles bokstavelig med ingrediensnivået (eksportert fra `healthV1`/`environmentV1`/
`ethicsV1`), så formlene ikke kan drifte fra hverandre.

## Viktige detaljer

- **Dekket masse, ikke antatt null:** per næringsstoff/indikator normaliseres rettens profil mot
  massen som faktisk har bevis. En linje uten bevis fortynner ikke verdien som om den bidro med null
  – den senker i stedet confidence (og gir caveat).
- **Confidence:** delskår-dekning × bevis-confidence × massedekning (og scenariosamsvar for miljø);
  velferd bruker massevektet ingrediens-confidence. Som ellers: lav dekning → lav confidence.
- **Belastnings-kravet arves:** rettens «uheldig belastning» krever komplett negativt sett
  (salt/sukker/mettet fett) i rettens profil, som på ingrediensnivå.
- **Streng fiskemodell arves:** velferd per ingrediens beregnes med `welfare@1.0.0`, inkludert lav
  antakelse for fisk uten data.
- **Uvurdert dyrevelferd er ikke en dårlig skår (ADR 0135):** en animalsk ingrediens UTEN skårbar
  velferdsdata (f.eks. norsk meieri som venter på manuell velferdsvurdering) holdes UTENFOR rettens
  velferdsskår – ikke som en gulv-verdi (1/100) i snittet. Fisk er unntaket: den strenge føre-var-
  modellen er en bevisst vurdering, ikke et datahull, og skåres alltid. Har INGEN animalsk ingrediens
  velferdsdata, er rettens dyrevelferd «Ikke vurdert» (egen tilstand), og etikken regnes fra helse+miljø
  med senket confidence – den tidligere gulv-verdien som utløste velferds-cap brukes ikke lenger, så
  etikken blir ikke kunstig lav. `missing_welfare`-detektoren flagger fortsatt hullet for review.
- `null`-skår betyr «ikke vurdert» (ingen bevis brukt); en `Score` med lav confidence betyr «vurdert
  på tynt grunnlag». Etikk krever rettens helse + miljø (`ethicsUnavailableReason` ellers).

## Forhold til eldre aggregeringer

`health-recipe@0.2.1` (massevektet snitt av `health@0.2.0`-skårer) og placeholder-`scoreRecipe`
består inntil web-appen er migrert; nye konsumenter skal bruke `recipeScoresV1`.

## Gjenstår

- Migrere web-appens oppskriftsvisning til `recipeScoresV1`.
- Tilberedningskorreksjon via agentvurdering (med egen metodikk-godkjenning).
- Spiselig andel (skall/bein) i masse-grunnlaget.
- Pris/tilgjengelighet på rett-nivå (egne fakta-lag finnes; skår-metodikk ikke foreslått ennå).
