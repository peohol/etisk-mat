/* Rådene om rester (docs/product/holdbarhet-og-oppbevaring.md). Vi lover aldri at maten er trygg, og skriver ikke at man
   kan lukte seg frem: giften i ris og pasta som har stått varmt, kan verken luktes eller smakes. */

/** Dag 3 og 4 etter at retten er laget. */
export const CHECK_FIRST = "Bare hvis maten ble kjølt raskt og har stått kaldt hele tiden.";

const SOURCE = "https://www.mattilsynet.no/mat-og-drikke/forbrukere/rad-for-oppbevaring-av-mat";

export function StorageAdvice() {
  return (
    <p className="em-faint emd-portions__advice">
      Kjøl restene raskt ned og sett dem i kjøleskapet.{" "}
      <a href={SOURCE} className="em-link" target="_blank" rel="noreferrer">
        Mattilsynet
      </a>{" "}
      sier at de holder seg i 2–4 dager.
    </p>
  );
}
