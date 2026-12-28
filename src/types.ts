export type Locale = 'en' | 'fr' | 'ar';

export interface RouletteEntry {
  id: string;
  label: string;
  rank?: number;
  pot?: PotNumber;
}

export interface PotBowlSlot {
  pot: PotNumber;
  entries: RouletteEntry[];
  totalCount: number;
  done?: boolean;
  locked?: boolean;
}

export interface EliminatedEntry {
  id: string;
  label: string;
  round: number;
}

export type SpinPhase = 'idle' | 'anticipation' | 'spinning' | 'celebrating';

export interface WinnerReveal {
  entry: RouletteEntry;
  round: number;
  isFinalSurvivor: boolean;
}

export type SeatSide = 'A' | 'B';

export interface MatchSlot {
  slotA: string;
  slotB: string;
  winner: '' | SeatSide;
}

export type TournamentStatus = 'draft' | 'drawing' | 'active' | 'completed';

export interface TournamentState {
  exists: boolean;
  status: TournamentStatus;
  pendingMatchIndex: number; // -1 when waiting for next pair's Slot A; 0..31 when Slot B is awaiting opponent
  matches: Record<string, MatchSlot>;
  champion: string;
  roulettePool: string[];
  drawCount: number;
  ownerUid: string;
}

export interface ParticipantRecord {
  id: string;
  tournamentId: string;
  name: string;
  drawOrder: number; // 1..64
  matchIndex: number; // 0..31
  seatSide: SeatSide;
  rank?: number; // 1..64 original power rank when drawn from ranked pots
  pot?: PotNumber; // 1..8 original seeding pot
  ownerUid: string;
  createdAtMs: number;
}

export interface FlightAnimationState {
  name: string;
  matchIndex: number;
  seatSide: SeatSide;
  drawOrder: number;
  seatKey: string;
  rank?: number;
  groupLetter?: GroupLetter;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetWidth: number;
  targetHeight: number;
}

export type GroupLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
export type PotNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type SeedingPhase = 'ranking' | 'committed' | 'completed' | 'certified';
export type AuditActionType = 'commit' | 'redraw' | 'certify' | 'unlock';

export interface RankedCompetitor {
  rank: number; // 1..64 (1 = strongest)
  name: string;
  pot: PotNumber; // 1..8
}

export interface GroupAssignmentSlot {
  rank: number; // 1..64
  name: string;
  pot: PotNumber;
  drawOrder: number; // 1..64
  drawnAtMs: number;
}

export interface DrawHistoryEntry {
  id: string;
  tournamentId: string;
  sequence: number; // 1..64
  pot: PotNumber;
  rank: number; // 1..64
  name: string;
  group: GroupLetter;
  seatInGroup: number; // 1..8
  drawnAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  tournamentId: string;
  action: AuditActionType;
  reason: string;
  commitmentHash: string;
  actorUid: string;
  createdAtMs: number;
}

export interface GroupBalanceMetric {
  group: GroupLetter;
  membersCount: number;
  rankSum: number;
  avgRank: number;
  topSeedRank: number | null;
  topFourSum: number;
  ranks: number[];
}

export interface SeedingBalanceReport {
  groupMetrics: GroupBalanceMetric[];
  minSum: number;
  maxSum: number;
  spread: number;
  idealSum: number;
  stdDev: number;
  balanceScore: number; // 0..100
}

export interface SeedingState {
  exists: boolean;
  tournamentId: string;
  phase: SeedingPhase;
  rosterByRank: Record<string, RankedCompetitor>; // keys '1'..'64'
  currentPot: PotNumber;
  drawnRanks: number[]; // drawn rank numbers 1..64
  groups: Record<GroupLetter, GroupAssignmentSlot[]>;
  commitmentHash: string; // SHA-256 commitment published before draw starts
  revealedSeed: string; // Published after 64th draw completes
  ownerUid: string;
  updatedAtMs: number;
}

export interface SeedingSecretState {
  exists: boolean;
  tournamentId: string;
  seedHex: string;
  commitmentHash: string;
  allocationPlan: Record<string, GroupLetter>; // keys '1'..'64' -> GroupLetter
  ownerUid: string;
}

