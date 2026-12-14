// Expected score (DESIGN.md 3.2): how much a repo deserves to be shown.
// Computed by the daily job for every repo in the pool. Pure functions, unit-tested.
//
//   score = Σ reactions  weight(kind) × ½^(days since the reaction / 30)
//         + 2 × ½^(days in the pool / 7)       new repos get a little exposure first
//         + 0.3 × log10(stars + 1)             a small base, so stars never decide alone

export const SCORE = {
  weights: { likes: 1, saves: 3 },
  reactionHalfLife: 30, // days
  newBoost: 2,
  newHalfLife: 7,       // days
  starWeight: 0.3,
};

const DAY = 864e5;

/** ½ per half-life: 1 now, 0.5 after one half-life, 0.25 after two. */
export function decay(ageDays, halfLife) {
  return 0.5 ** (Math.max(0, ageDays) / halfLife);
}

/**
 * @param {{ stars?: number, addedAt: number }} repo  addedAt: ms when it entered the pool
 * @param {{ kind: string, at: number }[]} reactions  at: ms when it was made
 * @param {number} now ms
 */
export function repoScore(repo, reactions = [], now = Date.now(), p = SCORE) {
  let engagement = 0;
  for (const r of reactions) engagement += (p.weights[r.kind] || 0) * decay((now - r.at) / DAY, p.reactionHalfLife);
  const fresh = p.newBoost * decay((now - repo.addedAt) / DAY, p.newHalfLife);
  const base = p.starWeight * Math.log10((repo.stars || 0) + 1);
  return Math.round((engagement + fresh + base) * 1000) / 1000;
}
