/** A mounted inline editor owns its failure feedback. Let the app show the
 * global alert for every other failed write, while avoiding duplicate alerts
 * for the very same rejected promise. Weak references never retain errors. */
const handled = new WeakSet();
const objectError = error => error !== null && (typeof error === "object" || typeof error === "function");
export function markInlineError(error) { if(objectError(error))handled.add(error); }
export function isInlineError(error) { return objectError(error)&&handled.has(error); }
