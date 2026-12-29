/** Navnet på funksjonen verkstedet legger på sitt eget vindu, og som sidene i rammene kaller før de tegnes. */
export const FRAME_BOOT = "__skarverksted";
/** Der designet ligger i vinduet til siden i ramma, og hendelsen som sier at det er endret. */
export const FRAME_DESIGN = "__skardesign";
export const FRAME_EVENT = "skardesign";

export const FRAME_BOOT_SCRIPT = `try{if(parent!==window)parent.${FRAME_BOOT}?.(window)}catch{}`;

/** Settes av verkstedet, så en administrator ser sidene uten adminverktøy i rammene. */
export const READER_VIEW_COOKIE = "skarverksted";
