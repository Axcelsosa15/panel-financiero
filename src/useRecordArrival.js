import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { anchorRecordId } from "./hashRoute.js";

/**
 * A record link is an arrival, not a persistent instruction on every reload.
 * Keep the hash accepted by navigation (the App can cancel a hashchange).
 * Wait for the record to exist, then consume that arrival once. A genuinely
 * different hash can arrive again, including a later link to the same record.
 * The App owns scroll/focus and history restoration.
 */
export function useRecordArrival(prefix, onArrival) {
  const [hash, setHash] = useState(() => window.location.hash);
  const seen = useRef({ hash: null, consumed: false });
  useEffect(() => {
    const accept = () => setHash(window.location.hash);
    accept();
    window.addEventListener("hashchange", accept);
    return () => window.removeEventListener("hashchange", accept);
  }, []);
  useLayoutEffect(() => {
    if (seen.current.hash !== hash) seen.current = { hash, consumed: false };
    if (seen.current.consumed) return;
    const id = anchorRecordId(prefix, hash);
    if (id == null || onArrival(id)) seen.current.consumed = true;
  }, [hash, prefix, onArrival]);
}
