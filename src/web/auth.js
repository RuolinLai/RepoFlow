// Sign-in (DESIGN.md 2.3): Google accounts through Firebase Auth.
// Reading the pool needs no account; liking, saving and commenting do.
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { app } from '../firebase.js';

const auth = getAuth(app);

// undefined until Firebase has restored the session (or found none), then a user or null.
let user;
const listeners = new Set();
let markReady;
const ready = new Promise(resolve => { markReady = resolve; });

onAuthStateChanged(auth, u => {
  user = u;
  markReady();
  for (const cb of listeners) cb(u);
});

/** The signed-in user, or null (also while the session is still being restored). */
export const currentUser = () => user ?? null;

/** The signed-in user or null, once Firebase has restored the session. */
export const knownUser = () => ready.then(() => user ?? null);

/**
 * Call cb with the user now (once known) and on every sign-in or sign-out.
 * @returns {() => void} stops listening
 */
export function onUser(cb, signal) {
  listeners.add(cb);
  if (user !== undefined) cb(user);
  const stop = () => listeners.delete(cb);
  signal?.addEventListener('abort', stop, { once: true });
  return stop;
}

/** Opens Google's sign-in window. The user, or null if they closed it. */
export async function signIn() {
  try {
    const result = await signInWithPopup(auth, new GoogleAuthProvider());
    return result.user;
  } catch (e) {
    if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return null;
    throw e;
  }
}

export const signOutUser = () => signOut(auth);

/** The signed-in user, asking them to sign in first if needed; null if they decline. */
export async function requireUser() {
  await ready;
  return user || signIn();
}
