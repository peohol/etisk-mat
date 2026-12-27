/** Motivene i fast rekkefølge: id-en ikonet har i koden, navnet i appen og filnavnet. En familie tegner
 * de motivene den har en funksjon for. Bare den valgte familien, Naturhåndbok, har alle. */
const row = (id, name, file) => ({ id, name, file });

export const motifs = [
  // Vurderinger
  row("health", "Helse", "helse"),
  row("environment", "Miljø", "miljo"),
  row("welfare", "Dyrevelferd", "dyrevelferd"),
  row("ethics", "Etikk", "etikk"),
  row("price", "Pris", "pris"),
  // Meny og sider
  row("home", "Forside", "forside"),
  row("search", "Utforsk og søk", "sok"),
  row("book", "Oppskrifter", "oppskrifter"),
  row("ingredient", "Ingredienser", "ingredienser"),
  row("fridge", "Hva kan jeg lage?", "hva-kan-jeg-lage"),
  row("scoring", "Metode", "metode"),
  row("sources", "Kilder", "kilder"),
  row("user", "Konto", "konto"),
  row("heart", "Favoritter", "favoritter"),
  row("heartOff", "Favoritt, ikke lagret", "favoritter-ikke-lagret"),
  row("favorite", "Favoritter", "favoritter"),
  row("favoriteOff", "Favoritt, ikke lagret", "favoritter-ikke-lagret"),
  row("ratings", "Brukervurderinger", "brukervurderinger"),
  row("allergens", "Allergener", "allergener"),
  row("cart", "Handleliste", "handleliste"),
  // Oppskrift og matlaging
  row("clock", "Tid", "tid"),
  row("portions", "Porsjoner", "porsjoner"),
  row("leaf", "Vegetar og vegansk", "vegetar"),
  row("energy", "Energi", "energi"),
  row("guide", "Veiledet matlaging", "veiledet-matlaging"),
  row("play", "Start", "start"),
  row("sound", "Les opp", "les-opp"),
  // Utstyr
  row("knife", "Kniver og skjæreutstyr", "kniv"),
  row("utensils", "Redskaper", "redskaper"),
  row("measuringJug", "Måleutstyr", "malebeger"),
  row("bowl", "Boller, skåler og fat", "bolle"),
  row("pot", "Gryter og panner", "gryte"),
  row("bakingTin", "Former og stekebrett", "bakeform"),
  row("blender", "Kjøkkenapparater", "kjokkenapparat"),
  row("more", "Annet", "annet"),
  // Beskjeder
  row("info", "Informasjon", "informasjon"),
  row("help", "Hjelp", "hjelp"),
  row("alert", "Advarsel", "advarsel"),
  row("missing", "Ikke vurdert", "ikke-vurdert"),
  row("ban", "Allergen i en liste", "allergen-i-liste"),
  // Handlinger
  row("back", "Tilbake", "tilbake"),
  row("chevron", "Videre", "videre"),
  row("chevronDown", "Åpne", "apne"),
  row("close", "Lukk", "lukk"),
  row("check", "Ferdig", "ferdig"),
  row("plus", "Legg til", "legg-til"),
  row("minus", "Trekk fra", "trekk-fra"),
  row("swap", "Bytt", "bytt"),
  row("restart", "Start på nytt", "start-pa-nytt"),
  row("external", "Åpne nettsted", "apne-nettsted"),
  // Redaksjonen
  row("gear", "Admin", "admin"),
  row("camera", "Bilder", "bilder"),
];
