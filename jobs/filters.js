// Which repos get into the pool (DESIGN.md 3.1). Pure functions, unit-tested.

const DAY = 864e5;
export const MIN_ACCOUNT_AGE_DAYS = 30;
const MIN_README_CHARS = 300;

// Names that are almost always malware bait or star-farming.
const SPAM_NAME = /crack(ed)?|keygen|license[-_ ]?key|activator|serial[-_ ]?key|free[-_ ]?(robux|v-?bucks|nitro)|cheat|aimbot|spoofer|executor|hack[-_ ]?tool|unlocker|mod[-_ ]?menu/i;

/**
 * Checks that need only the search result. Returns the reason it is rejected, or null.
 * @param {object} repo GitHub repo object
 */
export function rejectRepo(repo) {
  if (repo.fork) return 'fork';
  if (repo.archived || repo.disabled) return 'archived';
  if (repo.is_template) return 'template';
  if (SPAM_NAME.test(`${repo.name} ${repo.description || ''}`)) return 'spam name';
  // Copies of well-known tools under a new account, e.g. "QuickLook-Enhanced":
  // seen as a ring of 10 such repos from 18-day-old accounts on 2026-12-13.
  if (/[-_](enhanced|improved|premium|pro[-_]?edition|unlocked)$/i.test(repo.name)) return 'copycat name';
  // Profile and organization config repos are not projects.
  if (repo.name === '.github' || repo.name.toLowerCase() === repo.owner.login.toLowerCase()) return 'profile repo';
  return null;
}

/** Accounts created very recently that already have popular repos are usually star farms. */
export function rejectOwner(owner, now = Date.now()) {
  if (!owner) return 'owner not found';
  const ageDays = (now - Date.parse(owner.created_at)) / DAY;
  if (ageDays < MIN_ACCOUNT_AGE_DAYS) return `account ${Math.floor(ageDays)} days old`;
  return null;
}

/**
 * Checks on the extracted content.
 * @param {{ readmeLength: number, summarySource: string, hasCover: boolean, tocLength: number }} c
 * @param {'trending' | 'rising' | 'classic' | 'search'} source
 */
export function rejectContent(c, source) {
  if (c.readmeLength < MIN_README_CHARS) return 'readme too short';
  if (c.summarySource === 'none') return 'no summary';
  // Rising projects have few stars, so they must show quality another way.
  if (source === 'rising') {
    if (c.readmeLength < 1500) return 'rising: readme not detailed';
    if (!c.hasCover && c.tocLength < 3) return 'rising: no screenshot or structure';
  }
  return null;
}

/** Keep at most `perOwner` repos from each owner, in the given order. */
export function capPerOwner(repos, perOwner = 1, seen = new Map(), ownerOf = r => r.owner.login) {
  return repos.filter(r => {
    const login = ownerOf(r).toLowerCase();
    const n = seen.get(login) || 0;
    if (n >= perOwner) return false;
    seen.set(login, n + 1);
    return true;
  });
}

/** Firestore document id: repos/{owner__name}, lowercase because GitHub names ignore case. */
export const repoId = fullName => fullName.toLowerCase().replace('/', '__');
