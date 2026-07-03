/**
 * Kuraterte unntakslister for Kassalapp-navnesøk (Fase A-funn #6, jf. Codex-review på PR #457).
 *
 * Det UKURATERTE navne-søket i `runPriceAcquire` (ingredienser uten oppføring i
 * `KASSALAPP_INGREDIENT_MAP`) filtrerte tidligere ingenting: «erter» traff «Kikerter 380g», og
 * kikertprisen ble stille brukt som erterpris. Substring-matching er samtidig BEVISST beholdt for
 * lovlige norske sammensetninger («melk» → «Lettmelk», «løk» → «vårløk») – en generell
 * ordgrense-algoritme brøt det scenarioet og ble revertert i #457. Feilklassen lukes derfor med
 * KURATERTE unntak, samme mønster som markør-eksklusjonen i prisbånd-innhentingen og
 * `exclude`-feltet i `ingredientMap`: listene vedlikeholdes manuelt og vokser ved dokumenterte
 * feiltreff – aldri ved en generell strengalgoritme.
 *
 * Egen modul (som `priceDenylist.ts`) så både runneren og batch-skriptene kan importere uten sykler.
 */

/**
 * Markører (lowercase delstrenger) for produkter som ALDRI er en representativ råvarepris:
 * økologisk/premium-ytterpunkter (repo-eier-valg), tydelig bearbeidede/sammensatte former, og
 * barnemat/snacks som ofte sniker seg inn på et råvare-søk og forvrenger kr/kg. Brukes både av
 * «typisk spenn»-grunnlaget i batch-innhentingen (tidligere `GLOBAL_BAND_EXCLUDE`) og av det
 * ukuraterte navne-søket i `runPriceAcquire`.
 */
export const KASSALAPP_NONREPRESENTATIVE_MARKERS: readonly string[] = [
  "økologisk",
  "organic",
  "øko ",
  "demeter",
  "biodynamisk",
  "premium",
  "luksus",
  "gourmet",
  "stappe",
  "mos",
  "puré av",
  "suppe",
  "grøt",
  "smoothie",
  "puffs",
  "puffer",
  "snack",
  "baby",
  "ellas",
  "semper",
  "nestle",
  "nestlé",
  "lillego",
];

/**
 * FALSKE sammensetninger per søkeord: produktnavn-delstrenger der søkeordet inngår som hale i et
 * ANNET produkt («erter» ⊂ «kikerter» – kikerter er ikke erter, mens «lettmelk» faktisk ER melk).
 * En oppføring gjelder når søkenavnet inneholder nøkkelordet, MEN hoppes over hvis søkenavnet selv
 * inneholder markøren (et søk på «kikerter» skal selvsagt treffe kikerter). Kuratert: nye
 * oppføringer legges til ved dokumenterte feiltreff, som utstyrsvokabularet.
 */
export const KASSALAPP_FALSE_COMPOUND_EXCLUDES: Readonly<Record<string, readonly string[]>> = {
  // «Kikerter»/«kikertmel» er kikert-produkter, ikke erter (Fase A-funn #6). Erter er i dag også
  // punktfikset i den kuraterte mappingen – oppføringen her verner enhver FREMTIDIG erte-variant
  // (gule erter, sukkererter …) som treffer det ukuraterte søket.
  erter: ["kikert"],
  // «Hvetemel» er mel – men «mel» er også hale i melk/mandel/karamell, som ikke er mel.
  mel: ["melk", "mandel", "karamell", "caramel"],
};

/**
 * De kuraterte unntakene som gjelder for ETT ukuratert navne-søk: de globale markørene + falske
 * sammensetninger for søkeord som inngår i navnet. Ren funksjon; returnerer lowercase delstrenger
 * som skal EKSKLUDERE et produktnavn fra prisvalget.
 */
export function uncuratedNameSearchExcludes(searchName: string): string[] {
  const name = searchName.trim().toLowerCase();
  const excludes = [...KASSALAPP_NONREPRESENTATIVE_MARKERS];
  for (const [term, falseCompounds] of Object.entries(KASSALAPP_FALSE_COMPOUND_EXCLUDES)) {
    if (!name.includes(term)) continue;
    for (const marker of falseCompounds) {
      // Søker man på selve den falske sammensetningen («kikerter»), gjelder ikke unntaket.
      if (name.includes(marker)) continue;
      excludes.push(marker);
    }
  }
  return excludes;
}
