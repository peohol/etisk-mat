# Kildevurdering og beslutning: USDA FoodData Central (`nutrition` og `density`)

> **Beslutningsprotokoll.** USDA FoodData Central er **menneskelig godkjent** som reserve for næringsinnhold når
> Matvaretabellen mangler matvaren, og som reserve for vekt når Matvaretabellen og FAO mangler den (`approved` +
> `full`, `allowedForDimensions: ["nutrition", "density"]`).

## Beslutning (protokoll)

- **Dato:** 2026-12-29, kl. 08:23 UTC.
- **Beslutningstaker:** repo-eier, på et kort i prosjektet Kunnskap (valgt: «Ja, fast ved hull»). Kortet sa at en
  annen agent kontrollerer hvert valg. Svaret er gjengitt til Dev av koordinatoren.
- **Utvidet til vekt:** 2026-12-31, kl. 22:48 UTC, av repo-eier på et kort i prosjektet Dev: «Kan USDAs vekter brukes,
  bare i disse seks rettene eller fra nå av?» (valgt: «Ja, fra nå av»).
- **Kilde-id:** `src-usda-fooddata-central`.
- **Referanse:** U.S. Department of Agriculture, Agricultural Research Service. *FoodData Central*, SR Legacy,
  april 2018. <https://fdc.nal.usda.gov/>
- **Lisens:** public domain (CC0 1.0), lest 29.12.2026 i [USDAs API-guide](https://fdc.nal.usda.gov/api-guide):
  «USDA FoodData Central data are in the public domain and they are not copyrighted. They are published under
  CC0 1.0 Universal». USDA ber om å bli oppgitt som kilde.

## Hva som brukes

Næringsinnhold per 100 g for én matvare om gangen, valgt med FDC-id. Tallene leses fra en lagret kopi av
CSV-pakken. Regler for valg, omregning og sikkerhet står i
[ADR 20261229-364k](../../adr/20261229-364k-naering-fra-usda-nar-matvaretabellen-mangler-matvaren.md).

Vekten av én cup eller ett stykk av en vare, når Matvaretabellen og FAO mangler den. Koblingene velges for hånd og ligger i
koden, med FDC-id. Reglene står i [ADR 20261231-d6v7](../../adr/20261231-d6v7-usda-som-reserve-for-vekt.md).

## Forbehold

- Amerikanske varer. Mel, frokostblandinger, melk og margarin er ofte beriket, og ferdige sauser kan ha andre
  oppskrifter enn norske.
- Tallene er fra 2018 eller tidligere.
- Bare næring og vekt. Spiselig andel og andre opplysninger hos USDA er ikke godkjent.
- Vekten av en liten agurk (158 g) gjelder skrelt agurk. USDA har ingen liten agurk med skall, så tallet er heller lavt
  enn høyt.
- Amerikanske stykker kan være større enn norske. Matvaretabellens vekt gjelder derfor når oppskriften ikke sier noe om
  størrelsen.
- `src-usda-canned-ripe-olives` er en egen, eldre godkjenning av en annen USDA-standard, bare for avrent vekt.

## Importen

`FoodData_Central_sr_legacy_food_csv_2018-04.zip` ble hentet fra
[nedlastingssiden](https://fdc.nal.usda.gov/download-datasets/) 29.12.2026. Filformatet, enhetene og kodene stemte
med det importen krever, blant annet 2000 (sukker i alt, g), 1062 (energi, kJ) og 1093 (natrium, mg). Alle tallene
i kopien er sammenlignet med CSV-filene med et eget skript, uten avvik.

Av 7793 matvarer er 5099 med. 847 er ferdigmat, barnemat og restaurantmat. 1847 mangler et tall vi krever av
Matvaretabellen, oftest sukker (1702). Mange av dem er rå grønnsaker, lam, vilt og fisk. De kan ikke velges, fordi et
tall som mangler, aldri regnes som 0.
