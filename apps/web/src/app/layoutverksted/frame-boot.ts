/** Navnet på funksjonen verkstedet legger på sitt eget vindu, og som sidene i rammene kaller før de tegnes. */
export const FRAME_BOOT = "__layoutverksted";

export const FRAME_BOOT_SCRIPT = `try{if(parent!==window)parent.${FRAME_BOOT}?.(window)}catch{}`;

/** Settes av verkstedet, så en administrator ser sidene uten adminverktøy i rammene. */
export const READER_VIEW_COOKIE = "layoutverksted";
