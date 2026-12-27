/** Felt for engangskoden. `one-time-code` lar mobilen foreslå koden, og tastaturet viser bare tall. */
export function CodeField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="em-field">
      Kode fra e-posten
      <input
        type="text"
        name="code"
        required
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        // Rom for mellomrom når koden limes inn; serveren fjerner dem.
        maxLength={14}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="em-input"
        style={{ fontSize: 20, letterSpacing: "0.18em" }}
      />
    </label>
  );
}
