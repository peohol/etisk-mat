import { Illustration } from "@etisk-mat/ui";
import { DRAWINGS } from "./drawings";
import styles from "./samples.module.css";

/* Prøveside for filmkornet: illustrasjonene på stedene de er laget for, i størrelsene de har i appen. */

export function DrawingLab() {
  return (
    <div className="emd-page">
      <h1 className="emd-h1">Vinter på kjøkkenet</h1>
      <span className={`em-illustration ${styles.band}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- en liten vektortegning */}
        <img src={DRAWINGS.winterBand} alt="" />
      </span>
      <div className={styles.lab}>
        <section className="em-card em-card--pad em-empty">
          <Illustration name="tom-handleliste" height={168} />
          <h2>Handlelista er tom</h2>
          <p className="em-muted">Legg til varer fra en oppskrift, eller skriv dem inn selv.</p>
          <button type="button" className="em-btn em-btn--primary">
            Finn en oppskrift
          </button>
        </section>
        <section className="em-card em-card--pad em-empty">
          <Illustration name="ingen-treff" height={168} />
          <h2>Ingen oppskrifter passer</h2>
          <p className="em-muted">Prøv å fjerne et filter, eller søk etter noe annet.</p>
          <button type="button" className="em-btn em-btn--ghost">
            Nullstill filtrene
          </button>
        </section>
      </div>
      <section className={`${styles.onStone} ${styles.beside}`}>
        <Illustration name="ferdig-matlaging" height={220} />
        <div>
          <h2 className="em-display">Da er det bare å spise</h2>
          <p>
            Her ligger tegningen rett på steinen. Kornet følger fargene i tegningen, og strekene er
            like skarpe som før.
          </p>
        </div>
      </section>
    </div>
  );
}
