/** Svaret fra innloggingshandlingene. Ved suksess videresender serveren som regel, så bare feil vises. */
export interface AuthResult {
  error?: string;
}

export const NOT_CONFIGURED: AuthResult = {
  error: "Innlogging er ikke konfigurert i dette miljøet ennå.",
};
