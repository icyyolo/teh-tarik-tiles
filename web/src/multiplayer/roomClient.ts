import { currentUser, initAuth } from '../auth/auth.js';
import type { Claim } from '../engine/index.js';
import {
  RoomAction,
  RoomDoc,
  SeatIndex,
  assignSeatForPlayer,
  createRoomDoc,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  vacateSeatForPlayer,
} from './roomLogic.js';

const GUEST_ID_KEY = 'ttt-guest-uid';
const GUEST_NAME_KEY = 'ttt-guest-name';

export interface ClientIdentity {
  uid: string;
  name: string;
}

export interface RoomSessionState {
  room: RoomDoc | null;
  localSeat: SeatIndex | null;
  isHost: boolean;
  identity: ClientIdentity;
}

type SessionListener = (session: RoomSessionState) => void;

interface FirestoreBundle {
  db: import('firebase/firestore').Firestore;
  doc: typeof import('firebase/firestore').doc;
  getDoc: typeof import('firebase/firestore').getDoc;
  setDoc: typeof import('firebase/firestore').setDoc;
  updateDoc: typeof import('firebase/firestore').updateDoc;
  onSnapshot: typeof import('firebase/firestore').onSnapshot;
  runTransaction: typeof import('firebase/firestore').runTransaction;
}

let fsBundlePromise: Promise<FirestoreBundle> | null = null;

async function getFirestoreBundle(): Promise<FirestoreBundle> {
  if (!fsBundlePromise) {
    fsBundlePromise = (async () => {
      initAuth();
      const [appMod, fsMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/firestore'),
      ]);
      let apps = appMod.getApps();
      if (apps.length === 0) {
        // Wait briefly for auth's lazy init, or fall back to reading default app after microtask.
        await new Promise((r) => setTimeout(r, 150));
        apps = appMod.getApps();
      }
      if (apps.length === 0) {
        throw new Error('Firebase is not initialized yet. Please try again in a moment.');
      }
      return {
        db: fsMod.getFirestore(apps[0]),
        doc: fsMod.doc,
        getDoc: fsMod.getDoc,
        setDoc: fsMod.setDoc,
        updateDoc: fsMod.updateDoc,
        onSnapshot: fsMod.onSnapshot,
        runTransaction: fsMod.runTransaction,
      };
    })().catch((err) => {
      fsBundlePromise = null;
      throw err;
    });
  }
  return fsBundlePromise;
}

export function getClientIdentity(customName?: string): ClientIdentity {
  const user = currentUser();
  if (user) {
    const trimmed = customName?.trim();
    return {
      uid: user.uid,
      name: trimmed || user.name.split(/\s+/)[0] || 'Player',
    };
  }

  let uid = '';
  let savedName = '';
  try {
    uid = localStorage.getItem(GUEST_ID_KEY) ?? '';
    if (!uid) {
      uid = `guest-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(GUEST_ID_KEY, uid);
    }
    savedName = localStorage.getItem(GUEST_NAME_KEY) ?? '';
    if (customName && customName.trim()) {
      savedName = customName.trim().slice(0, 20);
      localStorage.setItem(GUEST_NAME_KEY, savedName);
    }
  } catch {
    uid = `guest-${Math.random().toString(36).slice(2, 10)}`;
  }

  const fallback = `Guest ${uid.slice(-4).toUpperCase()}`;
  return {
    uid,
    name: customName?.trim().slice(0, 20) || savedName || fallback,
  };
}

export class RoomClient {
  private room: RoomDoc | null = null;
  private unsubscribeSnap: (() => void) | null = null;
  private listeners = new Set<SessionListener>();
  private identity: ClientIdentity = getClientIdentity();

  getSession(): RoomSessionState {
    const room = this.room;
    const seatObj = room?.seats.find((s) => !s.isBot && s.uid === this.identity.uid) ?? null;
    return {
      room,
      localSeat: seatObj ? seatObj.seat : null,
      isHost: Boolean(room && room.hostUid === this.identity.uid),
      identity: this.identity,
    };
  }

  onChange(listener: SessionListener): () => void {
    this.listeners.add(listener);
    listener(this.getSession());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSession();
    for (const cb of this.listeners) {
      try {
        cb(snap);
      } catch (err) {
        console.warn('[room] listener error:', err);
      }
    }
  }

  async createRoom(displayName?: string): Promise<RoomDoc> {
    await this.leaveRoom();
    this.identity = getClientIdentity(displayName);
    const fs = await getFirestoreBundle();

    let chosenCode = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateRoomCode();
      const ref = fs.doc(fs.db, 'rooms', candidate);
      const existing = await fs.getDoc(ref);
      if (!existing.exists()) {
        chosenCode = candidate;
        break;
      }
    }
    if (!chosenCode) {
      chosenCode = generateRoomCode();
    }

    const roomDoc = createRoomDoc(chosenCode, this.identity.uid, this.identity.name, Date.now(), Date.now());
    const ref = fs.doc(fs.db, 'rooms', chosenCode);
    await fs.setDoc(ref, roomDoc);
    this.subscribe(fs, chosenCode);
    this.room = roomDoc;
    this.emit();
    return roomDoc;
  }

  async joinRoom(rawCode: string, displayName?: string): Promise<RoomDoc> {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new Error('Please enter a 4-letter room code.');
    }

    await this.leaveRoom();
    this.identity = getClientIdentity(displayName);
    const fs = await getFirestoreBundle();
    const ref = fs.doc(fs.db, 'rooms', code);

    const joinedDoc = await fs.runTransaction(fs.db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error(`Room ${code} was not found.`);
      }
      const data = snap.data() as RoomDoc;
      const assigned = assignSeatForPlayer(data.seats, this.identity.uid, this.identity.name);
      if (!assigned) {
        throw new Error(`Room ${code} already has 4 players seated.`);
      }
      const next: RoomDoc = {
        ...data,
        seats: assigned.seats,
        updatedAt: Date.now(),
      };
      tx.set(ref, next);
      return next;
    });

    this.subscribe(fs, code);
    this.room = joinedDoc;
    this.emit();
    return joinedDoc;
  }

  private subscribe(fs: FirestoreBundle, code: string): void {
    if (this.unsubscribeSnap) {
      this.unsubscribeSnap();
      this.unsubscribeSnap = null;
    }
    const ref = fs.doc(fs.db, 'rooms', code);
    this.unsubscribeSnap = fs.onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          this.room = null;
          this.emit();
          return;
        }
        this.room = snap.data() as RoomDoc;
        this.emit();
      },
      (err) => {
        console.warn('[room] Firestore snapshot error:', err);
      },
    );
  }

  async startHand(): Promise<void> {
    const room = this.room;
    if (!room || room.hostUid !== this.identity.uid) return;
    const fs = await getFirestoreBundle();
    const ref = fs.doc(fs.db, 'rooms', room.code);
    await fs.updateDoc(ref, {
      status: 'playing',
      seed: Date.now(),
      handNumber: (room.handNumber ?? 0) + 1,
      actions: [],
      pendingClaims: {},
      updatedAt: Date.now(),
    });
  }

  async appendAction(action: RoomAction, expectedActionCount: number): Promise<boolean> {
    const room = this.room;
    if (!room) return false;
    const fs = await getFirestoreBundle();
    const ref = fs.doc(fs.db, 'rooms', room.code);

    return fs.runTransaction(fs.db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as RoomDoc;
      if (data.status !== 'playing') return false;
      if (data.actions.length !== expectedActionCount) return false;

      const nextActions = [...data.actions, action];
      tx.update(ref, {
        actions: nextActions,
        pendingClaims: {},
        updatedAt: Date.now(),
      });
      return true;
    });
  }

  async submitPendingClaim(seat: SeatIndex, claim: Claim): Promise<void> {
    const room = this.room;
    if (!room) return;
    const fs = await getFirestoreBundle();
    const ref = fs.doc(fs.db, 'rooms', room.code);
    await fs.updateDoc(ref, {
      [`pendingClaims.${seat}`]: claim,
      updatedAt: Date.now(),
    });
  }

  async leaveRoom(): Promise<void> {
    const room = this.room;
    if (this.unsubscribeSnap) {
      this.unsubscribeSnap();
      this.unsubscribeSnap = null;
    }
    this.room = null;
    this.emit();

    if (!room) return;
    try {
      const fs = await getFirestoreBundle();
      const ref = fs.doc(fs.db, 'rooms', room.code);
      await fs.runTransaction(fs.db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as RoomDoc;
        const nextSeats = vacateSeatForPlayer(data.seats, this.identity.uid);
        const nextHost =
          data.hostUid === this.identity.uid
            ? nextSeats.find((s) => !s.isBot && s.uid)?.uid ?? data.hostUid
            : data.hostUid;
        tx.update(ref, {
          seats: nextSeats,
          hostUid: nextHost,
          updatedAt: Date.now(),
        });
      });
    } catch (err) {
      console.warn('[room] Failed to vacate seat cleanly:', err);
    }
  }
}
