// The home feed. The daily job writes a small index of the whole
// pool (feed/{n}); this file reads it once, ranks it for this reader with
// src/rank/mix.js, then fetches the cards a page at a time, in that order.
// If the index can't be read, the feed falls back to the pool ordered by stars.
import { collection, query, orderBy, limit, startAfter, getDocs, where, documentId } from 'firebase/firestore';
import { db } from '../firebase.js';
import { inCategory } from './categories.js';
import { rankFeed, interestProfile, explainInterest, SIGNAL } from '../rank/mix.js';
import { openedIds, seenTimes } from './history.js';
import { getRepo } from './repos.js';
import { knownUser } from './auth.js';
import { reactedIds, KINDS } from './reactions.js';
import { pickedChannels } from './interests.js';

export const PAGE_SIZE = 24;

let index = null; // Promise<entries[] | null>, one read per visit
/** The feed index: one small entry per repo in the pool, or null if it can't be read. */
export function loadIndex() {
  index ??= getDocs(collection(db, 'feed'))
    .then(snap => {
      const entries = snap.docs.flatMap(d => d.get('entries') || []);
      return entries.length ? entries : null;
    })
    .catch(e => { console.warn('feed index unavailable, ordering by stars', e); return null; });
  return index;
}

/**
 * Interest signals from lists of ids: saves and likes (signed in) and opened pages.
 * @param {{ saves?: string[], likes?: string[], opened?: string[] }} lists
 */
export function signalsFrom(lists) {
  return ['opened', ...KINDS].flatMap(k => (lists[k] || []).map(id => ({ id, weight: SIGNAL[k], kind: k })));
}

/** Interest signals now: saves and likes (signed in) and opened pages (this browser). */
async function signals() {
  const lists = { opened: openedIds() };
  const user = await knownUser();
  if (user) {
    const got = await Promise.all(KINDS.map(k => reactedIds(user.uid, k).catch(() => [])));
    KINDS.forEach((k, i) => { lists[k] = got[i]; });
  }
  return signalsFrom(lists);
}

/** A first visit: never asked about channels, and nothing liked, saved or opened yet. */
export async function needsWelcome() {
  return pickedChannels() === null && (await signals()).length === 0;
}

/** Repo documents by id, in the order given; ids no longer in the pool are left out. */
export async function fetchRepos(ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += 30) { // "in" takes at most 30 values
    const snap = await getDocs(query(collection(db, 'repos'), where(documentId(), 'in', ids.slice(i, i + 30))));
    snap.docs.forEach(d => found.set(d.id, { id: d.id, ...d.data() }));
  }
  return ids.map(id => found.get(id)).filter(Boolean);
}

/**
 * @param {string|null} [category] a channel id, or null for everything
 * @param {string|null} [level] only repos this easy to start (src/extract/difficulty.js), or null for all
 */
export function createFeed(category = null, level = null) {
  let order = null; // ranked ids, or null when falling back to stars
  let at = 0;
  let done = false;
  let fallback = null;
  let ready = null;
  // Why each repo is in the feed, for the line on its card (see reasonFor).
  const from = new Map(); // id → interest, hot or explore
  const reasons = new Map(); // id → reason, filled a page at a time
  let why = null; // what explainInterest needs

  async function prepare() {
    const entries = await loadIndex();
    if (!entries) { fallback = starFeed(category, level); return; }
    const inChannel = entries.filter(e => (!category || e.channels?.includes(category)) && (!level || e.level === level));
    const byId = new Map(entries.map(e => [e.id, e]));
    const sig = await signals();
    const picked = pickedChannels() || [];
    const profile = interestProfile(sig, byId, picked);
    why = { sig, byId, picked, profile };
    order = rankFeed(inChannel, {
      profile,
      seen: seenTimes(),
      seed: Math.floor(Math.random() * 2 ** 31), // a fresh mix on every visit
      from,
    });
  }

  /** Reasons for a page of repos; a "like this repo" reason also gets that repo's name. */
  async function explain(repos) {
    for (const repo of repos) {
      const entry = why.byId.get(repo.id);
      const kind = from.get(repo.id);
      let r = null;
      if (kind === 'interest' && entry) r = explainInterest(entry, why.sig, why.byId, why.picked, why.profile);
      else if (kind === 'hot') r = { type: 'hot' };
      else if (kind === 'explore' && entry?.source === 'rising') r = { type: 'rising' };
      if (r) reasons.set(repo.id, r);
    }
    await Promise.all([...reasons.values()].filter(r => r.type === 'repo' && !r.name).map(async r => {
      const other = await getRepo(r.id, { poolOnly: true }).catch(() => null);
      r.name = other?.name || r.id.split('__').pop();
    }));
  }

  return {
    get done() { return fallback ? fallback.done : done; },
    async next() {
      ready ??= prepare();
      await ready;
      if (fallback) return fallback.next();
      const out = [];
      while (out.length < PAGE_SIZE && at < order.length) {
        const ids = order.slice(at, at + PAGE_SIZE - out.length);
        at += ids.length;
        out.push(...await fetchRepos(ids));
      }
      done = at >= order.length;
      await explain(out).catch(e => console.warn('no reasons', e));
      return out;
    },
    /** Why this repo is in the feed: { type: 'repo'|'channel'|'topic'|'hot'|'rising', ... }, or null. */
    reasonFor(id) { return reasons.get(id) || null; },
  };
}

/** The pool ordered by stars, a page at a time (the feed before phase 7). */
function starFeed(category, level) {
  let cursor = null;
  let done = false;
  return {
    get done() { return done; },
    async next() {
      const out = [];
      while (!done && out.length < PAGE_SIZE) {
        const parts = [collection(db, 'repos'), orderBy('stars', 'desc'), limit(PAGE_SIZE)];
        if (cursor) parts.push(startAfter(cursor));
        const snap = await getDocs(query(...parts));
        if (snap.docs.length < PAGE_SIZE) done = true;
        cursor = snap.docs.at(-1) ?? cursor;
        for (const d of snap.docs) {
          const repo = { id: d.id, ...d.data() };
          if (inCategory(repo, category) && (!level || repo.level === level)) out.push(repo);
        }
        if (!category && !level) break;
      }
      return out;
    },
  };
}
