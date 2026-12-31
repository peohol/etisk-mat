import { TAP_WATER_IDS } from "@etisk-mat/domain";

/**
 * Ingredienser som ALDRI skal prises fra Kassalapp (ADR 0139), uavhengig av kaller eller kilde.
 *
 * Vann er hovedtilfellet: oppskrifter bruker springvann (i praksis gratis/neglisjerbart), men et
 * fritekst-søk i Kassalapp gir FLASKEVANN (~8 kr/kg) – en feilaktig, ikke-representativ pris. Den
 * kuraterte mappingen (`ingredientMap.ts`) utelater allerede vann bevisst, men auto-innhentingen
 * (`acquire-gaps`) bruker et navne-søk for u-mappede ingredienser og omgår dermed den utelatelsen.
 *
 * Denylisten håndheves på TO steder for robusthet: (1) i `runPriceAcquire` (ingen henting i det hele
 * tatt), og (2) når prisbeviset bygges fra det committede snapshotet (`priceList.ts`), slik at en
 * eventuell stray-rad aldri kan bli til prisbevis. Vi priser vann verken til flaskevann eller en
 * oppdiktet 0 – vi UTELATER det (en fabrikkert pris ville bryte prinsipp 9).
 *
 * Egen modul (ikke i `acquireRunner.ts`/`priceList.ts`) for å unngå en import-sykel mellom dem.
 */
export const KASSALAPP_PRICE_DENYLIST: ReadonlySet<string> = TAP_WATER_IDS;
