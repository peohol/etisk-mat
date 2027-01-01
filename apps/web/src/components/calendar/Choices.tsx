/** Valg på rad, med en overskrift. Hva som er valgt, og om det kan være flere, bestemmer den som bruker dem. */
export function Choices<Id extends string | number | null>({
  legend,
  hint,
  options,
  onPick,
}: {
  legend: string;
  hint?: string;
  options: readonly { id: Id; label: string; on: boolean }[];
  onPick: (id: Id) => void;
}) {
  return (
    <fieldset className="emd-wishes__group">
      <legend className="em-cardtitle">{legend}</legend>
      <div className="emd-wishes__options">
        {options.map(({ id, label, on }) => (
          <button
            key={String(id)}
            type="button"
            className="em-filterchip"
            aria-pressed={on}
            onClick={() => onPick(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {hint ? <p className="em-faint emd-wishes__hint">{hint}</p> : null}
    </fieldset>
  );
}
