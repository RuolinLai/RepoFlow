// Firebase setup for the website.
// This config is public by design: it only says which project to talk to.
// What users can read and write is controlled by the Firestore security rules.
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyB9LW48nTJI8w7awEFKuUTAElkY3xNXSpU',
  authDomain: 'repoflow-f16b4.firebaseapp.com',
  projectId: 'repoflow-f16b4',
  storageBucket: 'repoflow-f16b4.firebasestorage.app',
  messagingSenderId: '200403238433',
  appId: '1:200403238433:web:67a3d79d98819f2b0ced60',
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
