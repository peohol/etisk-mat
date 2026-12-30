import { Icon } from "@etisk-mat/ui";
import styles from "./samples.module.css";

/* Knappene i alle tilstandene, én rad per tilstand. De som er merket med `data-vis`, viser en tilstand uten at man holder over. */

const STATES = [
  { id: "normal", label: "Vanlig" },
  { id: "hover", label: "Musepeker over" },
  { id: "fokus", label: "Tastaturfokus" },
  { id: "press", label: "Trykket ned" },
  { id: "off", label: "Kan ikke trykkes" },
] as const;

const KINDS = [
  { className: "em-btn em-btn--primary", label: "Lagre" },
  { className: "em-btn em-btn--ghost", label: "Avbryt" },
  { className: "em-filterchip", label: "Vegetar" },
  { className: "em-filterchip", label: "Vegetar", chosen: true },
] as const;

export function States() {
  return (
    <div className={styles.states}>
      <table>
        <tbody>
          {STATES.map(({ id, label }) => (
            <tr key={id}>
              <th scope="row">{label}</th>
              {KINDS.map((kind, column) => (
                <td key={column}>
                  <button
                    type="button"
                    className={kind.className}
                    aria-pressed={"chosen" in kind ? true : undefined}
                    data-vis={id}
                    disabled={id === "off"}
                  >
                    {column === 0 ? <Icon name="check" size={16} mono /> : null}
                    {kind.label}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
