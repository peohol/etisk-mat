# Massen til en oppskriftslinje (recipe-mass@1.3.0)

Massen er et faktatall i gram, ikke en skår. 1.3.0 legger til hermetikk oppgitt med boksens vekt. Resten er uendret
fra [1.2.0](recipe-mass-1.2.0.md). Regelen er `lineEdibleWeight` i
[`packages/domain/src/edibleWeight.ts`](../../packages/domain/src/edibleWeight.ts).

## Formel

    oppgitt masse  = gram på linjen, eller ml × tetthet
    spiselig masse = oppgitt masse × andel uten bein, skall eller væske × andel som fester seg

Vekten er trolig med væsken når kildelinjen har en boks eller et glass med oppgitt vekt og sier at væsken helles av,
som «1 can (15 oz) black beans, drained». Da gjelder dette:

- **Andelen uten væske** kommer fra en vanlig norsk butikkvare av samme slag: avrent vekt delt på nettovekten når en
  butikk oppgir den, ellers andelen produsenten oppgir i ingredienslisten. Det er samme rekkefølge som i prisen
  ([ADR 0191](../adr/0191-avrent-andel-for-varer-i-lake.md)). Minsteverdien i USDAs standard brukes ikke her.
- **Er andelen ukjent, mangler linjen vekt.** Den regnes aldri med boksens nettovekt.
- **Er vekten på boksen alt uten væske,** som for amerikansk hermetisk sopp og oliven, er andelen 1.
- **Prisen** regnes av det som spises, fordi kiloprisen for hermetikk alt er uten væske.
- Mål av maten selv («2 cups (480 g) chickpeas, drained») og væske som er med i retten («with juice»), rettes ikke.

To agenter avgjør svaret. Den ene velger butikkvaren, og den andre kontrollerer valget.

## Eksempler, regnet for hånd

    svarte bønner: 420 × 0,61 = 256,2 g
    kikerter:      400 × 0,60 = 240 g
    sopp på boks:  280 × 1    = 280 g

## Usikkerhet

- Den norske varen er en stedfortreder for boksen i kilden. Leseren ser vekten med «ca.».
- Andelen i ingredienslisten gjelder varen slik den ble lagt i boksen. Belgvekster kan trekke til seg litt væske, så
  den faktiske vekten kan være noe høyere.
- Mais varierer mest: 82–85 % i de fleste varene og 63 % i enkelte. Spennet skal stå i begrunnelsen.
- Koden spør bare når kildelinjen har både boksens vekt og et ord for at væsken helles av. Fra
  [1.8.0](recipe-mass-1.8.0.md) kan det også stå i fremgangsmåten.

## Versjoner

- **[1.4.0](recipe-mass-1.4.0.md) (28.12.2026):** store og små stykker får kildens vekt for størrelsen.
- **1.3.0 (28.12.2026):** væsken i hermetikk trekkes fra
  ([ADR 20261228-7bss](../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md), tillegg).
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med.
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
