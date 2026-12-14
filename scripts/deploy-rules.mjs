// Publish firestore.rules with the service account, without the Firebase CLI.
// Run: node scripts/deploy-rules.mjs   (needs service-account.json, or FIREBASE_SERVICE_ACCOUNT)
import { readFile } from 'node:fs/promises';
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';

const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || await readFile(new URL('../service-account.json', import.meta.url), 'utf8'));
initializeApp({ credential: cert(key) });
const source = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const ruleset = await getSecurityRules().releaseFirestoreRulesetFromSource(source);
console.log(`Published firestore.rules to ${key.project_id} as ${ruleset.name}`);
