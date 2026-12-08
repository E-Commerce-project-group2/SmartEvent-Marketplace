// Creates DEMO accounts in Firebase Authentication (Email/Password) and writes
// docs/sample-data/users.json (with each firebaseUid) to load into the MockAPI `users` resource.
//
// Run from the Angular-Project folder (Node 18+):
//   node scripts/seed-firebase-users.mjs           create accounts + write users.json
//   node scripts/seed-firebase-users.mjs --dry     only print what would be created
//
// Uses only the PUBLIC web apiKey from src/environments/environment.ts (no admin key, no secrets).
// Demo password only. Never use a real password here. Roles live in MockAPI, not in Firebase.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const DRY = process.argv.includes('--dry');
const PASSWORD = process.env.SEED_PASSWORD ?? 'Demo@12345';

const USERS = [
  { email: 'admin@smartevent.test', name: 'Admin Demo', role: 'admin', status: 'active' },
  { email: 'customer2@smartevent.test', name: 'Customer Two', role: 'customer', status: 'active' },
  { email: 'company1@smartevent.test', name: 'Company One (approved)', role: 'company', status: 'active' },
  { email: 'provider1@smartevent.test', name: 'Provider One (approved)', role: 'service_provider', status: 'active' },
];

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
    throw new Error(`${u.email} exists with a different password (set SEED_PASSWORD or delete it in the console)`);
  }
  throw new Error(`${u.email}: ${created.data?.error?.message ?? 'unknown error'}`);
}

if (DRY) {
  console.log(`DRY RUN. Password: ${PASSWORD}`);
  for (const u of USERS) console.log(`${u.role.padEnd(16)} ${u.status.padEnd(8)} ${u.email}`);
  process.exit(0);
}

const out = [];
for (const u of USERS) {
  const { uid, state } = await ensureUser(u);
  console.log(`${state.padEnd(8)} ${u.role.padEnd(16)} ${u.email}  uid=${uid}`);
  out.push({ firebaseUid: uid, email: u.email, name: u.name, role: u.role, status: u.status, addresses: [], preferences: {} });
}
mkdirSync('docs/sample-data', { recursive: true });
writeFileSync('docs/sample-data/users.json', JSON.stringify(out, null, 2) + '\n');
console.log(`\nWrote docs/sample-data/users.json (${out.length} users). Password for all: ${PASSWORD}`);
