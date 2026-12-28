# Italiensk kyllinggryte med tomat og sopp

Utregning til [`italiensk-kyllinggryte-med-tomat-og-sopp.json`](italiensk-kyllinggryte-med-tomat-og-sopp.json), regnet av Kunnskap 28.12.2026 fra kildetallene
før appens resultat ble sammenlignet (#857). Tallene gjelder 4 porsjoner; hver verdi med kilde står i JSON-fila.

| Linje | Gram | kcal | Protein (g) | Salt (g) | kg CO2e | Pris (kr) |
|---|---|---|---|---|---|---|
| lok | 198,0 | 59,4 | 1,98 | 0,000 | 0,0990 | 7,35 |
| kylling | 999,0 | 1068,9 | 199,80 | 1,998 | 9,8601 | 173,90 |
| hermetiske-tomater | 400,0 | 84,0 | 3,20 | 0,400 | 0,8360 | 16,31 |
| tomatpure | 155,0 | 130,2 | 7,44 | 1,550 | 0,3240 | 10,96 |
| hermetisk-sopp | 280,0 | 64,4 | 9,52 | 0,000 | 0,1484 | 24,30 |
| laurbaerblad | uten vekt | | | | | |
| salt | 6,5 | 0,0 | 0,00 | 6,389 | ikke aktuelt | 0,11 |
| pepper | 0,8 | 2,1 | 0,08 | 0,001 | ikke aktuelt | 0,46 |
| hvitlokspulver | 0,4 | 1,4 | 0,07 | 0,001 | 0,0007 | 0,26 |
| oregano | 1,0 | 2,5 | 0,09 | 0,001 | ikke aktuelt | 1,58 |
| torket-basilikum | 0,5 | 1,2 | 0,12 | 0,001 | ikke aktuelt | mangler |
| hvitvin | 60,0 | 41,4 | 0,06 | 0,000 | 0,1074 | 11,40 |
| sukkerkulor | 2,9 | ikke aktuelt | ikke aktuelt | ikke aktuelt | 0,0052 | 1,02 |
| sukker | 4,5 | 18,0 | 0,00 | 0,000 | 0,0034 | 0,17 |
| **Per porsjon** | 527,1 | 368,4 | 55,59 | 2,585 | 2,8460 | 61,95 |

Prisspenn per porsjon: 57,12–85,40 kr.

## Merknader

- Masse per porsjon: 527 g, uten laurbærbladet.
- Kylling: oppskriften oppgir vekt med bein. Næring og klima regnes av spiselig del (999 g), prisen av det man kjøper. Kyllingen selges med skinn, og beinet er det samme med og uten: 1350 g × 26 % bein ÷ 22 % bein = ca. 1,60 kg (Matvaretabellen 03.332 og 03.225, #886). Andelene er avrundet til hele prosent, så kjøpt vekt er omtrentlig.
- Prisen på kyllingen ble rettet fra 147,15 til 173,90 kr da regelen for skinn kom (#886). Regnestykket er kontrollert av Kunnskap i saken.
- Klima for kylling: Poore & Nemecek gjelder kjøtt uten bein, så tallet ganges med spiselig del.
- Salt, pepper, oregano, tørket basilikum og laurbærblad har ikke klimatall; det er «ikke aktuelt» for salt og tørket krydder (regel a76136bb).
- Sukkerkulør: næring er «ikke aktuelt» i smaksmengder (regel efd46982). Vekten er lånt fra soyasaus.
- Hermetisk sopp: klimatallet er for grønnsaker generelt og er trolig for lavt for sopp. Prisen er per kilo sopp uten væske.
- Tørket basilikum: egen ingrediens siden 28.12.2026 (#887). Før ble linjen regnet som fersk basilikum (0,125 g). Klima er «ikke aktuelt», og prisen mangler til den er valgt.
- Hvitvin: næringen gjelder vanlig vin med alkohol. Alkoholen koker delvis bort, så energien er litt for høy. Prisen gjelder alkoholfri vin og er justert fra mai til november 2026 med SSBs prisindeks.
- Hvitløkspulver: fasiten brukte først skjemålet i Matvaretabellen (1 ts = 4 g). Etter reglene i README går FAO-tettheten foran, så linjen ble rettet fra 1 g til 0,4 g etter sammenligningen med appen.
- Fullstendighet: næring og pris er delsummer fordi laurbærbladet mangler vekt og tørket basilikum mangler pris. Klima er fullstendig.
