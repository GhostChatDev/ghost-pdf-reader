// Pure helpers for keeping the on-device library in sync (no browser APIs here,
// so they run in node --test).

/** Runs storage jobs strictly one after another, in the order they were queued.
 * A file's first write (which waits for its bytes) can then never land after a
 * later metadata update or a delete of the same document. A failed job does
 * not stop the jobs after it. */
export function createWriteQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = tail.then(job, job);
    tail = next.catch(() => undefined);
    return next;
  };
}

/** Stored ids to delete: stored, not in the open library, and not held back
 * (a held record is a stored copy that could not be reopened yet, e.g. a
 * password-protected PDF, and must not be lost because it isn't shown). */
export function idsToDelete(storedIds: Iterable<string>, openIds: Iterable<string>, heldIds: Iterable<string>): string[] {
  const open = new Set(openIds);
  const held = new Set(heldIds);
  return Array.from(storedIds).filter((id) => !open.has(id) && !held.has(id));
}

/** A held record that matches a newly opened file (same file name and size),
 * so reopening a locked PDF with its password resumes its saved state. */
export function matchHeld<T extends { fileName: string; size: number }>(held: T[], fileName: string, size: number): T | undefined {
  return held.find((record) => record.fileName === fileName && record.size === size);
}
