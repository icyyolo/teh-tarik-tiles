import type { AuthUser } from '../auth/auth.js';
import {
  AwardXpResult,
  CosmeticCategory,
  CosmeticItem,
  PassState,
  XpReason,
  awardXp,
  claimAllPending,
  claimMission,
  claimTier,
  createDefaultPassState,
  equipCosmetic,
  mergePassStates,
  sanitizePassState,
} from './battlePass.js';

export const PASS_STORAGE_KEY = 'ttt-battle-pass-v1';

type PassListener = (state: PassState, syncedToCloud: boolean) => void;

interface FirestoreContext {
  db: import('firebase/firestore').Firestore;
  doc: typeof import('firebase/firestore').doc;
  getDoc: typeof import('firebase/firestore').getDoc;
  setDoc: typeof import('firebase/firestore').setDoc;
}

let firestoreCtxPromise: Promise<FirestoreContext | null> | null = null;

async function loadFirestore(): Promise<FirestoreContext | null> {
  if (!firestoreCtxPromise) {
    firestoreCtxPromise = (async () => {
      try {
        const [appMod, fsMod] = await Promise.all([
          import('firebase/app'),
          import('firebase/firestore'),
        ]);
        const apps = appMod.getApps();
        if (apps.length === 0) return null;
        const db = fsMod.getFirestore(apps[0]);
        return {
          db,
          doc: fsMod.doc,
          getDoc: fsMod.getDoc,
          setDoc: fsMod.setDoc,
        };
      } catch (err) {
        console.warn('[pass] Firestore unavailable; using localStorage:', err);
        firestoreCtxPromise = null;
        return null;
      }
    })();
  }
  return firestoreCtxPromise;
}

function readLocalState(): PassState {
  try {
    if (typeof localStorage === 'undefined') return createDefaultPassState();
    const raw = localStorage.getItem(PASS_STORAGE_KEY);
    if (!raw) return createDefaultPassState();
    return sanitizePassState(JSON.parse(raw));
  } catch {
    return createDefaultPassState();
  }
}

function writeLocalState(state: PassState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PASS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

export class BattlePassStore {
  private state: PassState;
  private uid: string | null = null;
  private syncedToCloud = false;
  private readonly listeners = new Set<PassListener>();

  constructor(initial?: PassState) {
    this.state = initial ? sanitizePassState(initial) : readLocalState();
  }

  getState(): PassState {
    return this.state;
  }

  isSyncedToCloud(): boolean {
    return this.syncedToCloud;
  }

  onChange(listener: PassListener): () => void {
    this.listeners.add(listener);
    listener(this.state, this.syncedToCloud);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) {
      try {
        cb(this.state, this.syncedToCloud);
      } catch (err) {
        console.warn('[pass] Listener error:', err);
      }
    }
  }

  award(reason: XpReason): AwardXpResult {
    const result = awardXp(this.state, reason);
    this.state = result.nextState;
    writeLocalState(this.state);
    this.emit();
    void this.saveToCloud();
    return result;
  }

  claimTier(tier: number): CosmeticItem[] | null {
    const res = claimTier(this.state, tier);
    if (!res) return null;
    this.state = res.nextState;
    writeLocalState(this.state);
    this.emit();
    void this.saveToCloud();
    return res.items;
  }

  claimMission(missionId: string): AwardXpResult | null {
    const res = claimMission(this.state, missionId);
    if (!res) return null;
    this.state = res.nextState;
    writeLocalState(this.state);
    this.emit();
    void this.saveToCloud();
    return res;
  }

  claimAll(): { missionsClaimed: number; tiersClaimed: number; xpAdded: number } {
    const res = claimAllPending(this.state);
    if (res.missionsClaimed > 0 || res.tiersClaimed > 0) {
      this.state = res.nextState;
      writeLocalState(this.state);
      this.emit();
      void this.saveToCloud();
    }
    return {
      missionsClaimed: res.missionsClaimed,
      tiersClaimed: res.tiersClaimed,
      xpAdded: res.xpAdded,
    };
  }

  equip(category: CosmeticCategory, itemId: string): boolean {
    const next = equipCosmetic(this.state, category, itemId);
    if (next === this.state) return false;
    this.state = next;
    writeLocalState(this.state);
    this.emit();
    void this.saveToCloud();
    return true;
  }

  async syncUser(user: AuthUser | null): Promise<void> {
    if (!user) {
      this.uid = null;
      this.syncedToCloud = false;
      this.emit();
      return;
    }

    this.uid = user.uid;
    const ctx = await loadFirestore();
    if (!ctx || this.uid !== user.uid) {
      this.syncedToCloud = false;
      this.emit();
      return;
    }

    try {
      const ref = ctx.doc(ctx.db, 'users', user.uid);
      const snap = await ctx.getDoc(ref);
      if (this.uid !== user.uid) return;

      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const remote = sanitizePassState(data.battlePass ?? data);
        this.state = mergePassStates(this.state, remote);
        writeLocalState(this.state);
      }

      await ctx.setDoc(
        ref,
        {
          displayName: user.name,
          battlePass: this.state,
          updatedAt: Date.now(),
        },
        { merge: true },
      );

      if (this.uid === user.uid) {
        this.syncedToCloud = true;
        this.emit();
      }
    } catch (err) {
      console.warn('[pass] Cloud sync skipped; continuing with local save:', err);
      this.syncedToCloud = false;
      this.emit();
    }
  }

  private async saveToCloud(): Promise<void> {
    const activeUid = this.uid;
    if (!activeUid) return;
    const ctx = await loadFirestore();
    if (!ctx || this.uid !== activeUid) return;

    try {
      const ref = ctx.doc(ctx.db, 'users', activeUid);
      await ctx.setDoc(
        ref,
        {
          battlePass: this.state,
          updatedAt: Date.now(),
        },
        { merge: true },
      );
      if (this.uid === activeUid && !this.syncedToCloud) {
        this.syncedToCloud = true;
        this.emit();
      }
    } catch (err) {
      console.warn('[pass] Failed to save progress to Firestore:', err);
    }
  }
}
