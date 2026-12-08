// Creates the DEMO accounts in Firebase Authentication (Email/Password) for every user in
// ../docs/sample-data/users.json, then writes each real firebaseUid back into users.json
// (firebaseUid) and companies.json (ownerFirebaseUid), ready to load into the MockAPI resources.
//
// Run from the Angular-Project folder (Node 18+):
//   node scripts/seed-firebase-users.mjs           create accounts + write the uids
//   node scripts/seed-firebase-users.mjs --dry     only print what would be created
//
// Uses only the PUBLIC web apiKey from src/environments/environment.ts (no admin key, no secrets).
// Demo password only (same for every demo account). Never use a real password here.
// Roles live in MockAPI, not in Firebase.
import { readFileSync, writeFileSync } from 'node:fs';

const DRY = process.argv.includes('--dry');
const PASSWORD = process.env.SEED_PASSWORD ?? 'Smart2026!';
const USERS_FILE = '../docs/sample-data/users.json';
const COMPANIES_FILE = '../docs/sample-data/companies.json';

const users = JSON.parse(readFileSync(USERS_FILE, 'utf8'));
const companies = JSON.parse(readFileSync(COMPANIES_FILE, 'utf8'));

const env = readFileSync('src/environments/environment.ts', 'utf8');
const apiKey = /apiKey:\s*'([^']+)'/.exec(env)?.[1];
if (!apiKey) throw new Error('apiKey not found in src/environments/environment.ts');

const BASE = 'https://identitytoolkit.googleapis.com/v1/accounts';
async function call(path, body) {
  const res = await fetch(`${BASE}:${path}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, data: await res.json() };
}

async function ensureUser(u) {
  const body = { email: u.email, password: PASSWORD, returnSecureToken: true };
  const created = await call('signUp', body);
  if (created.ok) return { uid: created.data.localId, state: 'created' };
  if (created.data?.error?.message === 'EMAIL_EXISTS') {
    const login = await call('signInWithPassword', body);
    if (login.ok) return { uid: login.data.localId, state: 'exists' };
    throw new Error(`${u.email} exists with a different password (set SEED_PASSWORD or reset it in the Firebase console)`);
  }
  throw new Error(`${u.email}: ${created.data?.error?.message ?? 'unknown error'}`);
}

if (DRY) {
  console.log(`DRY RUN. ${users.length} accounts, password: ${PASSWORD}`);
  for (const u of users) console.log(`${u.role.padEnd(16)} ${u.status.padEnd(9)} ${u.email}`);
  process.exit(0);
}

const uidByUserId = new Map();
for (const u of users) {
  const { uid, state } = await ensureUser(u);
  u.firebaseUid = uid;
  uidByUserId.set(u.id, uid);
  console.log(`${state.padEnd(8)} ${u.role.padEnd(16)} ${u.email}  uid=${uid}`);
}
for (const c of companies) c.ownerFirebaseUid = uidByUserId.get(c.ownerUserId) ?? c.ownerFirebaseUid;

writeFileSync(USERS_FILE, JSON.stringify(users, null, 2) + '\n');
writeFileSync(COMPANIES_FILE, JSON.stringify(companies, null, 2) + '\n');
console.log(`\nUpdated ${USERS_FILE} and ${COMPANIES_FILE} (${users.length} users). Password for all: ${PASSWORD}`);
