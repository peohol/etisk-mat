// Standardformatet for entitetsbilder (ADR 0150) + rene hjelpere for opplastingsstien.
// Ingen DOM/Node-avhengigheter – brukes både av klient-beskjæringen (canvas) og server-actionen.
//
// Valgt format: 3:2 liggende, maks 1536×1024 px, JPEG. 3:2 er det klassiske matfoto-formatet, og
// OpenAI-bildemodellen (gpt-image-1) genererer nøyaktig 1536×1024 naturlig – så manuelt opplastede
// og KI-genererte bilder får identisk uttrykk uten etterbehandling.

export const ENTITY_IMAGE_ASPECT = { width: 3, height: 2 } as const;
export const ENTITY_IMAGE_MAX_WIDTH = 1536;
export const ENTITY_IMAGE_MAX_HEIGHT = 1024;
/** Smaleste innsendte bilde etter beskjæring; mindre blir uskarpt på detaljsidene. */
export const ENTITY_IMAGE_MIN_WIDTH = 900;

/** Øvre grense for opplastet fil (etter klient-beskjæring ligger typisk resultat langt under). */
export const ENTITY_IMAGE_MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Visningsmodellen sidene bruker (URL ferdig bygget mot Storage). */
export interface EntityImageView {
  url: string;
  /** Alt-tekst; null → visningen faller tilbake til «Bilde av <navn>». */
  alt: string | null;
  width: number;
  height: number;
}

/** Kilderektangel for senter-beskjæring av (srcWidth×srcHeight) til 3:2. */
export function centerCropRect(
  srcWidth: number,
  srcHeight: number,
): { x: number; y: number; width: number; height: number } {
  const targetRatio = ENTITY_IMAGE_ASPECT.width / ENTITY_IMAGE_ASPECT.height;
  const srcRatio = srcWidth / srcHeight;
  if (srcRatio > targetRatio) {
    // For bredt: behold høyden, kutt likt på sidene.
    const width = Math.max(1, Math.round(srcHeight * targetRatio));
    return { x: Math.floor((srcWidth - width) / 2), y: 0, width, height: srcHeight };
  }
  // For høyt (eller eksakt): behold bredden, kutt likt over/under.
  const height = Math.max(1, Math.round(srcWidth / targetRatio));
  return { x: 0, y: Math.floor((srcHeight - height) / 2), width: srcWidth, height };
}

/**
 * Måldimensjoner etter nedskalering av et 3:2-beskåret utsnitt: aldri oppskalering, aldri over
 * 1536×1024, og høyden regnes fra bredden så resultatet holder eksakt 3:2.
 */
export function scaledTargetSize(
  cropWidth: number,
  cropHeight: number,
): { width: number; height: number } {
  const width = Math.min(cropWidth, ENTITY_IMAGE_MAX_WIDTH);
  const height = Math.max(
    1,
    Math.round((width * ENTITY_IMAGE_ASPECT.height) / ENTITY_IMAGE_ASPECT.width),
  );
  if (height > Math.min(cropHeight, ENTITY_IMAGE_MAX_HEIGHT)) {
    const clampedHeight = Math.min(cropHeight, ENTITY_IMAGE_MAX_HEIGHT);
    return {
      width: Math.max(
        1,
        Math.round((clampedHeight * ENTITY_IMAGE_ASPECT.width) / ENTITY_IMAGE_ASPECT.height),
      ),
      height: clampedHeight,
    };
  }
  return { width, height };
}

/**
 * Gjenkjenner bildeformat fra magiske byte (defensiv server-sjekk – vi stoler ikke på filnavn/
 * Content-Type fra klienten). Kun formatene opplastingen kan produsere/motta.
 */
export function sniffImageMimeType(
  bytes: Uint8Array,
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && pngMagic.every((byte, index) => bytes[index] === byte)) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "image/webp";
  }
  return null;
}
