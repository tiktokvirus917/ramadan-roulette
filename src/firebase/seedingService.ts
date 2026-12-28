import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  TOURNAMENT_ID,
} from './config';
import type {
  AuditActionType,
  AuditLogEntry,
  DrawHistoryEntry,
  GroupAssignmentSlot,
  GroupLetter,
  ParticipantRecord,
  PotNumber,
  RankedCompetitor,
  SeedingPhase,
  SeedingSecretState,
  SeedingState,
  SeatSide,
  TournamentState,
} from '../types';
import {
  createEmptyMatches,
  makeMatchKey,
  sanitizeCompetitorName,
} from '../tournament/bracketEngine';
import {
  computeBalancedAllocation,
  computeSeedingCommitmentHash,
  createEmptyGroupsMap,
  createEmptySeedingState,
  generateCryptoSeedHex,
  GROUP_LETTERS,
  mapCertifiedGroupsToBracket,
  potForRank,
  resolveActivePot,
  validateRosterForDraw,
} from '../tournament/seedingEngine';

const SEEDING_STATE_PATH = `tournaments/${TOURNAMENT_ID}/seeding/state`;
const SEEDING_SECRET_PATH = `tournaments/${TOURNAMENT_ID}/seeding/secret`;
const DRAW_LOGS_PATH = `tournaments/${TOURNAMENT_ID}/drawLogs`;
const AUDIT_LOGS_PATH = `tournaments/${TOURNAMENT_ID}/auditLogs`;

function normalizeSeedingGroups(
  raw: unknown
): Record<GroupLetter, GroupAssignmentSlot[]> {
  const base = createEmptyGroupsMap();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const letter of GROUP_LETTERS) {
    const arr = obj[letter];
    if (Array.isArray(arr)) {
      base[letter] = arr
        .filter((item): item is GroupAssignmentSlot => {
          return (
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as GroupAssignmentSlot).rank === 'number' &&
            typeof (item as GroupAssignmentSlot).name === 'string'
          );
        })
        .slice(0, 8)
        .map((item) => ({
          rank: item.rank,
          name: sanitizeCompetitorName(item.name),
          pot: potForRank(item.rank),
          drawOrder: typeof item.drawOrder === 'number' ? item.drawOrder : item.rank,
          drawnAtMs: typeof item.drawnAtMs === 'number' ? item.drawnAtMs : 0,
        }));
    }
  }
  return base;
}

function normalizeRosterByRank(
  raw: unknown
): Record<string, RankedCompetitor> {
  const map: Record<string, RankedCompetitor> = {};
  if (!raw || typeof raw !== 'object') return map;
  const obj = raw as Record<string, unknown>;
  for (let r = 1; r <= 64; r++) {
    const key = String(r);
    const item = obj[key];
    if (item && typeof item === 'object') {
      const candidate = item as Partial<RankedCompetitor>;
      const clean =
        typeof candidate.name === 'string' ? sanitizeCompetitorName(candidate.name) : '';
      if (clean) {
        map[key] = {
          rank: r,
          name: clean,
          pot: potForRank(r),
        };
      }
    }
  }
  return map;
}

export function subscribeSeedingState(
  onData: (state: SeedingState) => void,
  onError?: (err: unknown) => void
): () => void {
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(createEmptySeedingState(TOURNAMENT_ID));
        return;
      }
      const data = snap.data();
      const phase: SeedingPhase =
        data.phase === 'ranking' ||
        data.phase === 'committed' ||
        data.phase === 'completed' ||
        data.phase === 'certified'
          ? data.phase
          : 'ranking';
      const drawnRanks = Array.isArray(data.drawnRanks)
        ? data.drawnRanks.filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 64)
        : [];
      const currentPot: PotNumber =
        typeof data.currentPot === 'number' && data.currentPot >= 1 && data.currentPot <= 8
          ? (data.currentPot as PotNumber)
          : resolveActivePot(drawnRanks);
      const ts = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : 0;

      onData({
        exists: true,
        tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : TOURNAMENT_ID,
        phase,
        rosterByRank: normalizeRosterByRank(data.rosterByRank),
        currentPot,
        drawnRanks,
        groups: normalizeSeedingGroups(data.groups),
        commitmentHash: typeof data.commitmentHash === 'string' ? data.commitmentHash : '',
        revealedSeed: typeof data.revealedSeed === 'string' ? data.revealedSeed : '',
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
        updatedAtMs: ts,
      });
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, SEEDING_STATE_PATH);
    }
  );
}

export function subscribeDrawLogs(
  onData: (entries: DrawHistoryEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'tournaments', TOURNAMENT_ID, 'drawLogs'),
    where('tournamentId', '==', TOURNAMENT_ID),
    limit(64)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: DrawHistoryEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
        const group =
          typeof data.group === 'string' && GROUP_LETTERS.includes(data.group as GroupLetter)
            ? (data.group as GroupLetter)
            : 'A';
        const rank = typeof data.rank === 'number' ? data.rank : 1;
        return {
          id: d.id,
          tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : TOURNAMENT_ID,
          sequence: typeof data.sequence === 'number' ? data.sequence : 1,
          pot:
            typeof data.pot === 'number' && data.pot >= 1 && data.pot <= 8
              ? (data.pot as PotNumber)
              : potForRank(rank),
          rank,
          name: typeof data.name === 'string' ? data.name : '',
          group,
          seatInGroup: typeof data.seatInGroup === 'number' ? data.seatInGroup : 1,
          drawnAtMs: ts,
        };
      });
      items.sort((a, b) => a.sequence - b.sequence);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, DRAW_LOGS_PATH);
    }
  );
}

export function subscribeAuditLogs(
  onData: (entries: AuditLogEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'tournaments', TOURNAMENT_ID, 'auditLogs'),
    where('tournamentId', '==', TOURNAMENT_ID),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: AuditLogEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
        const action: AuditActionType =
          data.action === 'commit' ||
          data.action === 'redraw' ||
          data.action === 'certify' ||
          data.action === 'unlock'
            ? data.action
            : 'commit';
        return {
          id: d.id,
          tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : TOURNAMENT_ID,
          action,
          reason: typeof data.reason === 'string' ? data.reason : '',
          commitmentHash: typeof data.commitmentHash === 'string' ? data.commitmentHash : '',
          actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
          createdAtMs: ts,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, AUDIT_LOGS_PATH);
    }
  );
}

/**
 * Fetches owner-only sealed seed + allocationPlan (readable ONLY by verified owner).
 */
export async function fetchSeedingSecret(): Promise<SeedingSecretState> {
  const ref = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'secret');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return {
        exists: false,
        tournamentId: TOURNAMENT_ID,
        seedHex: '',
        commitmentHash: '',
        allocationPlan: {},
        ownerUid: '',
      };
    }
    const data = snap.data();
    const rawPlan =
      data.allocationPlan && typeof data.allocationPlan === 'object'
        ? (data.allocationPlan as Record<string, string>)
        : {};
    const plan: Record<string, GroupLetter> = {};
    for (const [k, v] of Object.entries(rawPlan)) {
      if (GROUP_LETTERS.includes(v as GroupLetter)) {
        plan[k] = v as GroupLetter;
      }
    }
    return {
      exists: true,
      tournamentId: typeof data.tournamentId === 'string' ? data.tournamentId : TOURNAMENT_ID,
      seedHex: typeof data.seedHex === 'string' ? data.seedHex : '',
      commitmentHash: typeof data.commitmentHash === 'string' ? data.commitmentHash : '',
      allocationPlan: plan,
      ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, SEEDING_SECRET_PATH);
  }
}

/**
 * Saves ranked roster edits during 'ranking' phase.
 */
export async function saveSeedingRoster(params: {
  ownerUid: string;
  tournamentExists: boolean;
  currentSeeding: SeedingState;
  rosterByRank: Record<string, RankedCompetitor>;
}): Promise<void> {
  const { ownerUid, tournamentExists, currentSeeding, rosterByRank } = params;
  if (currentSeeding.exists && currentSeeding.phase !== 'ranking') {
    return;
  }

  const cleanRoster = normalizeRosterByRank(rosterByRank);
  const batch = writeBatch(db);
  const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');

  if (!tournamentExists) {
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
  }

  if (!currentSeeding.exists) {
    batch.set(stateRef, {
      tournamentId: TOURNAMENT_ID,
      phase: 'ranking',
      rosterByRank: cleanRoster,
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash: '',
      revealedSeed: '',
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(stateRef, {
      rosterByRank: cleanRoster,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SEEDING_STATE_PATH);
  }
}

/**
 * Validates exact 64 unique players, generates CSPRNG seed + Multi-Objective Balanced
 * 8x8 Allocation Plan, publishes SHA-256 Commitment Hash publicly, and seals seed privately.
 */
export async function commitSeedingDraw(params: {
  ownerUid: string;
  tournamentExists: boolean;
  currentSeeding: SeedingState;
  secretExists: boolean;
  rosterByRank: Record<string, RankedCompetitor>;
  existingDrawLogs: DrawHistoryEntry[];
}): Promise<SeedingSecretState> {
  const {
    ownerUid,
    tournamentExists,
    currentSeeding,
    secretExists,
    rosterByRank,
    existingDrawLogs,
  } = params;

  const cleanRoster = normalizeRosterByRank(rosterByRank);
  const validation = validateRosterForDraw(cleanRoster);
  if (!validation.valid) {
    throw new Error('Roster validation failed: 64 unique ranked competitors required.');
  }

  const seedHex = generateCryptoSeedHex();
  const allocationPlan = computeBalancedAllocation(seedHex, cleanRoster);
  const commitmentHash = computeSeedingCommitmentHash(seedHex, cleanRoster, allocationPlan);

  const batch = writeBatch(db);
  const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  const secretRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'secret');
  const auditRef = doc(
    db,
    'tournaments',
    TOURNAMENT_ID,
    'auditLogs',
    `audit_${Date.now()}_commit`
  );

  if (!tournamentExists) {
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
  }

  if (!currentSeeding.exists) {
    batch.set(stateRef, {
      tournamentId: TOURNAMENT_ID,
      phase: 'committed',
      rosterByRank: cleanRoster,
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash,
      revealedSeed: '',
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(stateRef, {
      phase: 'committed',
      rosterByRank: cleanRoster,
      currentPot: 1,
      drawnRanks: [],
      groups: createEmptyGroupsMap(),
      commitmentHash,
      revealedSeed: '',
      updatedAt: serverTimestamp(),
    });
  }

  if (!secretExists) {
    batch.set(secretRef, {
      tournamentId: TOURNAMENT_ID,
      seedHex,
      commitmentHash,
      allocationPlan,
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(secretRef, {
      seedHex,
      commitmentHash,
      allocationPlan,
      updatedAt: serverTimestamp(),
    });
  }

  for (const log of existingDrawLogs) {
    batch.delete(doc(db, 'tournaments', TOURNAMENT_ID, 'drawLogs', log.id));
  }

  batch.set(auditRef, {
    tournamentId: TOURNAMENT_ID,
    action: 'commit',
    reason: '64-player power rankings locked; SHA-256 cryptographic seed committed.',
    commitmentHash,
    actorUid: ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      exists: true,
      tournamentId: TOURNAMENT_ID,
      seedHex,
      commitmentHash,
      allocationPlan,
      ownerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SEEDING_STATE_PATH);
  }
}

/**
 * Records a completed Individual Group Roulette spin into Firestore & Draw History.
 * Automatically reveals the SHA-256 seed publicly upon completion of the 64th draw.
 */
export async function recordIndividualRouletteDraw(params: {
  ownerUid: string;
  currentSeeding: SeedingState;
  secret: SeedingSecretState;
  rank: number;
}): Promise<{
  assignedGroup: GroupLetter;
  isComplete: boolean;
  sequence: number;
}> {
  const { ownerUid, currentSeeding, secret, rank } = params;
  if (currentSeeding.phase !== 'committed') {
    throw new Error('Draw is not in committed phase.');
  }
  if (currentSeeding.drawnRanks.includes(rank)) {
    throw new Error('Competitor already drawn.');
  }

  const competitor = currentSeeding.rosterByRank[String(rank)];
  const assignedGroup = secret.allocationPlan[String(rank)];
  if (!competitor || !assignedGroup) {
    throw new Error('Missing competitor or pre-committed group assignment.');
  }

  const nextDrawnRanks = [...currentSeeding.drawnRanks, rank];
  const sequence = nextDrawnRanks.length;
  const nowMs = Date.now();
  const pot = potForRank(rank);

  const nextGroups = normalizeSeedingGroups(currentSeeding.groups);
  const currentGroupSlots = [...nextGroups[assignedGroup]];
  currentGroupSlots.push({
    rank,
    name: competitor.name,
    pot,
    drawOrder: sequence,
    drawnAtMs: nowMs,
  });
  nextGroups[assignedGroup] = currentGroupSlots;

  const isComplete = sequence >= 64;
  const nextCurrentPot = resolveActivePot(nextDrawnRanks);
  const nextPhase: SeedingPhase = isComplete ? 'completed' : 'committed';
  const nextRevealedSeed = isComplete ? secret.seedHex : '';

  const batch = writeBatch(db);
  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  const logId = `seq_${String(sequence).padStart(2, '0')}`;
  const logRef = doc(db, 'tournaments', TOURNAMENT_ID, 'drawLogs', logId);

  batch.update(stateRef, {
    phase: nextPhase,
    currentPot: nextCurrentPot,
    drawnRanks: nextDrawnRanks,
    groups: nextGroups,
    revealedSeed: nextRevealedSeed,
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    tournamentId: TOURNAMENT_ID,
    sequence,
    pot,
    rank,
    name: competitor.name,
    group: assignedGroup,
    seatInGroup: currentGroupSlots.length,
    ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      assignedGroup,
      isComplete,
      sequence,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SEEDING_STATE_PATH} + ${logId}`);
  }
}

/**
 * Resets/Re-draws BEFORE certification ONLY, requiring a mandatory logged reason in immutable auditLogs.
 */
export async function redrawSeedingWithReason(params: {
  ownerUid: string;
  currentSeeding: SeedingState;
  reason: string;
  existingDrawLogs: DrawHistoryEntry[];
}): Promise<void> {
  const { ownerUid, currentSeeding, reason, existingDrawLogs } = params;
  const cleanReason = reason.trim().slice(0, 300);
  if (!cleanReason) {
    throw new Error('Audit reason is required to perform a re-draw.');
  }
  if (currentSeeding.phase === 'certified') {
    throw new Error('Certified draws are locked. Explicit administrative unlock is required first.');
  }
  if (currentSeeding.phase === 'ranking') return;

  const batch = writeBatch(db);
  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  const auditRef = doc(
    db,
    'tournaments',
    TOURNAMENT_ID,
    'auditLogs',
    `audit_${Date.now()}_redraw`
  );

  batch.update(stateRef, {
    phase: 'ranking',
    currentPot: 1,
    drawnRanks: [],
    groups: createEmptyGroupsMap(),
    commitmentHash: '',
    revealedSeed: '',
    updatedAt: serverTimestamp(),
  });

  for (const log of existingDrawLogs) {
    batch.delete(doc(db, 'tournaments', TOURNAMENT_ID, 'drawLogs', log.id));
  }

  batch.set(auditRef, {
    tournamentId: TOURNAMENT_ID,
    action: 'redraw',
    reason: cleanReason,
    commitmentHash: currentSeeding.commitmentHash,
    actorUid: ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SEEDING_STATE_PATH);
  }
}

/**
 * Certifies & Locks the completed 64-player draw and publishes all 8 seeded Groups (A-H)
 * directly into the main 64-Participant Championship Bracket (/tournaments/main).
 */
export async function certifyAndPublishSeeding(params: {
  ownerUid: string;
  currentSeeding: SeedingState;
  currentTournament: TournamentState;
  existingParticipants: ParticipantRecord[];
}): Promise<void> {
  const { ownerUid, currentSeeding, currentTournament, existingParticipants } = params;
  if (currentSeeding.phase !== 'completed' || currentSeeding.drawnRanks.length !== 64) {
    throw new Error('All 64 draws must finish before certification.');
  }

  const matches = mapCertifiedGroupsToBracket(currentSeeding.groups);
  const batch = writeBatch(db);

  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  const tournamentRef = doc(db, 'tournaments', TOURNAMENT_ID);
  const auditRef = doc(
    db,
    'tournaments',
    TOURNAMENT_ID,
    'auditLogs',
    `audit_${Date.now()}_certify`
  );

  batch.update(stateRef, {
    phase: 'certified',
    updatedAt: serverTimestamp(),
  });

  if (!currentTournament.exists) {
    batch.set(tournamentRef, {
      status: 'active',
      pendingMatchIndex: -1,
      matches,
      champion: '',
      roulettePool: [],
      drawCount: 64,
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(tournamentRef, {
      status: 'active',
      pendingMatchIndex: -1,
      matches,
      champion: '',
      roulettePool: [],
      drawCount: 64,
      updatedAt: serverTimestamp(),
    });
  }

  // Clear old participant records that do not belong to canonical seat_{0..31}_{A|B}
  const canonicalIds = new Set<string>();
  let drawOrderCounter = 1;
  for (let mIdx = 0; mIdx < 32; mIdx++) {
    const match = matches[makeMatchKey('R64', mIdx)];
    (['A', 'B'] as SeatSide[]).forEach((side) => {
      const name = side === 'A' ? match.slotA : match.slotB;
      if (name) {
        const seatId = `seat_${mIdx}_${side}`;
        canonicalIds.add(seatId);
        const pRef = doc(db, 'tournaments', TOURNAMENT_ID, 'participants', seatId);
        batch.set(pRef, {
          tournamentId: TOURNAMENT_ID,
          name,
          drawOrder: drawOrderCounter++,
          matchIndex: mIdx,
          seatSide: side,
          ownerUid,
          createdAt: serverTimestamp(),
        });
      }
    });
  }

  for (const oldP of existingParticipants) {
    if (!canonicalIds.has(oldP.id)) {
      batch.delete(doc(db, 'tournaments', TOURNAMENT_ID, 'participants', oldP.id));
    }
  }

  batch.set(auditRef, {
    tournamentId: TOURNAMENT_ID,
    action: 'certify',
    reason: '64-player 8-group draw certified, locked, and published to official bracket.',
    commitmentHash: currentSeeding.commitmentHash,
    actorUid: ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SEEDING_STATE_PATH} + tournaments/${TOURNAMENT_ID}`);
  }
}

/**
 * Explicitly unlocks a certified draw with a documented administrative reason written to auditLogs.
 */
export async function unlockCertifiedSeeding(params: {
  ownerUid: string;
  currentSeeding: SeedingState;
  reason: string;
}): Promise<void> {
  const { ownerUid, currentSeeding, reason } = params;
  const cleanReason = reason.trim().slice(0, 300);
  if (!cleanReason) {
    throw new Error('Administrative unlock reason is required.');
  }
  if (currentSeeding.phase !== 'certified') return;

  const batch = writeBatch(db);
  const stateRef = doc(db, 'tournaments', TOURNAMENT_ID, 'seeding', 'state');
  const auditRef = doc(
    db,
    'tournaments',
    TOURNAMENT_ID,
    'auditLogs',
    `audit_${Date.now()}_unlock`
  );

  batch.update(stateRef, {
    phase: 'completed',
    updatedAt: serverTimestamp(),
  });

  batch.set(auditRef, {
    tournamentId: TOURNAMENT_ID,
    action: 'unlock',
    reason: cleanReason,
    commitmentHash: currentSeeding.commitmentHash,
    actorUid: ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SEEDING_STATE_PATH);
  }
}
