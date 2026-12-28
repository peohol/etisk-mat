"use client";

import { Icon } from "@etisk-mat/ui";

/** Antall med minus og pluss. Uten `min` og `max` settes grensen av den som bruker den. */
export function Stepper({
  text,
  value,
  min,
  max,
  size = 44,
  labels,
  onChange,
}: {
  /** Det som står mellom knappene. */
  text: string;
  value: number;
  min: number;
  max?: number;
  /** Knappenes bredde og høyde. */
  size?: number;
  /** Hva knappene gjør, for den som ikke ser dem. */
  labels: { fewer: string; more: string };
  onChange: (value: number) => void;
}) {
  const button = (icon: "minus" | "plus", label: string, next: number, disabled: boolean) => (
    <button
      type="button"
      className="em-sheet__close emd-stepper__btn"
      style={{ width: size, height: size }}
      aria-label={label}
      // Ikke `disabled`: da mister knappen fokus når grensen nås.
      aria-disabled={disabled}
      onClick={() => (disabled ? undefined : onChange(next))}
    >
      <Icon name={icon} size={14} />
    </button>
  );
  return (
    <div className="emd-stepper">
      {button("minus", labels.fewer, value - 1, value <= min)}
      <output className="emd-stepper__value">{text}</output>
      {button("plus", labels.more, value + 1, max !== undefined && value >= max)}
    </div>
  );
}
