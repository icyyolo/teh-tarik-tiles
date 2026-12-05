import './auth.css';

export interface AuthUser {
  uid: string;
  name: string;
  photoURL: string | null;
}

type UserListener = (user: AuthUser | null) => void;

type FirebaseAppModule = typeof import('firebase/app');
type FirebaseAuthModule = typeof import('firebase/auth');

interface FirebaseContext {
  appMod: FirebaseAppModule;
  authMod: FirebaseAuthModule;
  auth: import('firebase/auth').Auth;
}

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyArIu3GDGg5kGusBi82qJyyagyCEbx_wcs',
  authDomain: 'justbuildlah26sin-6760.firebaseapp.com',
  projectId: 'justbuildlah26sin-6760',
  appId: '1:537169250566:web:63d5c2febd247e210df687',
  messagingSenderId: '537169250566',
  storageBucket: 'justbuildlah26sin-6760.firebasestorage.app',
} as const;

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
]);

let cachedUser: AuthUser | null = null;
let initialized = false;
let firebaseCtxPromise: Promise<FirebaseContext | null> | null = null;
const listeners = new Set<UserListener>();

function getFirebaseConfig() {
  const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
  return {
    apiKey: env.VITE_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain,
    projectId: env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId,
    appId: env.VITE_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId,
    messagingSenderId: DEFAULT_FIREBASE_CONFIG.messagingSenderId,
    storageBucket: DEFAULT_FIREBASE_CONFIG.storageBucket,
  };
}

function toAuthUser(fbUser: import('firebase/auth').User | null): AuthUser | null {
  if (!fbUser) return null;
  const fallbackName = fbUser.email ? fbUser.email.split('@')[0] : 'Player';
  return {
    uid: fbUser.uid,
    name: fbUser.displayName?.trim() || fallbackName || 'Player',
    photoURL: fbUser.photoURL ?? null,
  };
}

function setUser(next: AuthUser | null): void {
  const unchanged =
    cachedUser?.uid === next?.uid &&
    cachedUser?.name === next?.name &&
    cachedUser?.photoURL === next?.photoURL;
  if (unchanged) return;
  cachedUser = next;
  for (const cb of listeners) {
    try {
      cb(cachedUser);
    } catch (err) {
      console.warn('[auth] User listener failed:', err);
    }
  }
}

async function loadFirebase(): Promise<FirebaseContext | null> {
  if (!firebaseCtxPromise) {
    firebaseCtxPromise = (async () => {
      try {
        const [appMod, authMod] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
        ]);
        const existing = appMod.getApps();
        const app = existing.length > 0 ? existing[0] : appMod.initializeApp(getFirebaseConfig());
        const auth = authMod.getAuth(app);
        return { appMod, authMod, auth };
      } catch (err) {
        console.warn('[auth] Firebase failed to initialize; continuing in guest mode:', err);
        firebaseCtxPromise = null;
        return null;
      }
    })();
  }
  return firebaseCtxPromise;
}

export function initAuth(): void {
  if (initialized) return;
  initialized = true;

  void loadFirebase().then((ctx) => {
    if (!ctx) return;
    try {
      ctx.authMod.onAuthStateChanged(
        ctx.auth,
        (fbUser) => {
          setUser(toAuthUser(fbUser));
        },
        (err) => {
          console.warn('[auth] Auth state listener error:', err);
        },
      );

      void ctx.authMod.getRedirectResult(ctx.auth).catch((err) => {
        console.warn('[auth] Redirect sign-in error:', err);
      });
    } catch (err) {
      console.warn('[auth] Failed to subscribe to Firebase auth state:', err);
    }
  });
}

export function onUser(cb: UserListener): () => void {
  listeners.add(cb);
  try {
    cb(cachedUser);
  } catch (err) {
    console.warn('[auth] User listener failed:', err);
  }
  return () => {
    listeners.delete(cb);
  };
}

export function currentUser(): AuthUser | null {
  return cachedUser;
}

export async function signIn(): Promise<void> {
  initAuth();
  const ctx = await loadFirebase();
  if (!ctx) return;

  const provider = new ctx.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await ctx.authMod.signInWithPopup(ctx.auth, provider);
    setUser(toAuthUser(result.user));
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (POPUP_FALLBACK_CODES.has(code)) {
      try {
        await ctx.authMod.signInWithRedirect(ctx.auth, provider);
      } catch (redirectErr) {
        console.warn('[auth] Google redirect sign-in failed:', redirectErr);
      }
      return;
    }

    console.warn('[auth] Google sign-in did not complete:', err);
  }
}

export async function signOut(): Promise<void> {
  const ctx = await loadFirebase();
  if (!ctx) {
    setUser(null);
    return;
  }

  try {
    await ctx.authMod.signOut(ctx.auth);
    setUser(null);
  } catch (err) {
    console.warn('[auth] Sign-out failed:', err);
  }
}

function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Player';
  return trimmed.split(/\s+/)[0] || 'Player';
}

export function mountSignIn(el: HTMLElement): () => void {
  initAuth();

  const root = document.createElement('div');
  root.className = 'ttt-auth-root';
  el.replaceChildren(root);

  let busy = false;

  const render = (user: AuthUser | null) => {
    root.replaceChildren();

    if (!user) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ttt-auth-btn ttt-auth-signin';
      btn.disabled = busy;

      const badge = document.createElement('span');
      badge.className = 'ttt-auth-g-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = 'G';

      const label = document.createElement('span');
      label.textContent = busy ? 'Signing in…' : 'Sign in with Google';

      btn.append(badge, label);
      btn.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        render(cachedUser);
        void signIn().finally(() => {
          busy = false;
          render(cachedUser);
        });
      });

      root.append(btn);
      return;
    }

    const chip = document.createElement('div');
    chip.className = 'ttt-auth-chip';

    const firstName = getFirstName(user.name);
    const makeFallbackAvatar = () => {
      const fallback = document.createElement('span');
      fallback.className = 'ttt-auth-avatar-fallback';
      fallback.setAttribute('aria-hidden', 'true');
      fallback.textContent = firstName.charAt(0).toUpperCase();
      return fallback;
    };

    if (user.photoURL) {
      const img = document.createElement('img');
      img.className = 'ttt-auth-avatar';
      img.src = user.photoURL;
      img.alt = firstName;
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        img.replaceWith(makeFallbackAvatar());
      });
      chip.append(img);
    } else {
      chip.append(makeFallbackAvatar());
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'ttt-auth-name';
    nameEl.textContent = firstName;

    const signOutBtn = document.createElement('button');
    signOutBtn.type = 'button';
    signOutBtn.className = 'ttt-auth-btn ttt-auth-signout';
    signOutBtn.disabled = busy;
    signOutBtn.textContent = busy ? '…' : 'Sign out';
    signOutBtn.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      render(cachedUser);
      void signOut().finally(() => {
        busy = false;
        render(cachedUser);
      });
    });

    chip.append(nameEl, signOutBtn);
    root.append(chip);
  };

  const unsubscribe = onUser(render);

  return () => {
    unsubscribe();
    root.remove();
  };
}
