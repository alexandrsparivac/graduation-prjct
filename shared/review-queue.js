/** Advance immediately; persist in the background. Failed cards return to the
 * queue and completion is withheld until every outstanding save settles.
 */
export function createReviewQueue(initialCards, { save, onChange, onResult, onError, onSettled }) {
  let queue = initialCards.slice(), done = 0, pendingCards = 0, active = true;
  const jobs = new Set();
  const emit = () => { if (active) onChange({ queue: queue.slice(), done, pending: jobs.size, pendingCards }); };
  return {
    advance() {
      const batch = queue.slice(0, 3);
      if (!batch.length) return false;
      queue = queue.slice(batch.length);
      pendingCards += batch.length;
      const job = Promise.allSettled(batch.map(card => Promise.resolve().then(() => save(card)))).then(results => {
        const updates = new Map(), failed = [];
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') updates.set(batch[i].term, result.value);
          else failed.push(batch[i]);
        });
        done += updates.size;
        queue.push(...failed);
        if (active) {
          onResult?.(updates);
          if (failed.length) onError?.(failed);
        }
      }).finally(() => {
        jobs.delete(job);
        pendingCards -= batch.length;
        emit();
        onSettled?.();
      });
      jobs.add(job);
      emit();
      return true;
    },
    flush: () => Promise.all([...jobs]),
    dispose() { active = false; },
  };
}
