/**
 * Kuratert ingrediens→produkt-mapping for prisinnhenting fra Kassalapp.
 *
 * Disiplin (samme ånd som Matvaretabellens `matchFood`): vi PINNER et representativt RÅVARE-/
 * basisprodukt per ingrediens og GJETTER IKKE. Valgene er gjort manuelt etter å ha inspisert reelle
 * søketreff (ikke sammensatte ferdigretter, ikke premium-/økologiske ytterpunkter, ikke barnemat).
 * Hver oppføring pinner et `ean` (stabil produktidentitet) og oppgir et `search`-fallback + `match`
 * (delstreng i navnet) i tilfelle EAN-oppslaget ikke gir konverterbare treff.
 *
 * Tetthet/gram-per-stykk hentes IKKE herfra, men fra Matvaretabellen-ingrediensen i
 * innhentingsskriptet (én kilde til sannhet, jf. ADR-en). Prisene bor heller ikke her – de hentes
 * live og committes som snapshot i `fixtures/kassalapp-price-selection.json`.
 *
 * Bevisst utelatt: `ing-vann` (vann er gratis) og `ing-mvt-miso` (miso-PASTE finnes i katalogen, men
 * uten prisdata i Kassalapp per innhenting). Vi fabrikkerer ingen pris.
 *
 * NB om løse råvarer (frukt/grønt): tekstsøk rangerer pakkede/merkede varer øverst, så LØSE varer (med
 * PLU-/intern-EAN) kan være helt utenfor de første søketreffene. Pin derfor EAN-en eksplisitt – se
 * `ing-mvt-banan` (PLU-bananer), der et naivt «banan»-søk bare gir smoothies/barnemat.
 */

export interface KassalappIngredientMapping {
  /** Matvaretabellen-ingrediens-id (katalog-id i de publiserte oppskriftene). */
  ingredientId: string;
  /** Pinnet strekkode for det representative produktet (primær oppslagsnøkkel). */
  ean: string;
  /** Søkeord som fallback hvis EAN-oppslaget ikke gir konverterbare treff. */
  search: string;
  /** Delstreng (lowercase) navnet må inneholde i fallback-søket, for å unngå sammensatte treff. */
  match: string;
  /**
   * Delstrenger (lowercase) som skal EKSKLUDERES fra «typisk spenn»-grunnlaget for denne ingrediensen
   * (utover den globale økologisk/premium-lista), f.eks. former som ikke hører til. Sjelden nødvendig.
   */
  exclude?: string[];
  /** Kort begrunnelse for valget (representativt råvare-/basisprodukt). */
  note: string;
}

/** Den kuraterte mappingen for ingrediensene i de PUBLISERTE oppskriftene (minus vann/miso). */
export const KASSALAPP_INGREDIENT_MAP: readonly KassalappIngredientMapping[] = [
  {
    ingredientId: "ing-mvt-basilikum",
    ean: "7027620012001",
    search: "basilikum potte",
    match: "basilikum",
    note: "Fersk basilikum i potte (mest solgte form for fersk basilikum).",
  },
  {
    ingredientId: "ing-mvt-gulost",
    ean: "2382663900001",
    search: "gulost",
    match: "gulost original",
    note: "Synnøve Gulost Original i helstykke (~1 kg) – standard norsk gulost.",
  },
  {
    ingredientId: "ing-mvt-gulrot",
    ean: "2000559200003",
    search: "gulrot 1kg",
    match: "gulrot 1kg",
    note: "Løs gulrot i 1 kg-pose – standard råvare.",
  },
  {
    ingredientId: "ing-mvt-hermetiske-tomater",
    ean: "80042556",
    search: "knuste tomater",
    match: "knuste tomater 400g",
    note: "Mutti Knuste Tomater 400 g – standard hermetiske tomater.",
  },
  {
    ingredientId: "ing-mvt-hvetemel",
    ean: "7020650113205",
    search: "hvetemel",
    match: "hvetemel siktet 1kg",
    note: "Møllerens Hvetemel Siktet 1 kg – standard hvetemel.",
  },
  {
    ingredientId: "ing-mvt-hvitlok",
    ean: "7039281545910",
    search: "hvitløk norsk",
    match: "hvitløk",
    note: "Fersk norsk hvitløk (2 pk) – råvare, ikke hvitløkspuré/-pålegg.",
  },
  {
    ingredientId: "ing-mvt-kalrot",
    ean: "2000474700008",
    search: "kålrot",
    match: "kålrot",
    note: "Løs kålrot pr kg – standard rotgrønnsak.",
  },
  {
    ingredientId: "ing-mvt-lasagneplater",
    ean: "7035620041624",
    search: "lasagneplater",
    match: "lasagneplater 500g",
    note: "Eldorado Lasagneplater 500 g – standard tørket pasta-plater.",
  },
  {
    ingredientId: "ing-mvt-lok",
    ean: "2000435800006",
    search: "løk gul",
    match: "løk gul",
    note: "Løs gul løk pr kg (First Price) – standard råvare.",
  },
  {
    ingredientId: "ing-mvt-melk",
    ean: "7038010001918",
    search: "lettmelk",
    match: "lettmelk",
    note: "Tine Lettmelk 0,5 % 1 l – mest brukte melk.",
  },
  {
    ingredientId: "ing-mvt-muskatnott",
    ean: "7045010001220",
    search: "muskatnøtt",
    match: "muskatnøtt malt",
    note: "Hindu Muskatnøtt Malt – standard krydder.",
  },
  {
    ingredientId: "ing-mvt-olivenolje",
    ean: "7311041019801",
    search: "olivenolje",
    match: "olivenolje 1l",
    note: "First Price Olivenolje 1 l – standard olivenolje.",
  },
  {
    ingredientId: "ing-mvt-parmesan",
    ean: "8010721001509",
    search: "parmesan",
    match: "parmesan revet",
    note: "Parmareggio Parmesan Revet 12 mnd – ekte parmesan (revet, slik den brukes).",
  },
  {
    ingredientId: "ing-mvt-pastinakk",
    ean: "2000436300000",
    search: "pastinakk",
    match: "pastinakk",
    note: "Løs pastinakk pr kg – standard rotgrønnsak.",
  },
  {
    ingredientId: "ing-mvt-pepper",
    ean: "7045010001282",
    search: "sort pepper",
    match: "pepper sort malt",
    note: "Hindu Pepper Sort Malt – standard sort pepper.",
  },
  {
    ingredientId: "ing-mvt-plantebasert-middagsdeig",
    ean: "7072175110344",
    search: "plantebasert kjøttdeig",
    match: "plantebasert kjøttdeig",
    note: "Plantebasert kjøttdeig 400 g – representativ plantebasert middagsdeig.",
  },
  {
    ingredientId: "ing-mvt-potet",
    ean: "2000590600008",
    search: "potet norsk",
    match: "potet 2kg",
    note: "Norske poteter i 2 kg-pose – standard råvare.",
  },
  {
    ingredientId: "ing-mvt-rapsolje",
    ean: "7035620048883",
    search: "rapsolje",
    match: "rapsolje 1l",
    note: "Eldorado Rapsolje 1 l – standard rapsolje.",
  },
  {
    ingredientId: "ing-mvt-rode-linser",
    ean: "7072620000404",
    search: "røde linser",
    match: "røde linser 1kg",
    note: "Hasat Røde Linser 1 kg – utvetydig TØRKEDE røde linser (1 kg-pose, ikke hermetisk/våt). Oppskriften bruker linsene i «tørket»-form, så prisen må gjelde tørrvekt.",
  },
  {
    ingredientId: "ing-mvt-salt",
    ean: "5701027004198",
    search: "fint salt",
    match: "salt fint",
    note: "Jozo Salt Fint m/jod 1 kg – standard bordsalt.",
  },
  {
    ingredientId: "ing-mvt-smor",
    ean: "7038010010187",
    search: "meierismør",
    match: "meierismør 500g",
    note: "Tine Meierismør 500 g – standard smør.",
  },
  {
    ingredientId: "ing-mvt-tomatpure",
    ean: "7025110177025",
    search: "tomatpuré",
    match: "tomatpure 140g",
    note: "Coop Tomatpure 140 g – standard tomatpuré.",
  },
  {
    ingredientId: "ing-mvt-banan",
    ean: "2000401100000",
    search: "banan kg",
    match: "bananer",
    exclude: ["smoothie", "barnemat", "müsli", "grøt", "rosin", "sjalott", "tørket", "chips"],
    note: "Løse bananer per kg (PLU-vare, ~30 kr/kg). EAN pinnes fordi tekstsøk «banan» rangerer smoothies/barnemat øverst og IKKE viser de løse bananene blant de første 50 treffene.",
  },
  {
    ingredientId: "ing-mvt-avokado",
    ean: "7035620041143",
    search: "avokado",
    match: "avokado",
    exclude: ["økologisk", "olje", "pålegg", "squash", "terninger", "smoothie", "barnemat"],
    note: "Avokado i skiver 300 g (Eldorado) – konvensjonell avokado med ren vekt. Kassalapp fører ingen ren løs/hel avokado per kg; dette er nærmeste råvarepris.",
  },
  {
    ingredientId: "ing-mvt-jalape-o",
    ean: "8410076460721",
    search: "jalapenos",
    match: "jalapenos",
    exclude: ["skinke", "ost", "chips", "high five", "spicy"],
    note: "Jalapeños på glass 250 g (Old El Paso) – Kassalapp fører ingen fersk jalapeño; glasset er nærmeste råvare.",
  },
  {
    ingredientId: "ing-mvt-koriander",
    ean: "7031540002134",
    search: "koriander potte",
    match: "koriander",
    note: "Fersk koriander i potte (Gartner) – standard form for fersk koriander.",
  },
  {
    ingredientId: "ing-mvt-natron",
    ean: "5701073066225",
    search: "natron",
    match: "natron",
    exclude: ["rengjøring"],
    note: "Natron 100 g (Dr. Oetker) – standard bakenatron (matkvalitet, ikke rengjøringsnatron).",
  },
  {
    ingredientId: "ing-mvt-persille",
    ean: "7031540000475",
    search: "persille potte",
    match: "persille",
    note: "Fersk kruspersille i potte (Gartner) – standard form for fersk persille.",
  },
  {
    ingredientId: "ing-mvt-sitronsaft",
    ean: "76106002",
    search: "sitronsaft",
    match: "sitronsaft",
    exclude: ["realemon"],
    note: "Sitronsaft 115 ml (Sicilia) – standard konsentrert sitronsaft med ren volumvekt.",
  },
  {
    ingredientId: "ing-mvt-erter",
    ean: "7035620047343",
    search: "erter gule tørrede",
    match: "erter",
    note:
      "Tørkede gule erter 500 g (Eldorado). Pinnet EAN for å unngå at det ukuraterte navnesøket " +
      "«erter» treffer «Kikerter» (kikertpris feilaktig brukt på erter, Codex-funn på PR #457).",
  },
];
