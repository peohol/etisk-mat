import { PORTION_REFERENCE_VERSION } from "@etisk-mat/domain";

/**
 * Versjonerte skåringsformler.
 *
 * Ikke-forhandlelig: ALLE skåringsformler skal være versjonerte. Når en formel endres, bump
 * versjonen og dokumentér i docs/scoring/. Pensjonerte versjoner (placeholderne og de heuristiske
 * health@0.x/health-recipe@0.x) er fjernet fra koden, men dokumentasjonen deres beholdes som
 * historikk i docs/scoring/.
 */
export const FORMULA_VERSIONS = {
  /**
   * Helseskår, ingrediensnivå. RE-SKOPET i 1.1.0 (ADR 0096): formelen består nå KUN av delskårene
   * med datagrunnlag i dag – næringstetthet (30) og uheldig belastning (25). De tre delskårene uten
   * egnet kilde (matrise/prosessering, biotilgjengelighet, utfallsdata) er tatt UT av den aktive
   * formelen; de manglet for ALLE oppskrifter likt og blåste opp usikkerheten kunstig. Delskår-
   * verdiene/vektene er uendret fra 1.0.0 (samme re-normalisering), så skår*verdiene* og dermed
   * sammenligninger er bevart. Det er bare confidence-nevneren som nå er de databærende delskårene
   * (55), ikke 100. Se docs/scoring/health-1.1.0.md (1.0.0/0032 beholdt som historikk).
   */
  healthV1: "health@1.1.0",
  /**
   * Helseskår, ingrediensnivå, UTVIDET nutrient-profiling-modell (ADR 0100). Bygger videre på den
   * re-skopede 1.1.0 og legger til energitetthet, bedre karbohydrat-/fettkvalitet, tilsatt sukker
   * skilt fra totalt sukker (proxy med lavere confidence når tilsatt mangler), protein per energi og
   * en strukturert mikronæringsmodell. Tre databærende delskårer (A gunstig næringstetthet 35, B
   * uheldig belastning 35, C makroprofil 20) + 10 reserverte/ikke-implementerte vektpoeng; nevneren
   * for dekning/confidence er de 90 databærende (samme mønster som 1.1.0). BEVISST utenfor: matrise/
   * prosessering, biotilgjengelighet, epidemiologiske matgruppeutfall. KALIBRERT i 1.2.1 (ADR 0101):
   * de foreløpige tersklene er nå forankret i kildebelagte referanser (EU-ernæringspåstander,
   * FSA-trafikklys, WCRF, Helsedir/NNR 2023), sanity-sjekket mot Matvaretabellen-korpuset. Strukturen
   * (delskårer/vekter/confidence-nevner) er uendret fra 1.2.0; bare terskelkonstantene er endret.
   * Fortsatt heuristisk – ikke en validert medisinsk helsevurdering. Se docs/scoring/health-1.2.1.md
   * (1.2.0 beholdt som historikk). 1.0.0/1.1.0 beholdes uendret (1.1.0 brukes som fallback for
   * ingredienser med kun grunnleggende makrodata).
   *
   * 1.3.0 (ADR 0108) tar i bruk det reserverte D-slottet med en KOSTRÅD-DREVET matgruppe-komponent
   * (vedtatt vekt 10 %): ingrediensen klassifiseres til en kostråd-matgruppe (grønt/belgvekst/fullkorn/
   * fisk/nøtter oppmuntret; rødt/bearbeidet kjøtt begrenset; resten nøytralt) og gir et samsvarssignal
   * `[1,100]`. A/B/C-tersklene er uendret (sammensetnings­skåren bevart); D legges til, så nevneren er nå
   * 100. Ortogonal til sammensetnings­modellen (salt/sukker telles ikke dobbelt). Se docs/scoring/health-1.3.0.md.
   */
  healthV2: "health@1.3.0",
  /**
   * Godkjente oppskriftsskårer (forslag 05, ADR 0037): dimensjonsspesifikk aggregering fra
   * underliggende data, publisert per 100 g (vedtatt grunnlag). Helse fra rettens næringsprofil;
   * miljø fra massevektet intensitet; dyrevelferd massevektet over animalske ingredienser;
   * etikk via vedtatt geometri/caps over rettens delskårer. Helse-/miljø-aggregeringen følger den
   * re-skopede 1.1.0-strukturen (ADR 0096): bare databærende delskårer inngår i confidence-nevneren.
   */
  healthRecipeV1: "health-recipe@1.1.0",
  /**
   * Oppskriftens helseskår, UTVIDET nutrient-profiling-modell (ADR 0100). Beregnes fra rettens
   * massevektede næringsprofil (aldri naivt snitt av ingrediensskårer) gjennom de SAMME
   * delskår-avbildningene som `health@1.2.1`, med per-porsjon-salt der porsjonsgrunnlag finnes.
   * Manglende masse/næringsdata senker confidence og forklares; retten holdes aldri tilbake. Arver
   * 1.2.1-kalibreringen av tersklene (ADR 0101). `health-recipe@1.1.0` beholdes uendret som egen versjon.
   *
   * 1.3.0 (ADR 0108) legger til den kostråd-drevne matgruppe-komponenten (D, 10 %), MASSEVEKTET over
   * rettens ingredienser (prinsipp 8 – aldri naivt snitt), gjennom de samme D-avbildningene som
   * ingrediensnivået. Se docs/scoring/health-1.3.0.md.
   */
  healthRecipeV2: "health-recipe@1.3.0",
  environmentRecipeV1: "environment-recipe@1.1.0",
  /**
   * Rettens dyrevelferdsskår, KALORIVEKTET POTENSMIDDEL (ADR 0175). Erstatter den massevektede
   * `welfare-recipe@1.1.0`-modellen (som normaliserte bare over animalske ingredienser). Nå:
   *  - En helt plantebasert rett får en FAKTISK vurdert skår på 100 (ikke `not_applicable`).
   *  - Animalske ingredienser trekker ned etter sin andel av rettens TOTALE kalorier (ikke bare andel av
   *    animalsk masse): V = 100 × (Σ cᵢ·qᵢ / Σ cᵢ)², der cᵢ er kaloribidraget og qᵢ = √(vᵢ/100) for
   *    animalske linjer, 1 for plantelinjer. Potensmiddel med r = 0,5 straffer lave delskårer mer enn et
   *    aritmetisk snitt, men mildere enn et uvektet produkt.
   *  - Ingen egen ingrediensantallsstraff: resultatet er invariant om én linje deles i flere identiske.
   *  - Manglende data tolkes ALDRI som perfekt velferd: en animalsk ingrediens uten velferdsdata (og som
   *    ikke er fisk) eller uten kaloridata gir «Ikke vurdert» (egen tilstand med ingrediens-id-er), aldri
   *    en tallverdi. Fisk skåres fortsatt alltid (streng føre-var-modell = vurdering, ikke datahull).
   * Ingrediensnivåets `welfare@1.0.0` er UENDRET. Se docs/scoring/recipe-aggregation-2.0.0.md.
   *
   * 2.1.0 (#756): mangler en animalsk ingrediens velferdsdata, men har kjente kalorier, får retten likevel
   * skår: uten ingrediensen når utslaget er lite selv i verste fall, ellers med en skår lånt fra lignende
   * dyr. Retter uten slike hull får samme skår som i 2.0.0. Se docs/scoring/welfare-recipe-2.1.0.md.
   */
  welfareRecipeV2: "welfare-recipe@2.1.0",
  /**
   * Rettens etikkskår, FELLES formel for ALLE oppskrifter (ADR 0175): geometrisk middel av helse/miljø/
   * dyrevelferd med eksponentene 0,30/0,35/0,35 – også for veganske retter (der V = 100, så
   * dyrevelferdsleddet blir 1). Den gamle planteformelen (0,50/0,50 uten dyrevelferd) brukes IKKE lenger
   * på oppskriftsnivå. Cap-/veto-reglene er videreført (dyrevelferd < 20 → tak 25; miljø < 15 → tak 30;
   * kritiske velferdsflagg → etisk veto knyttet til ingrediens-id). Har en animalsk rett UVURDERT
   * dyrevelferd, får den INGEN endelig etikkskår (null med forklaring) – den gamle planteformelen brukes
   * aldri som nødløsning. Skåren komponerer `health.value`/`welfare.value` direkte, så re-kalibrering av
   * helse-/velferds-inndata endrer etikkverdien (samme inndata-avhengighet som før). Ingrediensnivåets
   * `ethics@1.0.0` (`composeEthics`) er UENDRET. Se docs/scoring/recipe-aggregation-2.0.0.md.
   */
  ethicsRecipeV2: "ethics-recipe@2.0.0",
  /**
   * Godkjent velferdsrubrikk: avbilder rådata (sjøfasedødelighet m.m.) → `wq_*`-delskårer for
   * oppdrettsfisk. Konservativ (streng fiskemodell). Se docs/scoring/welfare-rubric-0.1.0.md og
   * ADR 0038. Mater `welfare@1.0.0`.
   */
  welfareRubric: "welfare-rubric@0.1.0",
  /**
   * Velferdsrubrikk for verpehøns (egg): avbilder norske, kildebelagte velferdsfakta (bur-forbud,
   * DVP, fjørfehelse) til wq_*-delskårene. Foreløpig/konservativ – kvalitativt forankret (Animalia
   * beregner ikke verpehøne-dødelighet). Se ADR 0041. Mater `welfare@1.0.0`.
   */
  welfareRubricHen: "welfare-rubric-hen@0.1.0",
  /**
   * Velferdsrubrikk for melkeku (meieri): avbilder norske, kildebelagte velferdsfakta (løsdriftskrav,
   * beite-/mosjonskrav, dyrevelferdsprogram storfe, svært god dyrehelse/lavt legemiddelforbruk) til
   * wq_*-delskårene. Foreløpig/konservativ – kvalitativt forankret (ingen ren dødelighetsanker, som
   * verpehøns). Tidlig ku-/kalv-separasjon er en kjent melkebruksvelferd-bekymring som trekker ned.
   * Se ADR 0075. Mater `welfare@1.0.0`.
   */
  welfareRubricCattle: "welfare-rubric-cattle@0.1.0",
  /**
   * Velferdsrubrikk for sau/lam (kjøtt): avbilder norske, kildebelagte velferdsfakta til wq_*-
   * delskårene. Anker: omfattende utmarksbeite store deler av beitesesongen (sterk bevegelsesfrihet/
   * naturlig atferd), forskrift om hold av småfe (vinteroppstalling), dyrevelferdsprogram for sau, og
   * svært god norsk småfehelse/lavt legemiddelforbruk. Forbehold som trekker ned: rovvilttap og
   * lammedødelighet på utmark + mindre individtilsyn. Kvalitativt forankret/konservativ (ingen ren
   * dødelighetsanker, som verpehøns/melkeku); lam deler rubrikken med voksen sau (samme driftssystem,
   * lam er ungdyr). Se ADR 0137. Mater `welfare@1.0.0`.
   */
  welfareRubricSheep: "welfare-rubric-sheep@0.1.0",
  /**
   * Velferdsrubrikk for geit (melkegeit/kjøtt): avbilder norske, kildebelagte velferdsfakta til wq_*-
   * delskårene. Anker: «Friskere geiter»-prosjektet (sanerte CAE/paratuberkulose/byllesjuke fra de
   * fleste norske melkegeitbesetninger → svært god geitehelse), beite-/utmarksbeite deler av året,
   * dyrevelferdsprogram. Forbehold som trekker ned: tidlig kje-separasjon i melkegeithold + avliving av
   * bukkekje (kjent velferds-/etikkbekymring som wq_* bare delvis fanger – resten hører til etikklaget,
   * som hannkyllingdestruksjon/kalveuttak). Kvalitativt forankret/konservativ. Se ADR 0137. Mater
   * `welfare@1.0.0`.
   */
  welfareRubricGoat: "welfare-rubric-goat@0.1.0",
  /**
   * Velferdsrubrikk for gris/svin (kjøtt): avbilder norske, kildebelagte velferdsfakta til wq_*-
   * delskårene. Anker: dyrevelferdsprogram for svin (forskriftsfestet 2020), forbud mot rutinemessig
   * halekupering, krav om løsdrift for purker + rotemateriale/strø, og svært god norsk svinehelse med
   * svært lavt antibiotikaforbruk (ingen salmonella). Forbehold som trekker ned: intensiv innendørs
   * oppstalling uten beite/utegang, spedgristap (smågrisdødelighet før avvenning), og CO2-bedøving ved
   * slakt. Kvalitativt forankret/konservativ (ingen ren dødelighetsanker, som verpehøns/melkeku); ligger
   * lavere enn sau/geit på miljø/atferd fordi gris i hovedsak holdes intensivt innendørs. Se ADR 0141.
   * Mater `welfare@1.0.0`.
   */
  welfareRubricPig: "welfare-rubric-pig@0.1.0",
  /**
   * Velferdsrubrikk for slaktekylling/broiler (kjøtt): avbilder norske, kildebelagte velferdsfakta til
   * wq_*-delskårene. Anker: dyrevelferdsprogram for slaktekylling (2013), daglig dødelighetsregistrering
   * og tråputehelse-scoring (fotråte), lav dødelighet (~2,6 % i 2019 – svært god vs. Europa/Nord-Amerika),
   * lavt antibiotikaforbruk (narasin utfaset 2016). Forbehold som trekker ned: raskt voksende hybrider
   * (beinhelse/hjerte-kar), svært korte liv (~30 dager), høy dyretetthet innendørs, store flokker, ingen
   * utgang og gassbedøving ved slakt. Kvalitativt forankret/konservativ; ligger lavest på atferd. Se
   * ADR 0141. Mater `welfare@1.0.0`.
   */
  welfareRubricBroiler: "welfare-rubric-broiler@0.1.0",
  /**
   * Velferdsrubrikk for kalkun/slaktekalkun (kjøtt): avbilder norske, kildebelagte velferdsfakta til
   * wq_*-delskårene. Anker: eget dyrevelferdsprogram for slaktekalkun (obligatorisk >200 dyr siden 2017,
   * forskrift om hold av høns og kalkun), daglig dødelighets-/tråputehelse-registrering, min. to
   * veterinærbesøk/år, lavt antibiotikaforbruk. Forbehold som trekker ned: høyere dødelighet (~5 %) enn
   * slaktekylling, hurtigvoksende og svært store fugler (beinhelse-belastning), høy dyretetthet innendørs,
   * ingen utegang og gassbedøving ved slakt. Kvalitativt forankret/konservativ; ligger som slaktekylling,
   * men lavere på helse pga. høyere dødelighet. Se ADR 0151. Mater `welfare@1.0.0`.
   */
  welfareRubricTurkey: "welfare-rubric-turkey@0.1.0",
  /**
   * Velferdsrubrikk for and (andekjøtt): avbilder norske, kildebelagte velferdsfakta til wq_*-
   * delskårene. Anker: generelt god norsk fjørfehelse/lavt antibiotikaforbruk. VIKTIGE forbehold som
   * trekker ned: INGEN artsspesifikk forskrift og INGET dyrevelferdsprogram (kun generell dyrevelferdslov
   * + produksjonsdyrforskrift), ingen krav om vann å svømme/bade i (en vannfugl nektes en fundamental
   * naturlig atferd), ingen tetthetskrav, kort liv (slakt ~7 uker) og ingen utegang. Kvalitativt
   * forankret/konservativ; ligger bevisst LAVEST av fjørferubrikkene (ingen program-bonus). En valgfri
   * badevann/utegang-bryter løfter miljø/atferd der det er dokumentert. Se ADR 0151. Mater `welfare@1.0.0`.
   */
  welfareRubricDuck: "welfare-rubric-duck@0.1.0",
  /**
   * Velferdsrubrikk for storfe til kjøtt. Egen rubrikk fordi over halve kjøttvekten kommer fra okser, som er
   * unntatt beitekravet og kan stå på drenerende gulv. Delskårene er godkjent av repo-eier 26.12.2026. Melk
   * og meieri bruker `welfareRubricCattle`. Se docs/scoring/welfare-rubric-beef-0.1.0.md og
   * ADR 20261226-rch8. Mater `welfare@1.0.0`.
   */
  welfareRubricBeef: "welfare-rubric-beef@0.1.0",
  /**
   * Velferdsrubrikk for villfanget fisk: et fritt liv i havet, men en hard fangst der fisken sjelden bedøves.
   * Se docs/scoring/welfare-rubric-wild-fish-0.1.0.md. Mater `welfare@1.0.0`.
   */
  welfareRubricWildFish: "welfare-rubric-wild-fish@0.1.0",
  /**
   * Avskogings-/biodiversitetsrubrikk: avbilder en råvares DeDuCE-dokumenterte avskogingsrisiko til en
   * biodiversitets-delskårverdi [0,100]. Risikoflagg, ikke per-kg-mål. Se ADR 0044. Mater
   * `environment@1.0.0`.
   */
  deforestationRisk: "deforestation-risk@0.1.0",
  /**
   * Miljøskår, ingrediensnivå. RE-SKOPET i 1.1.0 (ADR 0096): formelen består nå av de SEKS delskårene
   * med datagrunnlag i dag – klima (25), areal (15), biodiversitet/avskoging (20), vann (10),
   * eutrofiering/forsuring (10) og pesticider/økotoksisitet (10). Den siste delskåren (norsk
   * logistikk/sesong/kjølekjede) hadde ingen egnet kilde for noen oppskrift og er tatt UT av den
   * aktive formelen. Delskår-verdiene/vektene og scenariohåndteringen er uendret fra 1.0.0, så
   * skår*verdiene* er bevart; confidence-nevneren er nå de databærende delskårene (90), ikke 100.
   * Se docs/scoring/environment-1.1.0.md (1.0.0/0033 beholdt som historikk).
   */
  environmentV1: "environment@1.1.0",
  /**
   * Godkjent målmetodikk for dyrevelferd: Welfare Quality-strukturen (15/20/30/20/15), planter =
   * not_applicable, streng lav-antakelse for fisk ved manglende data. Se docs/scoring/welfare-1.0.0.md
   * og ADR 0034.
   */
  welfareV1: "welfare@1.0.0",
  /**
   * Dyrevelferd for en sammensatt vare med dokumentert animalsk andel av kaloriene, som majones (#756):
   * dyrets `welfare@1.0.0`-skår veid mot planteråvarene med samme potensmiddel som en rett. Se
   * docs/scoring/welfare-recipe-2.1.0.md.
   */
  welfareCompositeV1: "welfare-composite@1.0.0",
  /**
   * Godkjent målmetodikk for etikk: vektet geometrisk middel av helse/miljø/dyrevelferd med
   * eksponentene 0.30/0.35/0.35 (0.50/0.50 uten dyrevelferd) + cap-/veto-regler. Se
   * docs/scoring/ethics-1.0.0.md og ADR 0035.
   */
  ethicsV1: "ethics@1.0.0",
  /**
   * Kostnad per porsjon (faktatall, ikke en skår). 1.1.0 (issue #645) regner med pris per spiselig kilo: en
   * hel butikkvare deles på matvarens spiselige andel. Før det var regelen uversjonert (1.0.0).
   * 1.2.0 justerer butikkpriser over 90 døgn med SSBs prisindeks og bruker ikke priser over tre år.
   * 1.3.0 (#868) priser vekten man kjøper når oppskriften oppgir den med bein eller skall. 1.4.0 (#886)
   * regner med skinnet når kjøttet er uten skinn, men selges med. 1.5.0 (#869) regner prisen av all
   * paneringen oppskriften oppgir, også det som ikke spises. 1.6.0 (ADR 20261231-d6v7) trekker ikke fra
   * skallet på en vare som veies og spises med det (bakepotet). Se docs/scoring/recipe-price-1.6.0.md.
   */
  recipePrice: "recipe-price@1.6.0",
  /**
   * Sorteringen «Mest for pengene»: vektet geometrisk middel av etikkskåren og en prisskår som flater ut for billig mat.
   * Et sorteringstall, ikke en skår som vises. Se docs/scoring/value-for-money-1.0.0.md.
   */
  valueForMoney: "value-for-money@1.0.0",
  /**
   * Massen til en oppskriftslinje (faktatall), grunnlaget for næring, klima, dyrevelferd og etikk. 1.1.0
   * (#868) regner en vekt oppgitt med bein eller skall om til spiselig vekt. Før det var regelen uversjonert
   * (1.0.0). 1.2.0 (#869) regner bare med panering som fester seg. 1.3.0 (#910) trekker fra væsken i
   * hermetikk oppgitt med boksens vekt. 1.4.0 (#918) bruker kildens vekt for store og små stykker når
   * oppskriften oppgir størrelsen. 1.5.0 (#919) regner det som er blandet i strøet, med samme andel som
   * strøet. 1.6.0 (#932) regner ris og pasta målt ferdig kokt om til tørr vekt. 1.7.0 (ADR 20261231-d6v7)
   * bruker USDA som reserve for vekt, og egen vekt for varianter som bakepotet og makaroni. 1.8.0
   * (#1078) finner også hermetikk der bare fremgangsmåten sier at væsken helles av. 1.9.0
   * (#1121) regner ikke med kokevann som helles av. Se docs/scoring/recipe-mass-1.9.0.md.
   */
  recipeMass: "recipe-mass@1.9.0",
  /**
   * Hva en vanlig porsjon er (ADR 20270101-h4x4). Kontrollerer standardporsjonen, og inngår ikke i noen skår. Se
   * docs/scoring/portion-reference-1.0.0.md.
   */
  portionReference: PORTION_REFERENCE_VERSION,
} as const;

export type FormulaKey = keyof typeof FORMULA_VERSIONS;
