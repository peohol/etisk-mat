import type { Config } from "tailwindcss";

/** En tone fra designsystemet: lys flate, kantlinje og mørk tekst. */
const tone = (soft: string, ink: string) => {
  const line = `color-mix(in srgb, var(${ink}) 28%, var(${soft}))`;
  return {
    50: `color-mix(in srgb, var(${soft}) 55%, var(--em-surface))`,
    100: `var(${soft})`,
    200: line,
    300: line,
    600: `var(${ink})`,
    700: `var(${ink})`,
    800: `var(${ink})`,
    900: `var(${ink})`,
  };
};

const config: Config = {
  content: [
    "./src/**/*.{ts,tsx}",
    // Scan også delte UI-komponenter slik at klassene deres tas med.
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      // Tailwind-klassene henter farger og hjørner fra designsystemet i globals.css, så admin får samme uttrykk som
      // resten av appen (design/layout.md). Fargene er CSS-variabler og kan ikke gjøres gjennomsiktige med «/80».
      colors: {
        white: "var(--em-surface)",
        gray: {
          50: "var(--em-surface-2)",
          100: "var(--em-surface-sunken)",
          200: "var(--em-line)",
          300: "var(--em-line-strong)",
          400: "var(--em-ink-3)",
          500: "var(--em-ink-3)",
          600: "var(--em-ink-2)",
          700: "var(--em-ink-2)",
          800: "var(--em-ink)",
          900: "var(--em-ink)",
        },
        green: tone("--em-good-soft", "--em-good"),
        amber: tone("--em-warn-soft", "--em-warn-ink"),
        red: tone("--em-danger-soft", "--em-danger"),
        blue: tone("--em-data-soft", "--em-data-ink"),
      },
      borderRadius: {
        chip: "var(--em-r-chip)",
        DEFAULT: "var(--em-r)",
        md: "var(--em-r)",
        lg: "var(--em-r)",
      },
    },
  },
  plugins: [],
};

export default config;
