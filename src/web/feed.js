// Reads the pool from Firestore one page at a time.
// Phase 3 orders by stars; phase 7 replaces this with the recommendation mix.
import { collection, query, orderBy, limit, startAfter, getDocs } from 'firebase/firestore';
import { db } from '../firebase.js';

export const PAGE_SIZE = 24;

export function createFeed() {
  let cursor = null;
  let done = false;
  return {
    get done() { return done; },
    async next() {
      if (done) return [];
      const parts = [collection(db, 'repos'), orderBy('stars', 'desc'), limit(PAGE_SIZE)];
      if (cursor) parts.push(startAfter(cursor));
      const snap = await getDocs(query(...parts));
      if (snap.docs.length < PAGE_SIZE) done = true;
      cursor = snap.docs.at(-1) ?? cursor;
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
  };
}
