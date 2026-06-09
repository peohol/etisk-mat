/** Gjør første tegn til liten bokstav (for ingredienslister: «Gulrot» → «gulrot»). */
export function lowerFirst(text: string): string {
  if (text.length === 0) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}
