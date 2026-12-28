import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
  TOURNAMENT_ID,
} from './config';
import {
  MatchSlot,
  ParticipantRecord,
  SeatSide,
  TournamentState,
  TournamentStatus,
} from '../types';
import {
  applyMatchWinner,
  countFilledSeats,
  createEmptyMatches,
  createEmptyTournamentState,
  makeMatchKey,
  normalizeMatches,
  sanitizeCompetitorName,
  sanitizeRoulettePool,
} from '../tournament/bracketEngine';

const TOURNAMENT_PATH = `tournaments/${TOURNAMENT_ID}`;
const PARTICIPANTS_PATH = `tournaments/${TOURNAMENT_ID}/participants`;

/**
 * Checks whether the currently signed-in Firebase Auth user is a verified Owner/Admin.
 */
export async function checkIsOwner(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists() && adminSnap.data()?.role === 'owner';
  } catch {
    return false;
  }
}

/**
 * Real-time public subscription to the main 64-seat championship tournament document.
 */
export function subscribeTournament(
  onData: (state: TournamentState) => void,
  onError?: (err: unknown) => void
): () => void {
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(createEmptyTournamentState());
        return;
      }
      const data = snap.data();
      const matches = normalizeMatches(data.matches);
      const rawPool = Array.isArray(data.roulettePool)
        ? data.roulettePool.filter((v): v is string => typeof v === 'string')
        : [];
      const status: TournamentStatus =
        data.status === 'draft' ||
        data.status === 'drawing' ||
        data.status === 'active' ||
        data.status === 'completed'
          ? data.status
          : 'draft';

      onData({
        exists: true,
        status,
        pendingMatchIndex:
          typeof data.pendingMatchIndex === 'number' &&
          data.pendingMatchIndex >= -1 &&
          data.pendingMatchIndex <= 31
            ? data.pendingMatchIndex
            : -1,
        matches,
        champion: typeof data.champion === 'string' ? data.champion : '',
        roulettePool: sanitizeRoulettePool(rawPool),
        drawCount:
          typeof data.drawCount === 'number' && data.drawCount >= 0
            ? data.drawCount
            : countFilledSeats(matches),
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, TOURNAMENT_PATH);
      }
    }
  );
}

/**
 * Real-time public subscription to the permanently saved Participants directory.
 * Scoped with where('tournamentId', '==', TOURNAMENT_ID) to satisfy Firestore list rules.
 */
export function subscribeParticipants(
  onData: (list: ParticipantRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'tournaments', TOURNAMENT_ID, 'participants'),
    where('tournamentId', '==', TOURNAMENT_ID)
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: ParticipantRecord[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
        return {
          id: d.id,
          tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : TOURNAMENT_ID,
          name: typeof data.name === 'string' ? data.name : '',
          drawOrder: typeof data.drawOrder === 'number' ? data.drawOrder : 1,
          matchIndex: typeof data.matchIndex === 'number' ? data.matchIndex : 0,
          seatSide: data.seatSide === 'B' ? 'B' : 'A',
          ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
          createdAtMs: ts,
        };
      });
      items.sort((a, b) => a.drawOrder - b.drawOrder);
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, PARTICIPANTS_PATH);
      }
    }
  );
}

/**
 * Persists the owner's updated roulette pool list to Firestore.
 */
export async function syncRoulettePool(
  ownerUid: string,
  current: TournamentState,
  poolLabels: string[]
): Promise<void> {
  const cleanPool = sanitizeRoulettePool(poolLabels);
  const ref = doc(db, 'tournaments', TOURNAMENT_ID);

  try {
    if (!current.exists) {
      await setDoc(ref, {
        status: 'draft',
        pendingMatchIndex: -1,
        matches: createEmptyMatches(),
        champion: '',
        roulettePool: cleanPool,
        drawCount: 0,
        ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        roulettePool: cleanPool,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      current.exists ? OperationType.UPDATE : OperationType.CREATE,
      TOURNAMENT_PATH
    );
  }
}

/**
 * Atomically places a drawn competitor into their assigned Round-of-64 bracket seat
 * and records their permanent entry in /tournaments/main/participants/{seatId}.
 */
export async function placeParticipantInBracket(params: {
  ownerUid: string;
  current: TournamentState;
  name: string;
  matchIndex: number;
  seatSide: SeatSide;
  nextPendingMatchIndex: number;
  updatedPoolLabels: string[];
}): Promise<void> {
  const {
    ownerUid,
    current,
    name,
    matchIndex,
    seatSide,
    nextPendingMatchIndex,
    updatedPoolLabels,
  } = params;

  const cleanName = sanitizeCompetitorName(name);
  if (!cleanName) return;

  const nextMatches: Record<string, MatchSlot> = normalizeMatches(current.matches);
  const matchKey = makeMatchKey('R64', matchIndex);
  nextMatches[matchKey] = {
    ...nextMatches[matchKey],
    slotA: seatSide === 'A' ? cleanName : nextMatches[matchKey].slotA,
    slotB: seatSide === 'B' ? cleanName : nextMatches[matchKey].slotB,
  };

  const nextDrawCount = Math.min(64, countFilledSeats(nextMatches));
  const nextStatus: TournamentStatus = nextDrawCount >= 64 ? 'active' : 'drawing';
  const cleanPool = sanitizeRoulettePool(updatedPoolLabels);

  const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
  const participantId = `seat_${matchIndex}_${seatSide}`;
  const participantRef = doc(
    db,
    'tournaments',
    TOURNAMENT_ID,
    'participants',
    participantId
  );

  const batch = writeBatch(db);

  if (!current.exists) {
    batch.set(tournamentRef, {
      status: nextStatus,
      pendingMatchIndex: nextPendingMatchIndex,
      matches: nextMatches,
      champion: '',
      roulettePool: cleanPool,
      drawCount: nextDrawCount,
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(tournamentRef, {
      status: nextStatus,
      pendingMatchIndex: nextPendingMatchIndex,
      matches: nextMatches,
      roulettePool: cleanPool,
      drawCount: nextDrawCount,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(participantRef, {
    tournamentId: TOURNAMENT_ID,
    name: cleanName,
    drawOrder: Math.max(1, nextDrawCount),
    matchIndex,
    seatSide,
    ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TOURNAMENT_PATH} + ${participantId}`);
  }
}

/**
 * Advances or toggles a match winner in the 64-seat bracket (owner-only).
 */
export async function advanceTournamentMatchWinner(
  current: TournamentState,
  matchKey: string,
  side: SeatSide
): Promise<boolean> {
  if (!current.exists) return false;

  const result = applyMatchWinner(current.matches, current.champion, matchKey, side);
  if (!result) return false;

  const ref = doc(db, 'tournaments', TOURNAMENT_ID);
  try {
    await updateDoc(ref, {
      status: result.status,
      matches: result.matches,
      champion: result.champion,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, TOURNAMENT_PATH);
  }
}

/**
 * Resets the entire 64-seat tournament bracket and clears all participant documents atomically (owner-only).
 */
export async function resetTournamentBracket(
  ownerUid: string,
  current: TournamentState,
  existingParticipants: ParticipantRecord[]
): Promise<void> {
  const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
  const batch = writeBatch(db);

  if (!current.exists) {
    batch.set(tournamentRef, {
      status: 'draft',
      pendingMatchIndex: -1,
      matches: createEmptyMatches(),
      champion: '',
      roulettePool: [],
      drawCount: 0,
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(tournamentRef, {
      status: 'draft',
      pendingMatchIndex: -1,
      matches: createEmptyMatches(),
      champion: '',
      roulettePool: [],
      drawCount: 0,
      updatedAt: serverTimestamp(),
    });
  }

  for (const participant of existingParticipants) {
    const pRef = doc(db, 'tournaments', TOURNAMENT_ID, 'participants', participant.id);
    batch.delete(pRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, TOURNAMENT_PATH);
  }
}
