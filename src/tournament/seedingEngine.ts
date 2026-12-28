import type {
  GroupAssignmentSlot,
  GroupBalanceMetric,
  GroupLetter,
  MatchSlot,
  PotNumber,
  RankedCompetitor,
  SeedingBalanceReport,
  SeedingState,
} from '../types';
import {
  createEmptyMatches,
  makeMatchKey,
  MAX_COMPETITORS,
  sanitizeCompetitorName,
} from './bracketEngine';

export const GROUP_LETTERS: readonly GroupLetter[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
] as const;

export const POT_NUMBERS: readonly PotNumber[] = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const IDEAL_GROUP_RANK_SUM = 260; // (1+2+...+64) / 8 = 2080 / 8 = 260

export function potForRank(rank: number): PotNumber {
  const clamped = Math.max(1, Math.min(MAX_COMPETITORS, Math.floor(rank)));
  return (Math.floor((clamped - 1) / 8) + 1) as PotNumber;
}

export function normalizeNameKey(name: string): string {
  return sanitizeCompetitorName(name).toLowerCase();
}

export function createEmptyGroupsMap(): Record<GroupLetter, GroupAssignmentSlot[]> {
  return {
    A: [],
    B: [],
    C: [],
    D: [],
    E: [],
    F: [],
    G: [],
    H: [],
  };
}

export function createEmptySeedingState(tournamentId = 'main'): SeedingState {
  return {
    exists: false,
    tournamentId,
    phase: 'ranking',
    rosterByRank: {},
    currentPot: 1,
    drawnRanks: [],
    groups: createEmptyGroupsMap(),
    commitmentHash: '',
    revealedSeed: '',
    ownerUid: '',
    updatedAtMs: 0,
  };
}

export function rosterMapToSortedArray(
  rosterByRank: Record<string, RankedCompetitor>
): RankedCompetitor[] {
  const items: RankedCompetitor[] = [];
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const entry = rosterByRank[String(r)];
    if (entry && sanitizeCompetitorName(entry.name)) {
      items.push({
        rank: r,
        name: sanitizeCompetitorName(entry.name),
        pot: potForRank(r),
      });
    }
  }
  return items;
}

export function rosterArrayToMap(
  items: RankedCompetitor[]
): Record<string, RankedCompetitor> {
  const map: Record<string, RankedCompetitor> = {};
  for (const item of items) {
    if (item.rank >= 1 && item.rank <= MAX_COMPETITORS) {
      const clean = sanitizeCompetitorName(item.name);
      if (clean) {
        map[String(item.rank)] = {
          rank: item.rank,
          name: clean,
          pot: potForRank(item.rank),
        };
      }
    }
  }
  return map;
}

export type StrengthTier = 'rank1' | 'rank2' | 'rank3' | 'normal' | 'auto';

export function tierForRank(rank: number): Exclude<StrengthTier, 'auto'> {
  if (rank >= 1 && rank <= 8) return 'rank1';
  if (rank >= 9 && rank <= 16) return 'rank2';
  if (rank >= 17 && rank <= 24) return 'rank3';
  return 'normal';
}

export function rankRangeForTier(tier: Exclude<StrengthTier, 'auto'>): [number, number] {
  switch (tier) {
    case 'rank1':
      return [1, 8];
    case 'rank2':
      return [9, 16];
    case 'rank3':
      return [17, 24];
    case 'normal':
      return [25, MAX_COMPETITORS];
  }
}

export function countFilledInRange(
  rosterByRank: Record<string, RankedCompetitor>,
  startRank: number,
  endRank: number
): number {
  let count = 0;
  for (let r = startRank; r <= endRank; r++) {
    const entry = rosterByRank[String(r)];
    if (entry && sanitizeCompetitorName(entry.name)) count++;
  }
  return count;
}

export interface InsertRankedResult {
  roster: Record<string, RankedCompetitor>;
  assignedRank: number | null;
  pot: PotNumber | null;
  error: 'empty' | 'duplicate' | 'full' | 'tier_full' | null;
}

/**
 * Inserts a new participant strictly inside their selected strength tier:
 * - 'rank1': Pot 1 (ranks 1..8)
 * - 'rank2': Pot 2 (ranks 9..16)
 * - 'rank3': Pot 3 (ranks 17..24)
 * - 'normal': Pots 4..8 (ranks 25..64)
 * - 'auto': first open slot in 1..64
 * Never shifts or demotes players across pots.
 */
export function insertCompetitorByTier(
  rosterByRank: Record<string, RankedCompetitor>,
  rawName: string,
  tier: StrengthTier = 'normal'
): InsertRankedResult {
  const cleanName = sanitizeCompetitorName(rawName);
  if (!cleanName) {
    return { roster: rosterByRank, assignedRank: null, pot: null, error: 'empty' };
  }

  const normalizedNew = normalizeNameKey(cleanName);
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const existing = rosterByRank[String(r)];
    if (existing && normalizeNameKey(existing.name) === normalizedNew) {
      return { roster: rosterByRank, assignedRank: null, pot: null, error: 'duplicate' };
    }
  }

  const next: Record<string, RankedCompetitor> = {};
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const item = rosterByRank[String(r)];
    if (item && sanitizeCompetitorName(item.name)) {
      next[String(r)] = {
        rank: r,
        name: sanitizeCompetitorName(item.name),
        pot: potForRank(r),
      };
    }
  }

  const [start, end] = tier === 'auto' ? [1, MAX_COMPETITORS] : rankRangeForTier(tier);
  for (let r = start; r <= end; r++) {
    if (!next[String(r)]) {
      const pot = potForRank(r);
      next[String(r)] = { rank: r, name: cleanName, pot };
      return { roster: next, assignedRank: r, pot, error: null };
    }
  }

  return {
    roster: rosterByRank,
    assignedRank: null,
    pot: null,
    error: tier === 'auto' ? 'full' : 'tier_full',
  };
}

/**
 * Inserts a new participant at a chosen power rank (1..64) or the next open seat,
 * shifting existing ranks cleanly without overwriting anyone and blocking duplicate names.
 */
export function insertCompetitorAtRank(
  rosterByRank: Record<string, RankedCompetitor>,
  rawName: string,
  requestedRank?: number | null
): InsertRankedResult {
  const cleanName = sanitizeCompetitorName(rawName);
  if (!cleanName) {
    return { roster: rosterByRank, assignedRank: null, pot: null, error: 'empty' };
  }

  const normalizedNew = normalizeNameKey(cleanName);
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const existing = rosterByRank[String(r)];
    if (existing && normalizeNameKey(existing.name) === normalizedNew) {
      return { roster: rosterByRank, assignedRank: null, pot: null, error: 'duplicate' };
    }
  }

  const next: Record<string, RankedCompetitor> = {};
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const item = rosterByRank[String(r)];
    if (item && sanitizeCompetitorName(item.name)) {
      next[String(r)] = {
        rank: r,
        name: sanitizeCompetitorName(item.name),
        pot: potForRank(r),
      };
    }
  }

  // If no explicit rank requested, fill first open rank 1..64
  if (typeof requestedRank !== 'number' || !Number.isFinite(requestedRank)) {
    for (let r = 1; r <= MAX_COMPETITORS; r++) {
      if (!next[String(r)]) {
        const pot = potForRank(r);
        next[String(r)] = { rank: r, name: cleanName, pot };
        return { roster: next, assignedRank: r, pot, error: null };
      }
    }
    return { roster: rosterByRank, assignedRank: null, pot: null, error: 'full' };
  }

  const target = Math.max(1, Math.min(MAX_COMPETITORS, Math.floor(requestedRank)));

  if (!next[String(target)]) {
    const pot = potForRank(target);
    next[String(target)] = { rank: target, name: cleanName, pot };
    return { roster: next, assignedRank: target, pot, error: null };
  }

  // Find nearest empty seat downward (target..64) and shift down cleanly
  let downEmpty = -1;
  for (let r = target + 1; r <= MAX_COMPETITORS; r++) {
    if (!next[String(r)]) {
      downEmpty = r;
      break;
    }
  }
  if (downEmpty !== -1) {
    for (let r = downEmpty; r > target; r--) {
      const prev = next[String(r - 1)];
      if (prev) {
        next[String(r)] = { rank: r, name: prev.name, pot: potForRank(r) };
      }
    }
    const pot = potForRank(target);
    next[String(target)] = { rank: target, name: cleanName, pot };
    return { roster: next, assignedRank: target, pot, error: null };
  }

  // Otherwise find nearest empty seat upward (target..1) and shift up
  let upEmpty = -1;
  for (let r = target - 1; r >= 1; r--) {
    if (!next[String(r)]) {
      upEmpty = r;
      break;
    }
  }
  if (upEmpty !== -1) {
    for (let r = upEmpty; r < target; r++) {
      const nxt = next[String(r + 1)];
      if (nxt) {
        next[String(r)] = { rank: r, name: nxt.name, pot: potForRank(r) };
      }
    }
    const pot = potForRank(target);
    next[String(target)] = { rank: target, name: cleanName, pot };
    return { roster: next, assignedRank: target, pot, error: null };
  }

  return { roster: rosterByRank, assignedRank: null, pot: null, error: 'full' };
}

export interface RosterValidationResult {
  valid: boolean;
  filledCount: number;
  missingRanks: number[];
  duplicateNames: string[];
}

export interface DuplicateCheckResult {
  duplicates: string[];
  duplicateRanks: number[];
}

/**
 * Checks for duplicate competitor names (case- and whitespace-insensitive) across all 64 pot seats
 * and optionally against an existing set of already-drawn bracket names.
 */
export function findDuplicateNames(
  rosterByRank: Record<string, RankedCompetitor>,
  extraDrawnNames: ReadonlyArray<string> = []
): DuplicateCheckResult {
  const seenDrawn = new Set<string>();
  for (const raw of extraDrawnNames) {
    const key = normalizeNameKey(raw);
    if (key) seenDrawn.add(key);
  }

  const firstRankByKey = new Map<string, number>();
  const duplicateNames = new Set<string>();
  const duplicateRanks = new Set<number>();

  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const entry = rosterByRank[String(r)];
    const clean = entry ? sanitizeCompetitorName(entry.name) : '';
    if (!clean) continue;
    const key = normalizeNameKey(clean);

    if (seenDrawn.has(key)) {
      duplicateNames.add(clean);
      duplicateRanks.add(r);
      continue;
    }

    const existingRank = firstRankByKey.get(key);
    if (existingRank !== undefined) {
      duplicateNames.add(clean);
      duplicateRanks.add(existingRank);
      duplicateRanks.add(r);
    } else {
      firstRankByKey.set(key, r);
    }
  }

  return {
    duplicates: Array.from(duplicateNames),
    duplicateRanks: Array.from(duplicateRanks).sort((a, b) => a - b),
  };
}

/**
 * Strictly validates that all 64 power-rank seats (#1..#64) are populated with unique non-empty names.
 */
export function validateRosterForDraw(
  rosterByRank: Record<string, RankedCompetitor>
): RosterValidationResult {
  const missingRanks: number[] = [];
  let filledCount = 0;

  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const entry = rosterByRank[String(r)];
    const clean = entry ? sanitizeCompetitorName(entry.name) : '';
    if (!clean) {
      missingRanks.push(r);
    } else {
      filledCount++;
    }
  }

  const { duplicates } = findDuplicateNames(rosterByRank);

  return {
    valid: missingRanks.length === 0 && duplicates.length === 0 && filledCount === MAX_COMPETITORS,
    filledCount,
    missingRanks,
    duplicateNames: duplicates,
  };
}

/**
 * Splits ranked participants cleanly into Pots 1..8 (8 competitors per pot).
 */
export function groupRosterIntoPots(
  rosterByRank: Record<string, RankedCompetitor>
): Record<PotNumber, RankedCompetitor[]> {
  const pots: Record<PotNumber, RankedCompetitor[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: [],
    6: [],
    7: [],
    8: [],
  };
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const entry = rosterByRank[String(r)];
    if (entry && sanitizeCompetitorName(entry.name)) {
      const pot = potForRank(r);
      pots[pot].push({
        rank: r,
        name: sanitizeCompetitorName(entry.name),
        pot,
      });
    }
  }
  return pots;
}

/**
 * Builds a complete 64-entry sample championship roster (Ranks #1..#64) for rapid verification or demo setup.
 */
export function buildSampleRoster64(locale: 'en' | 'fr' | 'ar' = 'ar'): RankedCompetitor[] {
  const arabicPrefixes = [
    'نسر رمضان',
    'أسد القمة',
    'صقر المجد',
    'فارس النخبة',
    'بطل الأبطال',
    'عميد الكأس',
    'زعيم التحدي',
    'نجم الليل',
  ];
  const items: RankedCompetitor[] = [];
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    if (locale === 'ar') {
      const club = arabicPrefixes[(r - 1) % arabicPrefixes.length];
      items.push({
        rank: r,
        name: `${club} ${r}`,
        pot: potForRank(r),
      });
    } else {
      items.push({
        rank: r,
        name: `Club Elite ${String(r).padStart(2, '0')}`,
        pot: potForRank(r),
      });
    }
  }
  return items;
}

// ============================================================================
// Cryptographic Seed Generation & Pure SHA-256 Commitment Verification
// ============================================================================

/**
 * Generates 32 cryptographically random bytes (64 hex chars) via CSPRNG.
 */
export function generateCryptoSeedHex(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Deterministic FIPS 180-4 SHA-256 returning lowercase 64-character hex.
 * Works identically across HTTP, HTTPS iframes, and Node without subtle-crypto restrictions.
 */
export function sha256Hex(message: string): string {
  const utf8 = new TextEncoder().encode(message);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Deterministic 128-bit PRNG seeded from SHA-256 of seedHex.
 */
function createSeededRng(seedHex: string): () => number {
  const digest = sha256Hex(`prng:${seedHex}`);
  let a = Number.parseInt(digest.slice(0, 8), 16) >>> 0;
  let b = Number.parseInt(digest.slice(8, 16), 16) >>> 0;
  let c = Number.parseInt(digest.slice(16, 24), 16) >>> 0;
  let d = Number.parseInt(digest.slice(24, 32), 16) >>> 0;

  return () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// ============================================================================
// Multi-Objective Elite Separation & Balanced Group Allocation Solver
// ============================================================================

/**
 * Evaluates smart separation & balance strictly for the top 3 seeded pots (Pots 1, 2, 3):
 * - Pot 1 (RANK 1): already Wing & Quadrant protected via buildProtectedPot1Row.
 * - Pot 2 (RANK 2): paired so strongest Pot 2 balances strongest Pot 1 (target sum 17 per group).
 * - Pot 3 (RANK 3): balanced so combined top-3 rank sum stays tight across all 8 groups (target 37.5).
 * Pots 4–8 (Normal) are NOT optimized — they are assigned purely randomly via CSPRNG.
 */
function evaluateTopTiersCost(grid: number[][]): number {
  let minTop3 = Number.POSITIVE_INFINITY;
  let maxTop3 = Number.NEGATIVE_INFINITY;
  let top2SqErr = 0;
  let top3SqErr = 0;

  for (let g = 0; g < 8; g++) {
    const top2 = grid[0][g] + grid[1][g];
    const top3 = top2 + grid[2][g];

    if (top3 < minTop3) minTop3 = top3;
    if (top3 > maxTop3) maxTop3 = top3;

    top2SqErr += (top2 - 17) * (top2 - 17);
    top3SqErr += (top3 - 37.5) * (top3 - 37.5);
  }

  const spread = maxTop3 - minTop3;
  return top2SqErr * 5.0 + top3SqErr * 3.2 + spread * spread * 2.5;
}

/**
 * Generates Pot 1 Group Leaders (Ranks #1..#8 -> Groups A..H) enforcing strict
 * Bracket Wing & Quadrant Separation while remaining CSPRNG-randomized:
 * - Left Wing Quadrants: Q0={A(0),B(1)}, Q1={C(2),D(3)}
 * - Right Wing Quadrants: Q2={E(4),F(5)}, Q3={G(6),H(7)}
 * - Rank #1 & Rank #2 ALWAYS land in opposite bracket wings (can only meet in Grand Final)
 * - Ranks #1, #2, #3, #4 ALWAYS occupy distinct quadrants (no clash before Semifinals)
 * - Ranks #5..#8 fill the remaining 4 distinct group slots cleanly
 */
function buildProtectedPot1Row(rng: () => number): number[] {
  const row = new Array<number>(8).fill(0);
  const quadrants: [number, number][] = [
    [0, 1], // A, B
    [2, 3], // C, D
    [4, 5], // E, F
    [6, 7], // G, H
  ];

  const wing1 = rng() < 0.5 ? 0 : 1; // 0 = Left (Q0/Q1), 1 = Right (Q2/Q3)
  const wing2 = 1 - wing1;

  const q1 = wing1 * 2 + (rng() < 0.5 ? 0 : 1);
  const q2 = wing2 * 2 + (rng() < 0.5 ? 0 : 1);

  // Remaining quadrant in wing1 and wing2 receive Ranks #3 & #4 randomly
  const qRemWing1 = wing1 * 2 + (1 - (q1 % 2));
  const qRemWing2 = wing2 * 2 + (1 - (q2 % 2));
  const top34Order = rng() < 0.5 ? [3, 4] : [4, 3];

  const quadrantTopSeeds: Array<{ quadIdx: number; seed: number }> = [
    { quadIdx: q1, seed: 1 },
    { quadIdx: q2, seed: 2 },
    { quadIdx: qRemWing1, seed: top34Order[0] },
    { quadIdx: qRemWing2, seed: top34Order[1] },
  ];

  const remainingSeeds = shuffleInPlace([5, 6, 7, 8], rng);
  let remCursor = 0;

  for (const { quadIdx, seed } of quadrantTopSeeds) {
    const [gA, gB] = quadrants[quadIdx];
    const pickFirst = rng() < 0.5;
    row[pickFirst ? gA : gB] = seed;
    row[pickFirst ? gB : gA] = remainingSeeds[remCursor++];
  }

  return row;
}

/**
 * Deterministic Smart Top-3 Separation & Random Normal Pots Allocation:
 * 1. Pot 1 (RANK 1): 8 distinct Group Leaders (A..H) with Wing & Quadrant separation.
 * 2. Pot 2 (RANK 2) & Pot 3 (RANK 3): 1 per Group (A..H), smartly optimized to balance top-3 power across groups.
 * 3. Pots 4–8 (Normal): 1 per Group (A..H), assigned PURELY RANDOMLY via CSPRNG with no optimization bias.
 */
export function computeBalancedAllocation(
  seedHex: string,
  rosterByRank: Record<string, RankedCompetitor>
): Record<string, GroupLetter> {
  const rng = createSeededRng(seedHex);

  let bestTopRows: number[][] | null = null;
  let bestCost = Number.POSITIVE_INFINITY;

  // Optimize strictly Pots 1..3 (indices 0, 1, 2) with 4 CSPRNG-seeded restarts
  for (let restart = 0; restart < 4; restart++) {
    const topRows: number[][] = [
      buildProtectedPot1Row(rng),
      shuffleInPlace(Array.from({ length: 8 }, (_, k) => 9 + k), rng),
      shuffleInPlace(Array.from({ length: 8 }, (_, k) => 17 + k), rng),
    ];

    let currentCost = evaluateTopTiersCost(topRows);
    let localBest = topRows.map((row) => [...row]);
    let localBestCost = currentCost;

    const iterations = 1200;
    for (let step = 0; step < iterations; step++) {
      // Only swap inside Pot 2 (idx 1) and Pot 3 (idx 2); keep Pot 1 wing/quadrant protection intact
      const potIdx = 1 + Math.floor(rng() * 2);
      const g1 = Math.floor(rng() * 8);
      const g2 = (g1 + 1 + Math.floor(rng() * 7)) % 8;

      const tmp = topRows[potIdx][g1];
      topRows[potIdx][g1] = topRows[potIdx][g2];
      topRows[potIdx][g2] = tmp;

      const nextCost = evaluateTopTiersCost(topRows);
      const delta = nextCost - currentCost;
      const temp = Math.max(0.05, 14 * (1 - step / iterations));

      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        currentCost = nextCost;
        if (nextCost < localBestCost) {
          localBestCost = nextCost;
          localBest = topRows.map((row) => [...row]);
        }
      } else {
        topRows[potIdx][g2] = topRows[potIdx][g1];
        topRows[potIdx][g1] = tmp;
      }
    }

    if (localBestCost < bestCost) {
      bestCost = localBestCost;
      bestTopRows = localBest;
    }
  }

  // Pots 4–8 (Normal, ranks 25–64): pure CSPRNG random shuffle per pot (1 per group A..H)
  const finalGrid: number[][] = [...bestTopRows!];
  for (let p = 3; p < 8; p++) {
    const potRanks = Array.from({ length: 8 }, (_, k) => p * 8 + k + 1);
    shuffleInPlace(potRanks, rng);
    finalGrid.push(potRanks);
  }

  const allocationPlan: Record<string, GroupLetter> = {};

  for (let p = 0; p < 8; p++) {
    for (let g = 0; g < 8; g++) {
      const rank = finalGrid[p][g];
      if (rosterByRank[String(rank)]) {
        allocationPlan[String(rank)] = GROUP_LETTERS[g];
      } else {
        allocationPlan[String(rank)] = GROUP_LETTERS[g];
      }
    }
  }

  return allocationPlan;
}

/**
 * Canonical string representation committed via SHA-256 prior to Pot 1 Draw.
 */
export function buildCanonicalSeedingPayload(
  rosterByRank: Record<string, RankedCompetitor>,
  allocationPlan: Record<string, GroupLetter>
): string {
  const parts: string[] = [];
  for (let r = 1; r <= MAX_COMPETITORS; r++) {
    const entry = rosterByRank[String(r)];
    const name = entry ? sanitizeCompetitorName(entry.name) : '';
    const group = allocationPlan[String(r)] ?? '';
    parts.push(`${r}:${name}=>${group}`);
  }
  return parts.join('|');
}

export function computeSeedingCommitmentHash(
  seedHex: string,
  rosterByRank: Record<string, RankedCompetitor>,
  allocationPlan: Record<string, GroupLetter>
): string {
  const payload = buildCanonicalSeedingPayload(rosterByRank, allocationPlan);
  return sha256Hex(`${seedHex}|${payload}`);
}

/**
 * Public cryptographic verification: reconstructs allocation from public groups/roster,
 * checks SHA-256(seedHex | canonicalPayload) === commitmentHash AND verifies deterministic
 * solver replay yields the identical 64 assignments.
 */
export function verifyCryptographicFairness(params: {
  seedHex: string;
  commitmentHash: string;
  rosterByRank: Record<string, RankedCompetitor>;
  groups: Record<GroupLetter, GroupAssignmentSlot[]>;
}): {
  verified: boolean;
  recomputedHash: string;
  solverMatched: boolean;
} {
  const { seedHex, commitmentHash, rosterByRank, groups } = params;
  if (!seedHex || !commitmentHash) {
    return { verified: false, recomputedHash: '', solverMatched: false };
  }

  const actualPlan: Record<string, GroupLetter> = {};
  for (const letter of GROUP_LETTERS) {
    for (const slot of groups[letter] ?? []) {
      actualPlan[String(slot.rank)] = letter;
    }
  }

  const recomputedHash = computeSeedingCommitmentHash(seedHex, rosterByRank, actualPlan);
  const replayedPlan = computeBalancedAllocation(seedHex, rosterByRank);

  let solverMatched = Object.keys(actualPlan).length === MAX_COMPETITORS;
  if (solverMatched) {
    for (let r = 1; r <= MAX_COMPETITORS; r++) {
      if (actualPlan[String(r)] !== replayedPlan[String(r)]) {
        solverMatched = false;
        break;
      }
    }
  }

  return {
    verified: recomputedHash === commitmentHash && solverMatched,
    recomputedHash,
    solverMatched,
  };
}

// ============================================================================
// Balance Metrics & 64-Bracket Mapping
// ============================================================================

export function computeBalanceReport(
  groups: Record<GroupLetter, GroupAssignmentSlot[]>
): SeedingBalanceReport {
  const groupMetrics: GroupBalanceMetric[] = GROUP_LETTERS.map((group) => {
    const members = [...(groups[group] ?? [])].sort((a, b) => a.rank - b.rank);
    const rankSum = members.reduce((acc, m) => acc + m.rank, 0);
    const topFourSum = members
      .filter((m) => m.pot <= 4)
      .reduce((acc, m) => acc + m.rank, 0);
    return {
      group,
      membersCount: members.length,
      rankSum,
      avgRank: members.length > 0 ? Number((rankSum / members.length).toFixed(1)) : 0,
      topSeedRank: members[0]?.rank ?? null,
      topFourSum,
      ranks: members.map((m) => m.rank),
    };
  });

  const completeGroups = groupMetrics.filter((g) => g.membersCount === 8);
  if (completeGroups.length === 0) {
    return {
      groupMetrics,
      minSum: 0,
      maxSum: 0,
      spread: 0,
      idealSum: IDEAL_GROUP_RANK_SUM,
      stdDev: 0,
      balanceScore: 100,
    };
  }

  const sums = completeGroups.map((g) => g.rankSum);
  const minSum = Math.min(...sums);
  const maxSum = Math.max(...sums);
  const spread = maxSum - minSum;
  const mean = sums.reduce((a, b) => a + b, 0) / sums.length;
  const variance = sums.reduce((acc, s) => acc + (s - mean) * (s - mean), 0) / sums.length;
  const stdDev = Number(Math.sqrt(variance).toFixed(2));
  const balanceScore = Number(Math.max(0, Math.min(100, 100 - spread * 0.9 - stdDev * 1.4)).toFixed(1));

  return {
    groupMetrics,
    minSum,
    maxSum,
    spread,
    idealSum: IDEAL_GROUP_RANK_SUM,
    stdDev,
    balanceScore,
  };
}

/**
 * Returns which Groups (A..H) remain eligible to receive a participant from the specified pot.
 */
export function getAvailableGroupsForPot(
  groups: Record<GroupLetter, GroupAssignmentSlot[]>,
  pot: PotNumber
): GroupLetter[] {
  return GROUP_LETTERS.filter(
    (letter) => !(groups[letter] ?? []).some((slot) => slot.pot === pot)
  );
}

/**
 * Determines the current active pot (1..8) based on drawnRanks.
 */
export function resolveActivePot(drawnRanks: number[]): PotNumber {
  const drawnSet = new Set(drawnRanks);
  for (const pot of POT_NUMBERS) {
    const startRank = (pot - 1) * 8 + 1;
    for (let r = startRank; r < startRank + 8; r++) {
      if (!drawnSet.has(r)) return pot;
    }
  }
  return 8;
}

/**
 * Maps certified 8 Groups (A..H) into the 32 Round-of-64 bracket matches (A=0..3, ..., H=28..31):
 * - Pot 1 (RANK 1), Pot 2 (RANK 2), and Pot 3 (RANK 3) are placed at RANDOM match offsets
 *   and RANDOM A/B sides inside their group — guaranteed NEVER to face each other in Round 1.
 * - Pots 4–8 (Normal) are shuffled randomly into the remaining 5 seats in the group.
 * When seedHex is provided, placement is deterministically derived from the revealed SHA-256 seed.
 */
export function mapCertifiedGroupsToBracket(
  groups: Record<GroupLetter, GroupAssignmentSlot[]>,
  seedHex?: string
): Record<string, MatchSlot> {
  const matches = createEmptyMatches();
  const rng = seedHex ? createSeededRng(`bracket:${seedHex}`) : Math.random;

  GROUP_LETTERS.forEach((letter, groupIdx) => {
    const members = groups[letter] ?? [];
    const byPot = new Map<PotNumber, GroupAssignmentSlot>();
    for (const m of members) {
      byPot.set(m.pot, m);
    }

    // Randomly permute the 4 match slots (0..3) inside this group
    const offsets = shuffleInPlace([0, 1, 2, 3], rng);
    const normals = shuffleInPlace<PotNumber>([4, 5, 6, 7, 8], rng);

    const rawPairs: Array<[GroupAssignmentSlot | undefined, GroupAssignmentSlot | undefined]> = [
      [byPot.get(1), byPot.get(normals[0])], // Pot 1 vs random Normal
      [byPot.get(2), byPot.get(normals[1])], // Pot 2 vs random Normal
      [byPot.get(3), byPot.get(normals[2])], // Pot 3 vs random Normal
      [byPot.get(normals[3]), byPot.get(normals[4])], // Normal vs Normal
    ];

    rawPairs.forEach(([first, second], idx) => {
      const matchIndex = groupIdx * 4 + offsets[idx];
      const key = makeMatchKey('R64', matchIndex);
      const flipSide = rng() < 0.5;
      matches[key] = {
        slotA: (flipSide ? second : first)?.name ?? '',
        slotB: (flipSide ? first : second)?.name ?? '',
        winner: '',
      };
    });
  });

  return matches;
}
