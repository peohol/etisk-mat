# ADR 0086: «Min handleliste» – planlagte retter og utledet, kategorisortert handleliste

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0046 (innlogget brukerlag: preferanser/favoritter, minimal lagring, per-bruker-RLS),
  ADR 0021 (faktabaserte per-porsjon-mengder, ikke skårer), ADR 0078/0080 (Kassalapp-pris som
  faktatall + «typisk» kr/kg-bånd), ADR 0054 (uspesifiserte mengder), ADR 0070/0071 (publiserte
  pipeline-oppskrifter som visningsmodell)

## Kontekst

«Hva kan jeg lage?» rangerer oppskrifter etter hvor godt brukerens kurv dekker dem, og viser per
rett hvor mange prosent som er dekket og hvilke ingredienser som mangler. Repo-eier ønsket at
brukeren skal kunne planlegge retter og få en samlet handleliste over det hen mangler – sortert
etter kategori, med avkryssing for å holde oversikt i butikken og et grovt prisanslag.

Den sentrale utfordringen er overlapp: planlegger man flere retter, kan de dele ingredienser. Da
skal mengdene **summeres** på handlelista, og fjerner man én rett, skal **bare den rettens fraksjon**
trekkes fra – resten skal bli igjen.

## Beslutning

### Lagre planlagte retter, utled handlelista

Vi lagrer bevisst minimalt (som ADR 0046): én `shopping_lists`-rad per bruker med

- `plannedRecipes`: de planlagte rettene, hver med `recipeId` og `missingIngredientIds` (ingrediensene
  brukeren manglet da retten ble lagt til – det som havner på lista), og
- `checkedIngredientIds`: hvilke ingredienser brukeren har huket av som handlet.

Selve handlelista – summerte mengder, priser og kategori-gruppering – **lagres ikke**. Den utledes på
nytt fra de planlagte rettenes oppskriftsdata hver gang siden lastes (`aggregateShoppingList`, ren
funksjon). Dermed faller «fjern bare den slettede rettens fraksjon» ut gratis: kalleren utelater
simpelthen retten, og summen bygges på nytt fra de gjenværende bidragene. Ingen manuell
fraksjonsbokføring, ingen drift mellom lagret sum og virkeligheten.

`missingIngredientIds` **fryses** ved planlegging (snapshot), så lista er forutsigbar selv om kurven
endres senere; avkryssingene styres uavhengig og renses når en rett fjernes.

### Mengder og priser er faktatall, ikke skårer

Mengden per ingrediens er rettens kanoniske masse (gram), summert på tvers av retter – samme
masseoppløsning som de faktabaserte per-porsjon-tallene (ADR 0021). Ingredienser med uspesifisert
mengde (ADR 0054) listes uten mengde/pris («etter behov»). Prisanslaget bygger på Kassalapp-kiloprisen
og **samme lav–høy-bånd som ingrediensens kilopris-kort** (ADR 0080): `kr = gram/1000 × kr/kg`. Samlet
sum summerer radene som har pris; rader uten prisdata listes, men holdes utenfor summen (merket).

### Avgrensning og UI

- Funksjonen er for **innloggede** brukere (som favoritter): «Legg til i handleliste»-knappen på
  oppskriftskortene vises kun innlogget, og «Min handleliste» ligger på konto-siden.
- Knappen sitter under «x % dekket» på kortet og sender de manglende ingrediensene retten viser.
  Server-handlingen slår retten opp i appens egne, synlige oppskrifter og **saner** ingrediens-id-ene
  mot rettens faktiske ingredienser (ingen vilkårlig injeksjon), speilet fra favoritt-mønsteret.
- Avkryssing lagres optimistisk i bakgrunnen (ingen full re-render per klikk); fjerning av en rett
  revaliderer siden så lista re-utledes.

### Persistens (speiler ADR 0046)

`shopping_lists` har RLS aktivert med per-bruker-policyer (`auth.uid() = user_id`), lagt på betinget
slik at plain-Postgres-CI går grønt. `SupabaseShoppingListRepository` validerer mot `ShoppingList`
(Zod) og håndhever UUID-policy på `userId` før upsert. Raden ryddes ved kontosletting.

## Konsekvenser

- Robust overlapp-/fjerningssemantikk uten å bokføre fraksjoner, fordi lista er utledet, ikke lagret.
- Prisanslaget er like grovt som kiloprisdataene (varierer med butikk/merke/sesong) og er bevisst
  merket som anslag; det er et faktatall, ikke en prisskår (ADR 0036-ånd).
- Mengder vises i gram (kanonisk enhet) for å kunne summeres på tvers av retter som bruker ulike
  visningsenheter. En framtidig forbedring kan vise stk/fedd der det er naturlig.
- Snapshotet av manglende ingredienser betyr at lista ikke endrer seg automatisk om kurven endres
  etter planlegging; det er et bevisst valg for forutsigbarhet (brukeren styrer via legg til/fjern).
