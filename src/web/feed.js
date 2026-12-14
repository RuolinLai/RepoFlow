// Reads the pool from Firestore one page at a time.
// Phase 3 orders by stars; phase 7 replaces this with the recommendation mix.
// A channel (src/web/categories.js) is a filter on the pages: the pool is small,
// so reading on until a page is full costs little and needs no index.
import { collection, query, orderBy, limit, startAfter, getDocs } from 'firebase/firestore';
import { db } from '../firebase.js';
import { inCategory } from './categories.js';

export const PAGE_SIZE = 24;

/** @param {string|null} [category] a channel id, or null for everything */
export function createFeed(category = null) {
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
          if (inCategory(repo, category)) out.push(repo);
        }
        if (!category) break;
      }
      return out;
    },
  };
}
