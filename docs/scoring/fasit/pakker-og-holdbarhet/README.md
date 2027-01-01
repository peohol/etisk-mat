# Fasit: åpnede pakker og holdbarhet

Tre menyer regnet for hånd av Kunnskap 01.01.2027 ([#1068](https://github.com/peohol/etisk-mat/issues/1068)), uten
appens kode. Verdiene står i [`menyer.json`](menyer.json). Rettene, pakningene og dagene er ekte.

- Mengdene er nøyaktig skalert, uten praktisk avrunding og uten at noe kan mangle. Appen kan derfor vise litt andre tall.
- Siste dag resten kan brukes, er dagen pakken ble åpnet pluss det laveste dagtallet. Den dagen er med.
- `rest` er alt som er til overs når menyen er ferdig, også det som ble for gammelt. `restVedSlutt` er bare den siste åpne pakken.

## Utregninger

**1. Kremfløte, kartong på 300 ml, 7 dager.** Spagetti med laks til 4 bruker 250 ml og gir 50 ml til overs. Krydret
tomatsuppe til 4 bruker 946 ml.

- Dag 7: 946 − 50 = 896 ml mangler, altså 3 kartonger (900 ml). Kjøpt 4 kartonger, 4 ml til overs.
- Dag 8: resten på 50 ml er for gammel. Suppen trenger 4 kartonger (1200 ml) og gir 254 ml. Kjøpt 5 kartonger,
  50 + 254 = 304 ml til overs.

**2. Tomatpuré, boks på 140 g, 3 dager.** Lasagne til 5 bruker 2 ss = 30 ml = 30 g og gir 110 g til overs. Koshary til 5
bruker 168 g.

- Dag 3: 168 − 110 = 58 g mangler, altså 1 boks. Kjøpt 2 bokser, 82 g til overs.
- Dag 4: resten på 110 g er for gammel. Koshary trenger 2 bokser (280 g) og gir 112 g. Kjøpt 3 bokser,
  110 + 112 = 222 g til overs.

**3. Kikerter, boks på 380 g (228 g avrent), 2 dager.** Andelen uten væske er 228 ÷ 380 = 0,6. Auberginepanne til 4 bruker
400 g med væske, altså 240 g avrent og 120 g til 2. Karrigryte til 5 bruker én boks, altså 228 × 2 ÷ 5 = 91,2 g til 2.

- Dag 2: 120 + 91,2 = 211,2 g. Kjøpt 1 boks, 16,8 g til overs.
- Dag 3: resten på 108 g er for gammel. Kjøpt 2 bokser, 108 + 136,8 = 244,8 g til overs.

**Ukjent holdbarhet.** Karrigryte til 2 bruker også 400 × 2 ÷ 5 = 160 ml av en boks kokosmelk. 240 ml blir til overs, men
vi har ikke noe tall for hvor lenge den holder. Appen skal derfor ikke planlegge resten, og ikke regne den som 0 dager.
