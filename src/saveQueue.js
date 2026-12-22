/** Serialize user-level writes. A second action must not adopt a stale response
 * or share the first action's undo group, especially on the HTTP/Node variant. */
export function createSaveQueue(onBusy = () => {}) {
  let tail = Promise.resolve();
  let pending = 0;
  return {
    run(action) {
      pending += 1;
      if (pending === 1) onBusy(true);
      const result = tail.then(action);
      // A rejected action is reported to its caller but never stalls the queue.
      tail = result.catch(() => {});
      return result.finally(() => {
        pending -= 1;
        if (pending === 0) onBusy(false);
      });
    },
    pending: () => pending,
  };
}
