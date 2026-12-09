// Stand-in for 'firebase/auth' in the unit tests: a tiny in-memory login service with the same function names.
// It proves how AuthService REACTS to Firebase results. It does NOT prove that real Firebase behaves this way:
// that needs the real Firebase project and a browser (docs/AUTHORIZATION.md, "Firebase verification").

export interface FakeAccount {
  uid: string;
  email: string;
  password: string;
  emailVerified: boolean;
  providers: string[];
  user: FakeUser;
}
export interface FakeUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  providerData: { providerId: string }[];
  getIdToken(force?: boolean): Promise<string>;
  reload(): Promise<void>;
}
type Listener = (u: FakeUser | null) => void;

export const fb = {
  accounts: new Map<string, FakeAccount>(),
  current: null as FakeUser | null,
  listeners: [] as Listener[],
  log: [] as string[],
  /** operation -> Firebase error code to throw, e.g. { createUser: 'auth/network-request-failed' } */
  fail: {} as Record<string, string>,
  seq: 0,
  reset(): void {
    this.accounts.clear();
    this.current = null;
    this.listeners = [];
    this.log = [];
    this.fail = {};
    this.seq = 0;
  },
  /** Adds an account to the fake login service (as if it was registered earlier). */
  addAccount(email: string, password: string, opts: { emailVerified?: boolean; providers?: string[]; uid?: string } = {}): FakeAccount {
    const uid = opts.uid ?? `fbuid-${++this.seq}`;
    const acc = { uid, email, password, emailVerified: opts.emailVerified ?? true, providers: opts.providers ?? ['password'] } as FakeAccount;
    acc.user = {
      uid,
      email,
      emailVerified: acc.emailVerified,
      providerData: acc.providers.map((providerId) => ({ providerId })),
      getIdToken: async () => 'fake-token',
      reload: async () => void (acc.user.emailVerified = acc.emailVerified),
    };
    this.accounts.set(email, acc);
    return acc;
  },
  emit(): void {
    const user = this.current;
    for (const l of this.listeners) queueMicrotask(() => l(user));
  },
};

const failIf = (op: string): void => {
  const code = fb.fail[op];
  if (code) throw Object.assign(new Error(code), { code });
};

export const getAuth = (): { readonly currentUser: FakeUser | null } => ({ get currentUser() { return fb.current; } });

export const onAuthStateChanged = (_auth: unknown, cb: Listener): (() => void) => {
  fb.listeners.push(cb);
  queueMicrotask(() => cb(fb.current));
  return () => void (fb.listeners = fb.listeners.filter((l) => l !== cb));
};

export const createUserWithEmailAndPassword = async (_a: unknown, email: string, password: string) => {
  failIf('createUser');
  if (fb.accounts.has(email)) throw Object.assign(new Error('exists'), { code: 'auth/email-already-in-use' });
  const acc = fb.addAccount(email, password, { emailVerified: false });
  fb.log.push(`createUser:${email}`);
  fb.current = acc.user;
  fb.emit();
  return { user: acc.user };
};

export const signInWithEmailAndPassword = async (_a: unknown, email: string, password: string) => {
  failIf('signIn');
  const acc = fb.accounts.get(email);
  if (!acc || acc.password !== password) throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
  fb.current = acc.user;
  fb.emit();
  return { user: acc.user };
};

export const signOut = async (): Promise<void> => {
  fb.log.push('signOut');
  fb.current = null;
  fb.emit();
};

export const sendEmailVerification = async (u: FakeUser): Promise<void> => {
  failIf('sendVerification');
  fb.log.push(`sendVerification:${u.email}`);
};

export const sendPasswordResetEmail = async (_a: unknown, email: string): Promise<void> => {
  failIf('sendReset');
  if (!fb.accounts.has(email)) throw Object.assign(new Error('none'), { code: 'auth/user-not-found' });
  fb.log.push(`sendReset:${email}`);
};

export const deleteUser = async (u: FakeUser): Promise<void> => {
  fb.log.push(`deleteUser:${u.email}`);
  fb.accounts.delete(u.email ?? '');
  fb.current = null;
  fb.emit();
};

export const EmailAuthProvider = { credential: (email: string, password: string) => ({ email, password }) };

export const reauthenticateWithCredential = async (u: FakeUser, cred: { email: string; password: string }): Promise<void> => {
  failIf('reauth');
  const acc = fb.accounts.get(u.email ?? '');
  if (!acc || acc.password !== cred.password) throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
  fb.log.push('reauth');
};

export const updatePassword = async (u: FakeUser, password: string): Promise<void> => {
  fb.log.push('updatePassword');
  const acc = fb.accounts.get(u.email ?? '');
  if (acc) acc.password = password;
};

export const verifyBeforeUpdateEmail = async (_u: FakeUser, email: string): Promise<void> => {
  fb.log.push(`verifyBeforeUpdateEmail:${email}`);
};

// Passkey / OpenID Connect sign-in is not simulated: it needs a real provider and a browser.
export class OAuthProvider {
  constructor(readonly providerId: string) {}
  setCustomParameters(): void {}
}
const notSimulated = async (): Promise<never> => {
  throw Object.assign(new Error('not simulated'), { code: 'auth/operation-not-allowed' });
};
export const linkWithPopup = notSimulated;
export const signInWithPopup = notSimulated;
export const unlink = notSimulated;
export const getAdditionalUserInfo = (): null => null;
