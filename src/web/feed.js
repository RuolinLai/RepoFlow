// The home feed. The daily job writes a small index of the whole
// pool (feed/{n}); this file reads it once, ranks it for this reader with
// src/rank/mix.js, then fetches the cards a page at a time, in that order.
// If the index can't be read, the feed falls back to the pool ordered by stars.
import { collection, query, orderBy, limit, startAfter, getDocs, where, documentId } from 'firebase/firestore';
import { db } from '../firebase.js';
import { inCategory } from './categories.js';
import { rankFeed, interestProfile, signalWeight, topicIdf, skipFactors } from '../rank/mix.js';
import { openedTimes, seenTimes } from './history.js';
import { knownUser } from './auth.js';
import { reactedTimes, KINDS } from './reactions.js';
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
 * Interest signals: saves and likes (signed in) and opened pages, newer ones
 * weighing more (src/rank/mix.js signalWeight).
 * @param {{ saves?: [string, number][], likes?: [string, number][], opened?: [string, number][] }} lists [id, ms] pairs
 */
export function signalsFrom(lists, now = Date.now()) {
  return ['opened', ...KINDS].flatMap(k => (lists[k] || []).map(([id, at]) => ({ id, weight: signalWeight(k, at, now) })));
}

/** The lists signals are made from, now: saves and likes (signed in) and opened pages (this browser). */
async function signalLists() {
  const lists = { opened: openedTimes() };
  const user = await knownUser();
  if (user) {
    const got = await Promise.all(KINDS.map(k => reactedTimes(user.uid, k).catch(() => [])));
    KINDS.forEach((k, i) => { lists[k] = got[i]; });
  }
  return lists;
}
const signals = async () => signalsFrom(await signalLists());

/**
 * The reader's interest profile over the feed index (the same for the home feed
 * and, through interestSummary, the interests page's "Your interests").
 */
export function profileFor(lists, entries, picked = pickedChannels() || []) {
  return interestProfile(signalsFrom(lists), new Map(entries.map(e => [e.id, e])), picked, topicIdf(entries));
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

  async function prepare() {
    const entries = await loadIndex();
    if (!entries) { fallback = starFeed(category, level); return; }
    const inChannel = entries.filter(e => (!category || e.channels?.includes(category)) && (!level || e.level === level));
    const lists = await signalLists();
    const seen = seenTimes();
    const engaged = new Set(['opened', ...KINDS].flatMap(k => (lists[k] || []).map(([id]) => id)));
    order = rankFeed(inChannel, {
      profile: profileFor(lists, entries),
      seen,
      skips: skipFactors(seen.keys(), engaged, new Map(entries.map(e => [e.id, e]))),
      seed: Math.floor(Math.random() * 2 ** 31), // a fresh mix on every visit
    });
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
      return out;
    },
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
