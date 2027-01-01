/**
 * Lyden når en timer er ferdig. Nettleseren slipper bare til lyd på en side brukeren har trykket på, og på iPhone må selve
 * lydkanalen åpnes i et trykk. Derfor åpnes den når en timer startes, ikke først når den ringer.
 */
let channel: AudioContext | undefined;

/** Kalles i et trykk. Gjør ingenting der lyd ikke finnes. */
export function unlockAlarm(): void {
  try {
    const Context =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    channel ??= new Context();
    if (channel.state !== "running") void channel.resume().catch(() => undefined);
  } catch {
    // Ingen lyd tilgjengelig.
  }
}

/**
 * På iPhone er lyd fra nettsider stille når telefonen står på lydløs, mens telefonens egen timer ringer. Så lenge vår
 * ringer, ber den om det samme (bare Safari har dette). Ellers får musikk og podkaster være i fred.
 */
function setAudioSession(type: "playback" | "auto"): void {
  try {
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (audioSession) audioSession.type = type;
  } catch {
    // Kan ikke velges her.
  }
}

/** Kalles når kokken har svart, eller når det har ringt lenge nok. */
export const stopRinging = (): void => setAudioSession("auto");

/** Tre korte toner, og vibrering på telefoner som kan det. Synlig beskjed gis uansett. */
export function ring(): void {
  try {
    navigator.vibrate?.([300, 150, 300]);
  } catch {
    // Ingen vibrering tilgjengelig.
  }
  setAudioSession("playback");
  unlockAlarm();
  if (!channel || channel.state !== "running") return;
  for (const delay of [0, 0.3, 0.6]) {
    const at = channel.currentTime + delay;
    const tone = channel.createOscillator();
    const volume = channel.createGain();
    tone.frequency.value = 880;
    tone.connect(volume).connect(channel.destination);
    volume.gain.setValueAtTime(0.3, at);
    volume.gain.exponentialRampToValueAtTime(0.01, at + 0.22);
    tone.start(at);
    tone.stop(at + 0.24);
  }
}
