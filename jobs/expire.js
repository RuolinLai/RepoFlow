// Which repos leave the pool. Without this the pool only grows, and so does the
// feed index every visitor downloads (about 300 bytes a repo).
//
// A repo goes when all three hold:
//   - it came from trending or rising (classic and search repos stay for good)
//   - it has been in the pool more than KEEP_DAYS days
//   - nobody has liked or saved it (reactions keep it, for as long as they exist)
// The daily job then records it in skipped/{id} as 'expired', so it is not added
// again, unless a reader opens it from search (an inclusion request brings it back).

export const KEEP_DAYS = 30;
export const EXPIRED = 'expired';

const DAY = 864e5;
const EXPIRING = new Set(['trending', 'rising']);

/**
 * @param {{ id: string, source?: string, addedAt: number }[]} repos  addedAt: ms when it entered the pool
 * @param {Set<string> | Map<string, unknown>} reacted  ids of repos with at least one like or save
 * @param {number} now ms
 * @returns {string[]} ids to remove
 */
export function expiredIds(repos, reacted, now = Date.now(), keepDays = KEEP_DAYS) {
  return repos
    .filter(r => EXPIRING.has(r.source || 'trending')) // the feed index treats a missing source as trending too
    .filter(r => now - r.addedAt > keepDays * DAY)
    .filter(r => !reacted.has(r.id))
    .map(r => r.id);
}
