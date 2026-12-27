# Fasit: ernæring over tid og sammenligning av retter

Uavhengige regneeksempler til etappe 5 og 6 i [planen for måltidsplanlegging](../../../plans/maltidsplanlegging-og-bruker-mcp.md)
(del D av [#836](https://github.com/peohol/etisk-mat/issues/836)). Regnet ut 27.12.2026 av Kunnskap fra kildetallene, uten
appens kode. Maskinlesbare verdier: [`regneeksempler.json`](regneeksempler.json). Metoden eksemplene prøver, står i
[forslag 09](../../proposals/09-ernaeringsdekning-over-tid.md). Ingen test leser filene ennå, siden funksjonen ikke finnes.

**Kilder**

- Næringstall per 100 g: Matvaretabellen, `matvaretabellen.no/api/nb/foods.json`, hentet 27.12.2026. Tallene gjelder spiselig
  vare slik den er oppført. Alle er oppført som tilberedt, unntatt tempeh, der tilberedning ikke er oppgitt. Eksemplene regner ikke koketap.
- Anbefalt inntak: Matvaretabellen, `matvaretabellen.no/api/nb/rda.json`, hentet 27.12.2026, profil «Kvinne 25–50 år».
  Fiber er nedre ende av intervallet 25–35 g, som er Helsedirektoratets minstemål for kvinner.

Mengder merket **fiktiv** er laget for eksempelet. Retter, porsjoner og datoer er alltid fiktive.

## 1. Tre middager er ikke et kosthold

En kvinne på 35 år planlegger tre middager i en uke. Resten av maten er ikke registrert.

| Middag | Spist mengde |
|---|---|
| Mandag, laks | 150 g laks, ovnsstekt (04.342), 200 g kokt potet (06.262), 150 g kokt brokkoli (06.725) |
| Onsdag, linser | 200 g grønne linser, kokt (06.105), 180 g basmatiris, kokt (05.337), 100 g kokt brokkoli (06.725) |
| Fredag, torsk | 150 g torsk, ovnsstekt (04.345), 200 g kokt potet (06.262), 100 g kokt brokkoli (06.725) |

Eksempel på en linje: 150 g laks ÷ 100 × 6,1 µg vitamin D = 9,15 µg.

| Stoff | Laks | Linser | Torsk | Sum | Anbefalt per dag | Anbefalt per uke (× 7) | Bidrag til uka |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fiber, g | 7,00 | 20,36 | 6,00 | 33,36 | 25 | 175 | 19,1 % |
| Jern, mg | 2,65 | 5,48 | 2,25 | 10,38 | 15 | 105 | 9,9 % |
| Kalsium, mg | 92,0 | 92,8 | 80,5 | 265,3 | 950 | 6650 | 4,0 % |
| Folat, µg | 103,5 | 96,6 | 89,0 | 289,1 | 330 | 2310 | 12,5 % |
| Vitamin D, µg | 9,15 | 0,00 | 1,50 | 10,65 | 10 | 70 | 15,2 % |
| Jod, µg | 9,65 | 1,36 | 434,10 | 445,11 | 150 | 1050 | 42,4 % |

- **Riktig:** «De tre middagene gir omtrent 10 % av det som anbefales av jern for hele uka.»
- **Feil:** å dele på tre dager. Jod ville blitt 98,9 % og sett dekkende ut.
- **Feil:** «Du får for lite jern.» Frokost, lunsj og andre middager er ukjente, ikke tomme.
- Konklusjon i testen: `contribution`, aldri `reaches` eller `below`.

## 2. Et næringstall mangler

Rett: 150 g tempeh (06.685), 180 g kokt basmatiris (05.337), 150 g kokt brokkoli (06.725). Matvaretabellen har ikke jodtall
for tempeh.

| Stoff | Tempeh | Ris | Brokkoli | Resultat |
|---|---:|---:|---:|---|
| Jod, µg | mangler | 1,26 | 0,15 | **minst 1,41 µg, ufullstendig (tempeh)** |
| Jern, mg | 4,05 | 0,18 | 0,75 | 4,98 mg, komplett |
| Fiber, g | 6,00 | 0,36 | 3,00 | 9,36 g, komplett |

- «1,4 µg jod» uten forbehold er feil. Det samme er «0 fra tempeh».
- Jern og fiber skal fortsatt være komplette. Et hull i ett stoff smitter ikke over på de andre.

## 3. Rester teller dagen de spises

Linseretten fra eksempel 1 lages søndag 3. januar 2027, seks porsjoner. Én porsjon gir 5,48 mg jern.

| Hvem | Søndag 3.1. (uke 53) | Mandag 4.1. (uke 1), lunsj | Sum porsjoner |
|---|---:|---:|---:|
| Kvinne | 1 | 1 | 2 |
| Mann | 1,5 | 1 | 2,5 |
| Barn | 0,5 | 0 | 0,5 |
| **Spist** | **3** | **2** | **5** |

- Tilberedt: 6 × 5,48 = 32,88 mg jern. Spist: 5 × 5,48 = 27,40 mg. Én porsjon (5,48 mg) er rest og teller ikke for noen.
- Kvinnen får 5,48 mg i uke 53 og 5,48 mg i uke 1. Alt på søndag (10,96 mg) er feil.
- Husstanden delt likt på tre ville gitt 1,67 porsjoner hver. Det er feil for alle tre.
- Råvarene til seks porsjoner belastes beholdningen én gang, søndag.

## 4. Et komplett planlagt kosthold vurderes over uka, ikke per dag

Brukeren har bekreftet at alt av mat, drikke og tilskudd er med i sju dager, og alle tall finnes. Bakgrunnstallene er **fiktive**.

**Jod:** 100 µg hver dag, og torskemiddagen fra eksempel 1 (434,1 µg) i tillegg på fredag.
Sum 7 × 100 + 434,1 = 1134,1 µg. Snitt 162,0 µg per dag = 108 % av 150 µg. Konklusjon: `reaches`, selv om seks av sju dager ligger under.

**Jern:** 11, 14, 9, 16, 10, 12 og 13 mg. Sum 85 mg. Snitt 12,1 mg per dag = 81 % av 15 mg. Konklusjon: `below`, altså under anbefalt nivå for
planen. Teksten skal ikke si at brukeren har jernmangel eller får for lite. Anbefalt inntak ligger over det de fleste trenger.

## 5. Øvre grenser snur logikken

**Fiktivt** saltinnhold i et komplett ukeoppsett, grense 5,75 g per dag for voksne (Helsedirektoratet). Én ingrediens mangler salttall i begge tilfellene.

| Kjent salt per dag | Riktig konklusjon | Hvorfor |
|---:|---|---|
| 4,6 g | `unknown` (minst 4,6 g) | Det som mangler, kan løfte summen over grensen |
| 6,3 g | `above` | Mer salt kan bare øke summen |

Konklusjonene blir de samme med 5 g (dagens tall i appen) og 6 g (Matvaretabellen).

For anbefalt inntak er det motsatt: en ufullstendig sum over nivået er nok til `reaches`, en ufullstendig sum under gir `unknown`.

## 6. Snitt av skårer er ikke skåren for helheten

**Fiktive** retter, fiberdelen av helseskåren (`health@1.3.0`: 3 g fiber per 100 kcal gir 100 poeng).

| | Energi | Fiber | Fiber per 100 kcal | Delpoeng |
|---|---:|---:|---:|---:|
| Rett A | 200 kcal | 10 g | 5,0 g | 100 (tak) |
| Rett B | 800 kcal | 4 g | 0,5 g | 16,7 |
| Snitt av delpoengene | | | | **58,3 (feil)** |
| Begge rettene samlet | 1000 kcal | 14 g | 1,4 g | **46,7 (riktig)** |

## 7. Etikk ved siden av delene snur rekkefølgen

**Fiktive** skårer. Etikk = 100 × (H/100)^0,30 × (M/100)^0,35 × (V/100)^0,35. Brukeren ber om helse og miljø, like viktig.

| | Helse | Miljø | Dyrevelferd | Etikk | Snitt helse og miljø | Snitt helse, miljø og etikk |
|---|---:|---:|---:|---:|---:|---:|
| Rett A | 60 | 60 | 100 | 71,7 | 60,0 | **63,9** |
| Rett B | 70 | 70 | 25 | 48,8 | **70,0** | 62,9 |

B er best på det brukeren ba om. Legges etikk til, vinner A, fordi dyrevelferd kommer inn uten at brukeren har bedt om det.
Riktig svar er B, med opplysning om at B har lav dyrevelferd.
