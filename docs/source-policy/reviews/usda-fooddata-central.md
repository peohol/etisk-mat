# Kildevurdering og beslutning: USDA FoodData Central (`nutrition`)

> **Beslutningsprotokoll.** USDA FoodData Central er **menneskelig godkjent** som reserve for næringsinnhold når
> Matvaretabellen mangler matvaren (`approved` + `full`, `allowedForDimensions: ["nutrition"]`).

## Beslutning (protokoll)

- **Dato:** 2026-12-29, kl. 08:23 UTC.
- **Beslutningstaker:** repo-eier, på et kort i prosjektet Kunnskap (valgt: «Ja, fast ved hull»). Kortet sa at en
  annen agent kontrollerer hvert valg. Svaret er gjengitt til Dev av koordinatoren.
- **Kilde-id:** `src-usda-fooddata-central`.
- **Referanse:** U.S. Department of Agriculture, Agricultural Research Service. *FoodData Central*, SR Legacy,
  april 2018. <https://fdc.nal.usda.gov/>
- **Lisens:** public domain (CC0 1.0). USDA ber om å bli oppgitt som kilde.

## Hva som brukes

Næringsinnhold per 100 g for én matvare om gangen, valgt med FDC-id. Tallene leses fra en lagret kopi av
CSV-pakken. Regler for valg, omregning og sikkerhet står i
[ADR 20261229-364k](../../adr/20261229-364k-naering-fra-usda-nar-matvaretabellen-mangler-matvaren.md).

## Forbehold

- Amerikanske varer. Mel, frokostblandinger, melk og margarin er ofte beriket, og ferdige sauser kan ha andre
  oppskrifter enn norske.
- Tallene er fra 2018 eller tidligere.
- Bare næring. Vekt per mål, spiselig andel og andre opplysninger hos USDA er ikke godkjent.
- `src-usda-canned-ripe-olives` er en egen, eldre godkjenning av en annen USDA-standard, bare for avrent vekt.

## Gjenstår

- Lisensteksten og filformatet bekreftes hos USDA når CSV-pakken hentes. Nettstedet var ikke åpnet i
  arbeidsmiljøet da dette ble skrevet.
