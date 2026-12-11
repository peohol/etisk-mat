/**
 * Lag en ny ADR med konfliktfri ID:  pnpm adr:ny "Kort tittel på beslutningen"
 */
import { relative } from "node:path";
import { createAdr, REPO_ROOT } from "./fsAdr";

const title = process.argv.slice(2).join(" ").trim();
if (!title) {
  console.error('Bruk: pnpm adr:ny "Kort tittel på beslutningen"');
  process.exit(1);
}
const { id, path } = createAdr(title);
console.log(`Opprettet ADR ${id}: ${relative(REPO_ROOT, path)}`);
console.log(`Henvis til den som «ADR ${id}».`);
